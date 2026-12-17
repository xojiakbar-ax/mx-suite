// =====================================================================
// Ish vaqti va kech qolish jarimasi — umumiy hisob-kitob (server + klient)
// =====================================================================

export const DEFAULT_WORK_START = '08:00'
export const DEFAULT_WORK_END = '18:00'
export const DEFAULT_LATE_FINE_PERCENT = 10

export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/

/** '09:30' | '09:30:00' -> '09:30' (noto'g'ri bo'lsa null) */
export function hhmm(t?: string | null): string | null {
  if (!t) return null
  const s = String(t).slice(0, 5)
  return TIME_RE.test(s) ? s : null
}

/** '09:30' -> 570 */
export function toMin(t?: string | null): number | null {
  const s = hhmm(t)
  if (!s) return null
  const [h, m] = s.split(':').map(Number)
  return h * 60 + m
}

export interface ScheduleSource {
  work_start_time?: string | null
  work_end_time?: string | null
}
export interface BranchSource {
  work_start_time?: string | null
  late_grace_minutes?: number | string | null
}

export interface Schedule {
  start: string
  end: string
  grace: number
  /** 'user' — xodimga alohida belgilangan, 'branch' — filialdan, 'default' — 08:00–18:00 */
  source: 'user' | 'branch' | 'default'
}

/** Xodimning amaldagi ish vaqti: shaxsiy → filial → 08:00–18:00 */
export function resolveSchedule(profile?: ScheduleSource | null, branch?: BranchSource | null): Schedule {
  const own = hhmm(profile?.work_start_time)
  const branchStart = hhmm(branch?.work_start_time)
  const start = own || branchStart || DEFAULT_WORK_START
  const end = hhmm(profile?.work_end_time) || DEFAULT_WORK_END
  const grace = Math.max(0, Math.round(Number(branch?.late_grace_minutes) || 0))
  return { start, end, grace, source: own ? 'user' : branchStart ? 'branch' : 'default' }
}

/** Necha daqiqa kech qoldi (ruxsat etilgan muhlat hisobga olinmagan holda) */
export function lateMinutesOf(checkIn: string | null | undefined, start: string): number {
  const a = toMin(checkIn)
  const s = toMin(start)
  if (a === null || s === null) return 0
  return Math.max(0, a - s)
}

/** Necha daqiqa erta ketdi (tungi smenada — ish tugashi boshlanishidan oldin bo'lsa — hisoblanmaydi) */
export function earlyLeaveMinutesOf(checkOut: string | null | undefined, start: string, end: string): number {
  const o = toMin(checkOut)
  const s = toMin(start)
  const e = toMin(end)
  if (o === null || s === null || e === null || e <= s) return 0
  return Math.max(0, e - o)
}

/** Bitta kech qolish jarimasi summasi: oklad × foiz */
export function fineAmount(baseSalary: number | string | null | undefined, percent: number | string | null | undefined): number {
  const base = Number(baseSalary) || 0
  const p = Number(percent) || 0
  return Math.round((base * p) / 100)
}
