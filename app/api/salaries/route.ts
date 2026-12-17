import { NextResponse } from 'next/server'
import {
  getAdminClient,
  getCaller,
  requirePermission,
  requireSuperAdmin,
  resolveBranchScope,
  errorResponse,
  HttpError,
  UUID_RE,
} from '@/lib/supabase/admin'
import { currentMonth, shiftMonth, monthLabel, formatMoney, salaryGross, salaryNet, MONTH_RE } from '@/lib/finance'
import { notifyUsers } from '@/lib/notify'
import { fineAmount } from '@/lib/work-schedule'
import { sweepTasks } from '@/lib/task-fines-server'
import { DEFAULT_TASK_FINE_PERCENT } from '@/lib/tasks'

export const dynamic = 'force-dynamic'

const MONEY_FIELDS = ['base_salary', 'kpi_bonus', 'bonus', 'penalty'] as const

function money(v: unknown, field: string): number {
  const n = Number(v ?? 0)
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000_000) {
    throw new HttpError(400, `${field}: noto'g'ri summa`)
  }
  return Math.round(n)
}

/** Tasdiqlangan avanslar: { [user_id|month]: summa } */
async function advancesMap(userIds: string[] | null, months: string[]) {
  const admin = getAdminClient()
  let q = admin.from('budget_requests').select('user_id, amount, month, status').eq('status', 'approved')
  if (months.length) q = q.in('month', months)
  if (userIds) {
    if (userIds.length === 0) return {}
    q = q.in('user_id', userIds)
  }
  const { data, error } = await q
  if (error) return {} // 008 ishlamagan (month ustuni yo'q) — avanslarsiz
  const map: Record<string, number> = {}
  for (const r of data || []) {
    const key = `${r.user_id}|${r.month}`
    map[key] = (map[key] || 0) + (Number(r.amount) || 0)
  }
  return map
}

/** Kech qolish jarimalari: { [user_id|month]: [...] } (010 ishlamagan bo'lsa — bo'sh) */
async function finesMap(userIds: string[] | null, months: string[]) {
  const admin = getAdminClient()
  let q = admin.from('late_fines').select('*').order('fine_date', { ascending: true })
  if (months.length) q = q.in('month', months)
  if (userIds) {
    if (userIds.length === 0) return {}
    q = q.in('user_id', userIds)
  }
  const { data, error } = await q
  if (error) return {}
  const map: Record<string, any[]> = {}
  for (const f of data || []) (map[`${f.user_id}|${f.month}`] ||= []).push(f)
  return map
}

type FineMap = Record<string, any[]>

/** Jarima ro'yxati summalari bilan (oklad hali belgilanmagan bo'lsa amount = null) */
function finesWithAmount(list: any[] | undefined, baseSalary: number | null) {
  return (list || []).map(f => ({
    id: f.id,
    kind: f.kind === 'task' ? 'task' : 'late',
    task_title: f.task_title ?? null,
    task_deadline: f.task_deadline ?? null,
    fine_date: f.fine_date,
    scheduled_start: f.scheduled_start ? String(f.scheduled_start).slice(0, 5) : null,
    check_in_time: f.check_in_time ? String(f.check_in_time).slice(0, 5) : null,
    late_minutes: f.late_minutes || 0,
    percent: Number(f.percent) || 0,
    status: f.status,
    cancel_reason: f.cancel_reason ?? null,
    cancelled_by_name: f.cancelled_by_name ?? null,
    amount: baseSalary === null ? null : fineAmount(baseSalary, f.percent),
  }))
}

function enrich(row: any, adv: Record<string, number>, fines: FineMap = {}) {
  const advance = adv[`${row.user_id}|${row.month}`] || 0
  const late_fines = finesWithAmount(fines[`${row.user_id}|${row.month}`], Number(row.base_salary) || 0)
  const active = late_fines.filter(f => f.status === 'active')
  const late_fine_total = active.reduce((t, f) => t + (f.amount || 0), 0)
  const taskActive = active.filter(f => f.kind === 'task')
  return {
    ...row,
    advance,
    gross: salaryGross(row),
    late_fines,
    // late_fine_* — barcha jarimalar (kech qolish + vazifa); task_fine_* — shundan vazifa bo'yicha
    late_fine_count: active.length,
    late_fine_total,
    task_fine_count: taskActive.length,
    task_fine_total: taskActive.reduce((t, f) => t + (f.amount || 0), 0),
    net: salaryNet(row, advance) - late_fine_total,
  }
}

