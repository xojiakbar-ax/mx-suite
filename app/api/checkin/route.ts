import { createClient } from '@/lib/supabase/server'
import { getAdminClient, getCheckInColumns, getCaller, resolveBranchScope, errorResponse } from '@/lib/supabase/admin'
import { hasPermission } from '@/lib/permissions'
import { resolveSchedule, lateMinutesOf, fineAmount, DEFAULT_LATE_FINE_PERCENT } from '@/lib/work-schedule'
import { notifyUsers } from '@/lib/notify'
import { formatMoney } from '@/lib/finance'
import { NextRequest, NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const TZ = 'Asia/Tashkent'

function tashkentNow() {
  const now = new Date()
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now)
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: TZ,
  }).formatToParts(now)
  const hours = Number(parts.find(p => p.type === 'hour')?.value) % 24
  const minutes = Number(parts.find(p => p.type === 'minute')?.value)
  const time = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
  return { date, time, hours, minutes }
}

function mapRow(item: any) {
  return {
    id: item.id,
    userId: item.user_id,
    userName: item.user_name || 'No name',
    branchId: item.branch_id ?? null,
    date: item.check_in_date,
    checkInTime: item.check_in_time,
    checkOutTime: item.check_out_time,
    isLate: item.is_late,
    lateMinutes: item.late_minutes ?? 0,
    penalty: item.penalty,
    checkInImage: item.check_in_image,
    caption: item.caption,
  }
}

/** Ustun hali yo'q bo'lsa (migratsiya ishga tushmagan) — o'sha ustunsiz qayta urinish */
async function insertWithFallback(supabase: any, row: Record<string, unknown>) {
  let payload = { ...row }
  for (let i = 0; i < 4; i++) {
    const res = await supabase.from('check_ins').insert(payload).select().single()
    const missing = res.error?.message?.match(/'([a-z_]+)' column|column "?([a-z_]+)"? .*does not exist/i)
    const col = missing?.[1] || missing?.[2]
    if (res.error && col && col in payload) {
      delete payload[col]
      continue
    }
    return res
  }
  return supabase.from('check_ins').insert(payload).select().single()
}

// 📥 GET — check-inlar (ruxsat va filial bo'yicha)
export async function GET(request: NextRequest) {
  try {
    const caller = await getCaller(request)
    const admin = getAdminClient()
    const cols = await getCheckInColumns(admin)

    // 🔎 ?mine=today — faqat o'zining bugungi check-in'i (sahifa holatini tiklash uchun)
    if (request.nextUrl.searchParams.get('mine') === 'today') {
      const { data, error } = await admin
        .from('check_ins')
        .select(cols.join(', '))
        .eq('user_id', caller.id)
        .eq('check_in_date', tashkentNow().date)
        .limit(1)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ checkIn: data?.[0] ? mapRow(data[0]) : null })
    }

    let q = admin
      .from('check_ins')
      .select(cols.join(', '))
      .order('check_in_date', { ascending: false })
      .order('check_in_time', { ascending: false })
      .limit(100)

    if (!hasPermission(caller.permissions, 'attendance', 'view')) {
      q = q.eq('user_id', caller.id)
    } else {
      const branch = resolveBranchScope(caller, request.nextUrl.searchParams.get('branch'))
      if (branch && cols.includes('branch_id')) q = q.eq('branch_id', branch)
    }

    const { data, error } = await q
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json((data || []).map(mapRow))
  } catch (e) {
    return errorResponse(e)
  }
}

