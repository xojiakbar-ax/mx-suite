import { NextResponse } from 'next/server'
import {
  getAdminClient,
  getCaller,
  requireSuperAdmin,
  resolveBranchScope,
  errorResponse,
  HttpError,
} from '@/lib/supabase/admin'
import { ADVANCE_MONTHLY_LIMIT, currentMonth, formatMoney, monthLabel, MONTH_RE } from '@/lib/finance'
import { notifySuperAdmins, notifyUsers } from '@/lib/notify'

export const dynamic = 'force-dynamic'

const ID_OK = /^[0-9a-zA-Z-]{1,64}$/

function migrationHint(message: string) {
  if (/column .* does not exist|schema cache|could not find/i.test(message)) {
    return "Bazada yangi ustunlar yo'q. scripts/008_salary_budget_support_notifications.sql ni Supabase SQL Editor'da ishga tushiring."
  }
  return message
}

/** Xodimning shu oydagi band qilingan (kutilayotgan + tasdiqlangan) avansi */
async function usedInMonth(userId: string, month: string) {
  const { data, error } = await getAdminClient()
    .from('budget_requests')
    .select('amount, status')
    .eq('user_id', userId)
    .eq('month', month)
    .in('status', ['pending', 'approved'])
  if (error) throw new HttpError(500, migrationHint(error.message))
  let approved = 0
  let pending = 0
  for (const r of data || []) {
    if (r.status === 'approved') approved += Number(r.amount) || 0
    else pending += Number(r.amount) || 0
  }
  return { approved, pending, used: approved + pending }
}

// GET — Director/CTO: hamma so'rovlar (?status=&month=&branch=), boshqalar: faqat o'ziniki
export async function GET(req: Request) {
  try {
    const caller = await getCaller(req)
    const admin = getAdminClient()
    const params = new URL(req.url).searchParams
    const month = currentMonth()

    let q = admin.from('budget_requests').select('*').order('created_at', { ascending: false }).limit(300)

    if (caller.isSuperAdmin) {
      const branch = resolveBranchScope(caller, params.get('branch'))
      if (branch) q = q.eq('branch_id', branch)
      const status = params.get('status')
      if (status && ['pending', 'approved', 'rejected', 'cancelled'].includes(status)) q = q.eq('status', status)
      const m = params.get('month')
      if (m && MONTH_RE.test(m)) q = q.eq('month', m)
    } else {
      q = q.eq('user_id', caller.id)
    }

    const { data, error } = await q
    if (error) throw new HttpError(500, migrationHint(error.message))

    const mine = await usedInMonth(caller.id, month)

    return NextResponse.json({
      isAdmin: caller.isSuperAdmin,
      me: { id: caller.id, name: caller.name },
      month,
      limit: ADVANCE_MONTHLY_LIMIT,
      used: mine.used,
      approved: mine.approved,
      pending: mine.pending,
      remaining: Math.max(0, ADVANCE_MONTHLY_LIMIT - mine.used),
      requests: (data || []).map(r => ({ ...r, reason: r.reason ?? r.note })),
    })
  } catch (e) {
    return errorResponse(e)
  }
}

// POST — avans so'rash: { amount, reason }
export async function POST(req: Request) {
  try {
    const caller = await getCaller(req)
    const admin = getAdminClient()
    const body = await req.json().catch(() => ({}))

    const amount = Math.round(Number(body.amount))
    const reason = String(body.reason ?? body.note ?? '').trim()

    if (!Number.isFinite(amount) || amount <= 0) throw new HttpError(400, 'Summani kiriting')
    if (amount < 10_000) throw new HttpError(400, "Eng kam summa — 10 000 so'm")
    if (amount > ADVANCE_MONTHLY_LIMIT) {
      throw new HttpError(400, `Bir oyda ${formatMoney(ADVANCE_MONTHLY_LIMIT)} dan ortiq so'rab bo'lmaydi`)
    }
    if (reason.length < 5) throw new HttpError(400, 'Nima uchun kerakligini yozing (kamida 5 ta belgi)')

    const month = currentMonth()
    const { used } = await usedInMonth(caller.id, month)
    if (used + amount > ADVANCE_MONTHLY_LIMIT) {
      const left = Math.max(0, ADVANCE_MONTHLY_LIMIT - used)
      throw new HttpError(
        400,
        left > 0
          ? `Bu oy uchun limitdan oshib ketadi. Yana ${formatMoney(left)} gacha so'rashingiz mumkin`
          : `Bu oy uchun ${formatMoney(ADVANCE_MONTHLY_LIMIT)} limit tugagan`
      )
    }

    const { data, error } = await admin
      .from('budget_requests')
      .insert({
        user_id: caller.id,
        user_name: caller.name,
        user_role: caller.role,
        branch_id: caller.branchId,
        amount,
        note: reason.slice(0, 1000),
        reason: reason.slice(0, 1000),
        type: 'advance',
        month,
        status: 'pending',
      })
      .select()
      .maybeSingle()
    if (error) throw new HttpError(500, migrationHint(error.message))

    await notifySuperAdmins(
      admin,
      {
        type: 'budget',
        title: "💸 Yangi avans so'rovi",
        message: `${caller.name} ${formatMoney(amount)} so'rayapti. Sabab: ${reason.slice(0, 200)}`,
        link: '/dashboard/budget',
      },
      caller.id
    )

    return NextResponse.json(data)
  } catch (e) {
    return errorResponse(e)
  }
}