// GET
//  Director/CTO: ?month=YYYY-MM&branch=  -> shu oy barcha xodimlar + maoshsiz xodimlar ro'yxati
//  Boshqalar:   faqat o'z maoshlari (barcha oylar)
export async function GET(req: Request) {
  try {
    const caller = await getCaller(req)
    requirePermission(caller, 'salary', 'view')
    const admin = getAdminClient()
    const params = new URL(req.url).searchParams
    await sweepTasks(admin) // muddati o'tgan vazifalar jarimasi maoshda darhol ko'rinsin

    if (caller.isSuperAdmin) {
      const month = MONTH_RE.test(params.get('month') || '') ? params.get('month')! : currentMonth()
      const branch = resolveBranchScope(caller, params.get('branch'))

      let sq = admin.from('salaries').select('*').eq('month', month).order('user_name', { ascending: true })
      if (branch) sq = sq.eq('branch_id', branch)
      const { data: rows, error } = await sq
      if (error) {
        if (/relation .*salaries|does not exist|schema cache/i.test(error.message)) {
          throw new HttpError(500, "Bazada 'salaries' jadvali yo'q. scripts/008_salary_budget_support_notifications.sql ni Supabase SQL Editor'da ishga tushiring.")
        }
        throw new HttpError(500, error.message)
      }

      let pq = admin.from('profiles').select('id, name, email, role, branch_id, is_active').order('name', { ascending: true })
      if (branch) pq = pq.eq('branch_id', branch)
      let { data: users, error: uErr } = await pq
      if (uErr) {
        let fq = admin.from('profiles').select('id, name, email, role').order('name', { ascending: true })
        const fb = await fq
        users = (fb.data || []) as any
      }

      const [adv, fines] = await Promise.all([advancesMap(null, [month]), finesMap(null, [month])])
      const list = (rows || []).map(r => enrich(r, adv, fines))

      // maoshi hali belgilanmagan xodimlarning shu oydagi kech qolishlari
      const finesByUser: Record<string, { count: number; percent: number; task_count: number }> = {}
      for (const [k, arr] of Object.entries(fines)) {
        const active = arr.filter(f => f.status === 'active')
        if (active.length) finesByUser[k.split('|')[0]] = {
          count: active.length,
          percent: active.reduce((t, f) => t + (Number(f.percent) || 0), 0),
          task_count: active.filter(f => f.kind === 'task').length,
        }
      }

      // maosh belgilanmagan xodimlarning shu oydagi avanslari ham ko'rinsin
      const pendingAdvances: Record<string, number> = {}
      for (const [k, v] of Object.entries(adv)) pendingAdvances[k.split('|')[0]] = v

      const totals = list.reduce(
        (t, r) => ({
          gross: t.gross + r.gross,
          advance: t.advance + r.advance,
          late_fines: t.late_fines + r.late_fine_total,
          net: t.net + r.net,
          paid: t.paid + (r.status === 'paid' ? r.net : 0),
        }),
        { gross: 0, advance: 0, late_fines: 0, net: 0, paid: 0 }
      )

      return NextResponse.json({
        isAdmin: true,
        month,
        rows: list,
        users: (users || []).filter((u: any) => u.is_active !== false),
        advancesByUser: pendingAdvances,
        finesByUser,
        totals,
      })
    }

    // oddiy xodim — faqat o'zi
    const { data: rows, error } = await admin
      .from('salaries')
      .select('*')
      .eq('user_id', caller.id)
      .order('month', { ascending: false })
      .limit(36)
    if (error) throw new HttpError(500, error.message)

    const months = Array.from(new Set([...(rows || []).map(r => r.month), currentMonth()]))
    const [adv, fines] = await Promise.all([advancesMap([caller.id], months), finesMap([caller.id], months)])
    const cur = currentMonth()
    const curRow = (rows || []).find(r => r.month === cur)

    return NextResponse.json({
      isAdmin: false,
      month: cur,
      rows: (rows || []).map(r => enrich(r, adv, fines)),
      currentAdvance: adv[`${caller.id}|${cur}`] || 0,
      // joriy oy kech qolishlari (maosh hali belgilanmagan bo'lsa ham ko'rinsin)
      currentFines: finesWithAmount(fines[`${caller.id}|${cur}`], curRow ? Number(curRow.base_salary) || 0 : null),
      ...(await (async () => {
        const { data } = await admin.from('profiles').select('*').eq('id', caller.id).maybeSingle()
        return {
          lateFineSettings: data && 'late_fine_enabled' in data
            ? { enabled: !!data.late_fine_enabled, percent: data.late_fine_percent != null ? Number(data.late_fine_percent) : 10 }
            : null,
          taskFineSettings: data && 'task_fine_enabled' in data
            ? { enabled: !!data.task_fine_enabled, percent: data.task_fine_percent != null ? Number(data.task_fine_percent) : DEFAULT_TASK_FINE_PERCENT }
            : null,
        }
      })()),
    })
  } catch (e) {
    return errorResponse(e)
  }
}

