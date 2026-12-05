import { NextResponse } from 'next/server'
import {
  getCheckInColumns,
  getAdminClient,
  getCaller,
  requirePermission,
  resolveBranchScope,
  errorResponse,
  HttpError,
  ID_RE,
} from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MAX_RANGE_DAYS = 93
/** Check-in qilmaydigan rollar (davomat hisobiga kirmaydi) */
const EXEMPT_ROLES = ['director']

function lateFromTime(time?: string | null, start = '08:00') {
  if (!time) return 0
  const [h, m] = time.split(':').map(Number)
  const [sh, sm] = start.split(':').map(Number)
  if (!Number.isFinite(h)) return 0
  return Math.max(0, h * 60 + (m || 0) - (sh * 60 + (sm || 0)))
}

function tashkentToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date())
}
function shiftDate(date: string, days: number) {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/**
 * GET /api/attendance?branch=<id|all>&from=YYYY-MM-DD&to=YYYY-MM-DD
 * Standart: oxirgi 30 kun. Eski ma'lumotlar bazada saqlanadi va
 * sana oralig'ini o'zgartirib ko'rish mumkin.
 */
export async function GET(req: Request) {
  try {
    const caller = await getCaller(req)
    requirePermission(caller, 'attendance', 'view')

    const sp = new URL(req.url).searchParams
    const branch = resolveBranchScope(caller, sp.get('branch'))
    const today = tashkentToday()

    let to = sp.get('to') || today
    let from = sp.get('from') || shiftDate(to, -29)
    if (!DATE_RE.test(from) || !DATE_RE.test(to)) throw new HttpError(400, 'Sana formati noto‘g‘ri')
    if (from > to) [from, to] = [to, from]
    if (to > today) to = today
    const span = (Date.parse(to) - Date.parse(from)) / 86400000
    if (span > MAX_RANGE_DAYS) from = shiftDate(to, -MAX_RANGE_DAYS)

    const admin = getAdminClient()

    let pq = admin.from('profiles').select('*').order('name', { ascending: true })
    if (branch) pq = pq.eq('branch_id', branch)

    const cols = await getCheckInColumns(admin)
    const hasBranchCol = cols.includes('branch_id')

    // Filial bo'yicha: check_ins.branch_id bo'lmasa — xodimlar ro'yxati orqali
    let branchUserIds: string[] | null = null
    if (branch && !hasBranchCol) {
      const { data: bu } = await admin.from('profiles').select('id').eq('branch_id', branch)
      branchUserIds = (bu || []).map(u => u.id)
    }

    // Supabase bir so'rovda 1000 qatordan ko'p bermaydi — sahifalab olamiz
    const fetchCheckIns = async () => {
      if (branchUserIds && branchUserIds.length === 0) return []
      const PAGE = 1000
      const rows: any[] = []
      for (let offset = 0; offset < 50000; offset += PAGE) {
        let cq = admin
          .from('check_ins')
          .select(cols.join(', '))
          .gte('check_in_date', from)
          .lte('check_in_date', to)
          .order('check_in_date', { ascending: false })
          .order('id', { ascending: true })
          .range(offset, offset + PAGE - 1)
        if (branch && hasBranchCol) cq = cq.eq('branch_id', branch)
        if (branchUserIds) cq = cq.in('user_id', branchUserIds)
        const { data, error } = await cq
        if (error) throw new HttpError(500, error.message)
        rows.push(...(data || []))
        if (!data || data.length < PAGE) break
      }
      return rows
    }

    const bq = admin.from('branches').select('*').order('created_at', { ascending: true })

    const [pRes, checkIns, bRes] = await Promise.all([pq, fetchCheckIns(), bq])
    if (pRes.error) throw new HttpError(500, pRes.error.message)

    const employees = (pRes.data || [])
      .filter(p => !EXEMPT_ROLES.includes(p.role) && p.is_active !== false)
      .map(p => ({
        id: p.id,
        name: p.name || p.email || 'No name',
        email: p.email,
        role: p.role,
        branch_id: p.branch_id ?? null,
        avatar_url: p.avatar_url ?? null,
        created_at: p.created_at,
      }))

    // late_minutes ustuni bo'lmasa — kelgan vaqt va filial ish boshlanishidan hisoblanadi
    const profileBranch = new Map<string, string | null>((pRes.data || []).map(p => [p.id, p.branch_id ?? null]))
    const branchStart = new Map<string, string>((bRes.data || []).map(b => [b.id, String(b.work_start_time || '08:00')]))
    const startOf = (bid?: string | null) => (bid && branchStart.get(bid)) || '08:00'

    const branches = bRes.error
      ? []
      : (bRes.data || []).filter(b => caller.isSuperAdmin || String(b.id) === caller.branchId)

    return NextResponse.json({
      from,
      to,
      today,
      branch: branch || 'all',
      canManage: caller.permissions.includes('attendance.manage'),
      branches,
      employees,
      records: checkIns.map((r: any) => ({
        id: r.id,
        user_id: r.user_id,
        user_name: r.user_name,
        branch_id: r.branch_id ?? null,
        date: r.check_in_date,
        check_in_time: r.check_in_time,
        check_out_time: r.check_out_time,
        is_late: !!r.is_late,
        late_minutes: r.late_minutes ?? (r.is_late ? lateFromTime(r.check_in_time, startOf(r.branch_id ?? profileBranch.get(r.user_id))) : 0),
        penalty: r.penalty ?? 0,
        caption: r.caption,
      })),
    })
  } catch (e) {
    return errorResponse(e)
  }
}

// DELETE /api/attendance?id=<checkin id> — xato yozuvni o'chirish
export async function DELETE(req: Request) {
  try {
    const caller = await getCaller(req)
    requirePermission(caller, 'attendance', 'manage')
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!ID_RE.test(id)) throw new HttpError(400, 'ID noto‘g‘ri')

    const admin = getAdminClient()
    const { data: row } = await admin.from('check_ins').select('id, branch_id').eq('id', id).maybeSingle()
    if (!row) throw new HttpError(404, 'Yozuv topilmadi')
    if (!caller.isSuperAdmin && row.branch_id && String(row.branch_id) !== caller.branchId) {
      throw new HttpError(403, 'Boshqa filial yozuvi')
    }

    const { error } = await admin.from('check_ins').delete().eq('id', id)
    if (error) throw new HttpError(400, error.message)
    return NextResponse.json({ success: true })
  } catch (e) {
    return errorResponse(e)
  }
}