// 📤 POST — check-in
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { check_in_image, caption } = body

    const { date: today, time: checkInTime, hours, minutes } = tashkentNow()

    // Foydalanuvchi tasdiqlangan — profil/jadvalni RLS'dan qat'i nazar o'qish uchun admin klient (bo'lmasa oddiy klient)
    let db: any = supabase
    try { db = getAdminClient() } catch { db = supabase }

    // Bugun allaqachon check-in qilinganmi — bor bo'lsa, mavjud yozuv qaytariladi (klient holatini tiklaydi)
    const alreadyResponse = async () => {
      const { data: rows } = await db
        .from('check_ins')
        .select('*')
        .eq('user_id', user.id)
        .eq('check_in_date', today)
        .limit(1)
      return NextResponse.json(
        { error: 'Siz bugun allaqachon check-in qilgansiz', already: true, existing: rows?.[0] ? mapRow(rows[0]) : null },
        { status: 409 }
      )
    }

    const { data: existingRows } = await db
      .from('check_ins')
      .select('id')
      .eq('user_id', user.id)
      .eq('check_in_date', today)
      .limit(1)

    if (existingRows?.length) {
      return alreadyResponse()
    }

    // 👤 Profil va filial (ish boshlanish vaqti filialga qarab)
    const { data: profile } = await db.from('profiles').select('*').eq('id', user.id).maybeSingle()
    const branchId: string | null = profile?.branch_id ?? null

    // Ish vaqti: xodimga alohida belgilangan → filialniki → 08:00
    let branch: any = null
    if (branchId) {
      const { data } = await db
        .from('branches')
        .select('work_start_time, late_grace_minutes')
        .eq('id', branchId)
        .maybeSingle()
      branch = data
    }
    const schedule = resolveSchedule(profile, branch)
    const lateMinutes = lateMinutesOf(checkInTime, schedule.start)
    const is_late = lateMinutes > schedule.grace

    const userName = profile?.name || user.user_metadata?.name || user.email || 'User'

    const row = {
      user_id: user.id,
      user_name: userName,
      branch_id: branchId,
      check_in_date: today,
      check_in_time: checkInTime,
      check_out_time: null,
      is_late,
      late_minutes: is_late ? lateMinutes : 0,
      scheduled_start: schedule.start,
      scheduled_end: schedule.end,
      penalty: 0,
      check_in_image,
      caption: caption || '',
    }
    let { data, error } = await insertWithFallback(supabase, row)
    // RLS insertni rad etsa — user_id serverda tasdiqlangan, admin klient bilan yoziladi
    if (error && /row-level security|permission denied/i.test(error.message || '') && db !== supabase) {
      ;({ data, error } = await insertWithFallback(db, row))
    }

    // Bir vaqtda 2 ta so'rov kelsa (ikki marta bosish, 2 ta tab) — baza unique cheklovi ikkinchisini to'xtatadi
    if (error && (error.code === '23505' || /duplicate key|unique constraint/i.test(error.message || ''))) {
      return alreadyResponse()
    }

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const mapped = mapRow(data)

    // ⏰ Kech qoldi va jarima yoqilgan bo'lsa — avtomatik jarima (oklad × foiz)
    let fine: { percent: number; amount: number | null } | null = null
    if (is_late && profile?.late_fine_enabled) {
      fine = await createLateFine({
        profile,
        userName,
        branchId,
        checkInId: data?.id,
        date: today,
        time: checkInTime,
        start: schedule.start,
        lateMinutes,
      })
    }
    // eski klient kodi bilan moslik uchun ikkala format ham qaytariladi
    return NextResponse.json({
      ...mapped,
      scheduledStart: schedule.start,
      scheduledEnd: schedule.end,
      fine,
      is_late: mapped.isLate,
      check_in_image: mapped.checkInImage,
    })
  } catch {
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

// 🚪 PATCH — check-out (bugungi yozuvga ketish vaqtini yozadi)
export async function PATCH() {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    const { date, time } = tashkentNow()
    const checkout = (c: any) => c
      .from('check_ins')
      .update({ check_out_time: time })
      .eq('user_id', user.id)
      .eq('check_in_date', date)
      .select()
      .maybeSingle()
    let { data, error } = await checkout(supabase)
    // RLS yozuvni yashirsa — foydalanuvchi tasdiqlangan, admin klient bilan
    if (!data) {
      try { ({ data, error } = await checkout(getAdminClient())) } catch {}
    }

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (!data) return NextResponse.json({ error: 'Bugun check-in topilmadi' }, { status: 404 })
    return NextResponse.json(mapRow(data))
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/** Kech qolish jarimasini yozadi va xodimga xabar beradi. Xatolik check-in'ni to'xtatmaydi. */
async function createLateFine(o: {
  profile: any
  userName: string
  branchId: string | null
  checkInId?: string | number
  date: string
  time: string
  start: string
  lateMinutes: number
}): Promise<{ percent: number; amount: number | null } | null> {
  try {
    const admin = getAdminClient()
    const month = o.date.slice(0, 7)
    const percentRaw = Number(o.profile?.late_fine_percent)
    const percent = Number.isFinite(percentRaw) && percentRaw >= 0 ? percentRaw : DEFAULT_LATE_FINE_PERCENT
    if (percent <= 0) return null

    const { error } = await admin.from('late_fines').insert({
      user_id: o.profile.id,
      user_name: o.userName,
      branch_id: o.branchId != null ? String(o.branchId) : null,
      check_in_id: o.checkInId != null ? String(o.checkInId) : null,
      fine_date: o.date,
      month,
      scheduled_start: o.start,
      check_in_time: o.time,
      late_minutes: o.lateMinutes,
      percent,
      status: 'active',
    })
    if (error) {
      if (!/duplicate|unique/i.test(error.message)) console.error('[late_fines]', error.message)
      return null
    }

    const { data: salary } = await admin
      .from('salaries')
      .select('base_salary')
      .eq('user_id', o.profile.id)
      .eq('month', month)
      .maybeSingle()
    const amount = salary ? fineAmount(salary.base_salary, percent) : null

    await notifyUsers(admin, [String(o.profile.id)], {
      type: 'salary',
      title: '⏰ Kech qolganingiz uchun jarima',
      message:
        `${o.date}: ish ${o.start} da boshlanadi, siz ${o.time} da keldingiz (${o.lateMinutes} daq. kech). ` +
        `Jarima: oylikning ${percent}%` +
        (amount !== null ? ` — ${formatMoney(amount)}` : " (maosh belgilanganda hisoblanadi)"),
      link: '/dashboard/salary',
    })
    return { percent, amount }
  } catch (e) {
    console.error('[late_fines]', e)
    return null
  }
}