// POST — maosh belgilash (yaratish yoki shu oy uchun yangilash). Faqat Director/CTO.
//  { user_id, month, base_salary, kpi_bonus, bonus, penalty, note }
//  yoki { copy_from_previous: true, month } — o'tgan oy okladlarini ko'chirish
export async function POST(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const admin = getAdminClient()
    const body = await req.json().catch(() => ({}))

    const month = String(body.month || currentMonth())
    if (!MONTH_RE.test(month)) throw new HttpError(400, "Oy noto'g'ri (YYYY-MM)")

    // ---------- o'tgan oydan nusxa ----------
    if (body.copy_from_previous) {
      const prev = shiftMonth(month, -1)
      const [{ data: prevRows, error: pErr }, { data: curRows }] = await Promise.all([
        admin.from('salaries').select('*').eq('month', prev),
        admin.from('salaries').select('user_id').eq('month', month),
      ])
      if (pErr) throw new HttpError(500, pErr.message)
      const existing = new Set((curRows || []).map(r => String(r.user_id)))
      const branch = resolveBranchScope(caller, body.branch)
      const toInsert = (prevRows || [])
        .filter(r => !existing.has(String(r.user_id)))
        .filter(r => !branch || String(r.branch_id) === String(branch))
        .map(r => ({
          user_id: r.user_id,
          user_name: r.user_name,
          role: r.role,
          branch_id: r.branch_id,
          month,
          base_salary: r.base_salary,
          kpi_bonus: 0,
          bonus: 0,
          penalty: 0,
          status: 'pending',
          created_by: caller.id,
          created_by_name: caller.name,
        }))
      if (toInsert.length === 0) return NextResponse.json({ copied: 0 })
      const { error } = await admin.from('salaries').insert(toInsert)
      if (error) throw new HttpError(500, error.message)
      return NextResponse.json({ copied: toInsert.length })
    }

    // ---------- bitta xodim ----------
    const userId = String(body.user_id || '')
    if (!UUID_RE.test(userId)) throw new HttpError(400, 'Xodimni tanlang')

    const { data: profile } = await admin.from('profiles').select('*').eq('id', userId).maybeSingle()
    if (!profile) throw new HttpError(404, 'Xodim topilmadi')

    const values: Record<string, unknown> = {
      user_id: userId,
      user_name: profile.name || profile.email || 'Xodim',
      role: profile.role || null,
      branch_id: profile.branch_id != null ? String(profile.branch_id) : null,
      month,
      note: body.note ? String(body.note).slice(0, 500) : null,
    }
    for (const f of MONEY_FIELDS) values[f] = money(body[f], f)
    if ((values.base_salary as number) <= 0) throw new HttpError(400, 'Oklad (asosiy maosh) kiriting')

    const { data: existing } = await admin
      .from('salaries')
      .select('id, status')
      .eq('user_id', userId)
      .eq('month', month)
      .maybeSingle()

    let saved: any
    if (existing) {
      if (existing.status === 'paid') throw new HttpError(400, "Bu oy maoshi allaqachon to'langan — o'zgartirib bo'lmaydi")
      const { data, error } = await admin.from('salaries').update(values).eq('id', existing.id).select().maybeSingle()
      if (error) throw new HttpError(500, error.message)
      saved = data
    } else {
      const { data, error } = await admin
        .from('salaries')
        .insert({ ...values, status: 'pending', created_by: caller.id, created_by_name: caller.name })
        .select()
        .maybeSingle()
      if (error) throw new HttpError(500, error.message)
      saved = data
    }

    const [adv, fines] = await Promise.all([advancesMap([userId], [month]), finesMap([userId], [month])])
    const row = enrich(saved, adv, fines)

    await notifyUsers(admin, [userId], {
      type: 'salary',
      title: existing ? '💰 Maoshingiz yangilandi' : '💰 Maoshingiz belgilandi',
      message: `${monthLabel(month)}: hisoblangan ${formatMoney(row.gross)}${row.advance ? `, avans −${formatMoney(row.advance)}` : ''}${row.late_fine_total ? `, jarimalar (kech qolish / vazifa) −${formatMoney(row.late_fine_total)} (${row.late_fine_count} ta)` : ''}, qo'lga: ${formatMoney(row.net)}`,
      link: '/dashboard/salary',
    })

    return NextResponse.json(row)
  } catch (e) {
    return errorResponse(e)
  }
}