// PATCH — Director/CTO: { id, action: 'approve' | 'reject', note }
export async function PATCH(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const admin = getAdminClient()
    const body = await req.json().catch(() => ({}))

    const id = String(body.id || '')
    if (!ID_OK.test(id)) throw new HttpError(400, 'id kerak')
    const action = body.action
    if (action !== 'approve' && action !== 'reject') throw new HttpError(400, "action: 'approve' yoki 'reject'")
    const note = String(body.note || '').trim().slice(0, 500)
    if (action === 'reject' && note.length < 3) throw new HttpError(400, 'Rad etish sababini yozing')

    const { data: current } = await admin.from('budget_requests').select('*').eq('id', id).maybeSingle()
    if (!current) throw new HttpError(404, "So'rov topilmadi")
    if (current.status !== 'pending') {
      const who = current.reviewed_by_name ? ` (${current.reviewed_by_name})` : ''
      throw new HttpError(409, `Bu so'rov allaqachon ko'rib chiqilgan${who}`)
    }
    if (String(current.user_id) === caller.id) {
      throw new HttpError(403, "O'z so'rovingizni o'zingiz tasdiqlay olmaysiz — boshqa rahbar ko'rib chiqadi")
    }

    // limitni tasdiqlash paytida ham tekshiramiz (bir nechta so'rov bir vaqtda tasdiqlansa)
    if (action === 'approve') {
      const month = current.month || currentMonth()
      const { data: approvedRows } = await admin
        .from('budget_requests')
        .select('amount')
        .eq('user_id', current.user_id)
        .eq('month', month)
        .eq('status', 'approved')
      const approved = (approvedRows || []).reduce((s, r) => s + (Number(r.amount) || 0), 0)
      if (approved + Number(current.amount) > ADVANCE_MONTHLY_LIMIT) {
        throw new HttpError(400, `Xodimning ${monthLabel(month)} oyidagi avanslari limitdan (${formatMoney(ADVANCE_MONTHLY_LIMIT)}) oshib ketadi`)
      }
    }

    const status = action === 'approve' ? 'approved' : 'rejected'
    const { data, error } = await admin
      .from('budget_requests')
      .update({
        status,
        approved_by: action === 'approve' ? caller.id : null,
        reviewed_by: caller.id,
        reviewed_by_name: caller.name,
        review_note: note || null,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('status', 'pending') // parallel tasdiqlashdan himoya
      .select()
      .maybeSingle()
    if (error) throw new HttpError(500, migrationHint(error.message))
    if (!data) throw new HttpError(409, "Bu so'rov allaqachon ko'rib chiqilgan")

    const roleName = caller.role === 'cto' ? 'CTO' : 'Direktor'
    await notifyUsers(admin, [String(current.user_id)], {
      type: 'budget',
      title: action === 'approve' ? '✅ Avans tasdiqlandi' : '❌ Avans rad etildi',
      message:
        action === 'approve'
          ? `${formatMoney(current.amount)} avans so'rovingizni ${roleName} ${caller.name} tasdiqladi. Summa ${monthLabel(current.month)} oyi maoshidan ushlab qolinadi.${note ? ` Izoh: ${note}` : ''}`
          : `${formatMoney(current.amount)} avans so'rovingizni ${roleName} ${caller.name} rad etdi. Sabab: ${note}`,
      link: '/dashboard/budget',
    })

    // boshqa rahbarlarga — ikki marta ko'rib chiqmasliklari uchun
    await notifySuperAdmins(
      admin,
      {
        type: 'budget',
        title: action === 'approve' ? "Avans so'rovi tasdiqlandi" : "Avans so'rovi rad etildi",
        message: `${caller.name}: ${current.user_name} — ${formatMoney(current.amount)}`,
        link: '/dashboard/budget',
      },
      caller.id
    )

    return NextResponse.json(data)
  } catch (e) {
    return errorResponse(e)
  }
}

// DELETE — ?id=  xodim o'zining kutilayotgan so'rovini bekor qiladi
export async function DELETE(req: Request) {
  try {
    const caller = await getCaller(req)
    const admin = getAdminClient()
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!ID_OK.test(id)) throw new HttpError(400, 'id kerak')

    const { data: current } = await admin.from('budget_requests').select('*').eq('id', id).maybeSingle()
    if (!current) throw new HttpError(404, "So'rov topilmadi")
    if (String(current.user_id) !== caller.id) throw new HttpError(403, "Faqat o'z so'rovingizni bekor qila olasiz")
    if (current.status !== 'pending') throw new HttpError(400, "Faqat kutilayotgan so'rovni bekor qilish mumkin")

    const { error } = await admin.from('budget_requests').update({ status: 'cancelled' }).eq('id', id).eq('status', 'pending')
    if (error) throw new HttpError(500, migrationHint(error.message))

    await notifySuperAdmins(
      admin,
      {
        type: 'budget',
        title: "Avans so'rovi bekor qilindi",
        message: `${caller.name} ${formatMoney(current.amount)} so'rovini bekor qildi`,
        link: '/dashboard/budget',
      },
      caller.id
    )
    return NextResponse.json({ ok: true })
  } catch (e) {
    return errorResponse(e)
  }
}
