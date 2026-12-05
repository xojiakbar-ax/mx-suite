import { createClient } from '@/lib/supabase/server'
import { getAdminClient, getCheckInColumns, getCaller, resolveBranchScope, errorResponse } from '@/lib/supabase/admin'
import { hasPermission } from '@/lib/permissions'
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

    const { data: existing } = await supabase
      .from('check_ins')
      .select('id')
      .eq('user_id', user.id)
      .eq('check_in_date', today)
      .maybeSingle()

    if (existing) {
      return NextResponse.json(
        { error: 'Siz bugun allaqachon check-in qilgansiz' },
        { status: 400 }
      )
    }

    // 👤 Profil va filial (ish boshlanish vaqti filialga qarab)
    const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle()
    const branchId: string | null = profile?.branch_id ?? null

    let startH = 8
    let startM = 0
    let grace = 0
    if (branchId) {
      const { data: branch } = await supabase
        .from('branches')
        .select('work_start_time, late_grace_minutes')
        .eq('id', branchId)
        .maybeSingle()
      if (branch?.work_start_time) {
        const [h, m] = String(branch.work_start_time).split(':').map(Number)
        if (Number.isFinite(h)) startH = h
        if (Number.isFinite(m)) startM = m
      }
      grace = Number(branch?.late_grace_minutes || 0)
    }

    const lateMinutes = Math.max(0, hours * 60 + minutes - (startH * 60 + startM))
    const is_late = lateMinutes > grace

    const userName = profile?.name || user.user_metadata?.name || user.email || 'User'

    const { data, error } = await insertWithFallback(supabase, {
      user_id: user.id,
      user_name: userName,
      branch_id: branchId,
      check_in_date: today,
      check_in_time: checkInTime,
      check_out_time: null,
      is_late,
      late_minutes: is_late ? lateMinutes : 0,
      penalty: 0,
      check_in_image,
      caption: caption || '',
    })

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    const mapped = mapRow(data)
    // eski klient kodi bilan moslik uchun ikkala format ham qaytariladi
    return NextResponse.json({
      ...mapped,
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
    const { data, error } = await supabase
      .from('check_ins')
      .update({ check_out_time: time })
      .eq('user_id', user.id)
      .eq('check_in_date', date)
      .select()
      .maybeSingle()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (!data) return NextResponse.json({ error: 'Bugun check-in topilmadi' }, { status: 404 })
    return NextResponse.json(mapRow(data))
  } catch {
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
