import { NextResponse } from 'next/server'
import { getAdminClient, getCaller, requireSuperAdmin, resolveBranchScope, errorResponse, HttpError, UUID_RE } from '@/lib/supabase/admin'
import { resolveSchedule, hhmm, TIME_RE, DEFAULT_LATE_FINE_PERCENT } from '@/lib/work-schedule'

export const dynamic = 'force-dynamic'

const SETUP_HINT =
  "Bazada ish vaqti ustunlari yo'q. Supabase SQL Editor'da scripts/010_work_schedule_late_fines.sql ni ishga tushiring."

/** Ish vaqti va jarima sozlamasini kim ko'ra oladi: Direktor (davomatdan ozod) bundan tashqari hamma */
const EXEMPT_ROLES = ['director']

// GET ?branch= — xodimlar ish vaqti va jarima sozlamasi (faqat Direktor/CTO)
export async function GET(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const admin = getAdminClient()
    const branch = resolveBranchScope(caller, new URL(req.url).searchParams.get('branch'))

    let pq = admin.from('profiles').select('*').order('name', { ascending: true })
    if (branch) pq = pq.eq('branch_id', branch)
    const [{ data: profiles, error }, { data: branches }] = await Promise.all([pq, admin.from('branches').select('*')])
    if (error) throw new HttpError(500, error.message)

    const sample = (profiles || [])[0]
    const ready = !sample || 'late_fine_enabled' in sample
    const branchById = new Map<string, any>((branches || []).map(b => [String(b.id), b]))

    const users = (profiles || [])
      .filter(p => !EXEMPT_ROLES.includes(String(p.role)) && p.is_active !== false)
      .map(p => {
        const br = p.branch_id != null ? branchById.get(String(p.branch_id)) : null
        const eff = resolveSchedule(p, br)
        const fallback = resolveSchedule(null, br)
        return {
          id: p.id,
          name: p.name || p.email || '—',
          role: p.role,
          branch_id: p.branch_id ?? null,
          work_start_time: hhmm(p.work_start_time),
          work_end_time: hhmm(p.work_end_time),
          late_fine_enabled: !!p.late_fine_enabled,
          late_fine_percent: p.late_fine_percent != null ? Number(p.late_fine_percent) : DEFAULT_LATE_FINE_PERCENT,
          effective_start: eff.start,
          effective_end: eff.end,
          default_start: fallback.start,
          default_end: fallback.end,
          grace: eff.grace,
        }
      })

    return NextResponse.json({ ready, setupHint: ready ? null : SETUP_HINT, users })
  } catch (e) {
    return errorResponse(e)
  }
}

// PATCH — { user_ids: [...] | user_id, work_start_time?, work_end_time?, late_fine_enabled?, late_fine_percent? }
//   work_start_time / work_end_time: 'HH:MM' yoki null (filial/standart vaqtga qaytarish)
export async function PATCH(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const body = await req.json().catch(() => ({}))

    const ids: string[] = Array.isArray(body.user_ids) ? body.user_ids.map(String) : body.user_id ? [String(body.user_id)] : []
    if (ids.length === 0 || ids.some(id => !UUID_RE.test(id))) throw new HttpError(400, 'Xodimni tanlang')
    if (ids.length > 500) throw new HttpError(400, 'Juda ko‘p xodim tanlandi')

    const update: Record<string, unknown> = {}
    for (const f of ['work_start_time', 'work_end_time'] as const) {
      if (body[f] === undefined) continue
      if (body[f] === null || body[f] === '') update[f] = null
      else if (TIME_RE.test(String(body[f]))) update[f] = String(body[f]).slice(0, 5)
      else throw new HttpError(400, 'Vaqt noto‘g‘ri (HH:MM)')
    }
    if (body.late_fine_enabled !== undefined) update.late_fine_enabled = !!body.late_fine_enabled
    if (body.late_fine_percent !== undefined) {
      const n = Number(body.late_fine_percent)
      if (!Number.isFinite(n) || n < 0 || n > 100) throw new HttpError(400, 'Jarima foizi 0–100 oralig‘ida bo‘lishi kerak')
      update.late_fine_percent = Math.round(n * 100) / 100
    }
    if (Object.keys(update).length === 0) throw new HttpError(400, "O'zgarish yo'q")

    const s = (update.work_start_time ?? body.current_start) as string | null | undefined
    const e = (update.work_end_time ?? body.current_end) as string | null | undefined
    if (s && e && s === e) throw new HttpError(400, 'Ish boshlanishi va tugashi bir xil bo‘lishi mumkin emas')

    const admin = getAdminClient()
    const { data, error } = await admin.from('profiles').update(update).in('id', ids).select('id')
    if (error) {
      if (/work_start_time|late_fine|schema cache|does not exist/i.test(error.message)) throw new HttpError(500, SETUP_HINT)
      throw new HttpError(500, error.message)
    }
    return NextResponse.json({ updated: (data || []).length })
  } catch (e) {
    return errorResponse(e)
  }
}