// PATCH — { id, status: 'paid' | 'pending' } yoki summalarni o'zgartirish
export async function PATCH(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const admin = getAdminClient()
    const body = await req.json().catch(() => ({}))
    const id = String(body.id || '')
    if (!UUID_RE.test(id)) throw new HttpError(400, 'id kerak')

    const { data: current } = await admin.from('salaries').select('*').eq('id', id).maybeSingle()
    if (!current) throw new HttpError(404, 'Yozuv topilmadi')

    const update: Record<string, unknown> = {}
    for (const f of MONEY_FIELDS) if (body[f] !== undefined) update[f] = money(body[f], f)
    if (body.note !== undefined) update.note = body.note ? String(body.note).slice(0, 500) : null
    if (body.status === 'paid' || body.status === 'pending') {
      update.status = body.status
      update.paid_at = body.status === 'paid' ? new Date().toISOString() : null
    }
    if (current.status === 'paid' && body.status !== 'pending' && Object.keys(update).some(k => (MONEY_FIELDS as readonly string[]).includes(k))) {
      throw new HttpError(400, "To'langan maoshni o'zgartirish uchun avval \"to'lanmagan\" holatiga qaytaring")
    }
    if (Object.keys(update).length === 0) throw new HttpError(400, "O'zgarish yo'q")

    const { data, error } = await admin.from('salaries').update(update).eq('id', id).select().maybeSingle()
    if (error) throw new HttpError(500, error.message)

    const [adv, fines] = await Promise.all([advancesMap([String(data.user_id)], [data.month]), finesMap([String(data.user_id)], [data.month])])
    const row = enrich(data, adv, fines)

    if (update.status === 'paid' && current.status !== 'paid') {
      await notifyUsers(admin, [String(data.user_id)], {
        type: 'salary',
        title: "✅ Maoshingiz to'landi",
        message: `${monthLabel(data.month)} oyi maoshi: ${formatMoney(row.net)} to'landi`,
        link: '/dashboard/salary',
      })
    } else if (update.status === undefined) {
      await notifyUsers(admin, [String(data.user_id)], {
        type: 'salary',
        title: '💰 Maoshingiz yangilandi',
        message: `${monthLabel(data.month)}: qo'lga ${formatMoney(row.net)}`,
        link: '/dashboard/salary',
      })
    }

    return NextResponse.json(row)
  } catch (e) {
    return errorResponse(e)
  }
}

// DELETE — ?id=
export async function DELETE(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!UUID_RE.test(id)) throw new HttpError(400, 'id kerak')
    const admin = getAdminClient()
    const { data: current } = await admin.from('salaries').select('status').eq('id', id).maybeSingle()
    if (!current) throw new HttpError(404, 'Yozuv topilmadi')
    if (current.status === 'paid') throw new HttpError(400, "To'langan maoshni o'chirib bo'lmaydi")
    const { error } = await admin.from('salaries').delete().eq('id', id)
    if (error) throw new HttpError(500, error.message)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return errorResponse(e)
  }
}
