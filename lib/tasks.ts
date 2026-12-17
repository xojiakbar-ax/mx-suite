// =====================================================================
// Vazifalar — umumiy (server + klient) yordamchilar
// =====================================================================

export const TASK_RETENTION_MONTHS = 3
export const DEFAULT_TASK_FINE_PERCENT = 5
export const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/

const TZ = 'Asia/Tashkent'

/** Toshkent bo'yicha bugungi sana: 'YYYY-MM-DD' */
export function todayTashkent(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d)
}

/** Saqlash muddati chegarasi (shundan eski vazifalar o'chiriladi / ko'rsatilmaydi) */
export function retentionCutoff(now: Date = new Date()): Date {
  const d = new Date(now)
  d.setMonth(d.getMonth() - TASK_RETENTION_MONTHS)
  return d
}

/** Muddatning sanasi: 'YYYY-MM-DD' (Toshkent bo'yicha) */
export function deadlineDate(deadline?: string | null): string | null {
  if (!deadline) return null
  const s = String(deadline)
  if (DATE_RE.test(s.slice(0, 10)) && (s.length === 10 || /T00:00(:00(\.0+)?)?(Z|[+-]00(:?00)?)?$/.test(s))) {
    return s.slice(0, 10)
  }
  const d = new Date(s)
  return isNaN(d.getTime()) ? null : todayTashkent(d)
}

/**
 * Muddat qachon tugaydi. Faqat sana bo'lsa — o'sha kunning oxiri (23:59:59, Toshkent),
 * aniq vaqt bo'lsa — o'sha vaqt.
 */
export function deadlineEnd(deadline?: string | null): Date | null {
  if (!deadline) return null
  const s = String(deadline)
  if (DATE_RE.test(s.slice(0, 10)) && (s.length === 10 || /T00:00(:00(\.0+)?)?(Z|[+-]00(:?00)?)?$/.test(s))) {
    return new Date(`${s.slice(0, 10)}T23:59:59+05:00`)
  }
  const d = new Date(s)
  return isNaN(d.getTime()) ? null : d
}

export interface TaskLike {
  status?: string | null
  deadline?: string | null
  completed_at?: string | null
}

/** Vazifa muddatida bajarilmaganmi (hozir kechikkan yoki kech bajarilgan) */
export function isTaskOverdue(task: TaskLike, now: number = Date.now()): boolean {
  if (task.status === 'cancelled') return false
  const end = deadlineEnd(task.deadline)
  if (!end || end.getTime() >= now) return false
  if (task.status !== 'completed') return true
  return !!task.completed_at && new Date(task.completed_at).getTime() > end.getTime()
}

// =====================================================================
// Muddat eslatmalari, vazifa holati (sog'ligi) va xodim natijalari
// =====================================================================

const DAY_MS = 86_400_000

/** 'YYYY-MM-DD' + n kun (Toshkent kalendari bo'yicha) */
export function addDaysISO(date: string, days: number): string {
  return todayTashkent(new Date(new Date(`${date}T12:00:00+05:00`).getTime() + days * DAY_MS))
}

/** Ochiq (hali bajarilmagan) vazifami */
export function isTaskOpen(task: TaskLike): boolean {
  const s = task.status || 'pending'
  return s === 'pending' || s === 'in_progress'
}

export type ReminderKind = 'due_tomorrow' | 'due_today' | 'overdue'

/** Yangi yaratilgan vazifaga darhol eslatma yuborilmaydi (xodim hozirgina muddatni o'zi qo'ydi) */
export const REMINDER_FRESH_MS = 60 * 60 * 1000
/** Muddati shuncha kundan ko'proq oldin o'tgan vazifalar uchun "muddati o'tdi" eslatmasi yuborilmaydi */
export const OVERDUE_REMINDER_DAYS = 3

/** Hozir qaysi eslatma kerak (yo'q bo'lsa null). Faqat eng dolzarb bosqich qaytadi. */
export function reminderStage(
  task: TaskLike & { created_at?: string | null },
  now: number = Date.now()
): ReminderKind | null {
  if (!isTaskOpen(task)) return null
  const dl = deadlineDate(task.deadline)
  const end = deadlineEnd(task.deadline)
  if (!dl || !end) return null
  if (end.getTime() < now) {
    return now - end.getTime() <= OVERDUE_REMINDER_DAYS * DAY_MS ? 'overdue' : null
  }
  if (task.created_at) {
    const created = new Date(task.created_at).getTime()
    if (Number.isFinite(created) && now - created < REMINDER_FRESH_MS) return null
  }
  const today = todayTashkent(new Date(now))
  if (dl === today) return 'due_today'
  if (dl === addDaysISO(today, 1)) return 'due_tomorrow'
  return null
}

export type TaskHealth =
  | 'done' // muddatida bajarildi
  | 'done_late' // kech bajarildi
  | 'overdue' // muddati o'tdi, bajarilmagan
  | 'due_today' // bugun tugaydi
  | 'due_soon' // ertaga tugaydi
  | 'at_risk' // vaqt ko'p o'tdi, ish kam
  | 'on_track' // me'yorida
  | 'no_deadline'
  | 'cancelled'

export interface TaskInsightInput extends TaskLike {
  progress?: number | null
  created_at?: string | null
}

export function taskProgress(task: TaskInsightInput): number {
  if (task.status === 'completed') return 100
  const p = Math.round(Number(task.progress) || 0)
  return Math.max(0, Math.min(100, p))
}

/** Vazifa uchun ajratilgan vaqtning qancha qismi o'tdi (0..1). Muddat yo'q bo'lsa null. */
export function timeElapsedRatio(task: TaskInsightInput, now: number = Date.now()): number | null {
  const end = deadlineEnd(task.deadline)
  if (!end) return null
  let start = task.created_at ? new Date(task.created_at).getTime() : NaN
  if (!Number.isFinite(start) || start >= end.getTime()) start = end.getTime() - DAY_MS
  return Math.max(0, Math.min(1, (now - start) / (end.getTime() - start)))
}

export function taskHealth(task: TaskInsightInput, now: number = Date.now()): TaskHealth {
  if (task.status === 'cancelled') return 'cancelled'
  if (task.status === 'completed') return isTaskOverdue(task, now) ? 'done_late' : 'done'
  const dl = deadlineDate(task.deadline)
  const end = deadlineEnd(task.deadline)
  if (!dl || !end) return 'no_deadline'
  if (end.getTime() < now) return 'overdue'
  const today = todayTashkent(new Date(now))
  if (dl === today) return 'due_today'
  if (dl === addDaysISO(today, 1)) return 'due_soon'
  const ratio = timeElapsedRatio(task, now) ?? 0
  if (ratio >= 0.5 && taskProgress(task) + 25 < ratio * 100) return 'at_risk'
  return 'on_track'
}

export interface TaskSummary {
  total: number // bekor qilinganlarsiz
  done: number
  doneOnTime: number
  doneLate: number
  inProgress: number
  pending: number
  overdue: number // ochiq va muddati o'tgan
  dueSoon: number // ochiq, bugun yoki ertaga tugaydi
  atRisk: number
  open: number
  avgProgress: number // ochiq vazifalar bo'yicha o'rtacha bajarilish, %
  completionRate: number // bajarilgan / jami, %
  /** muddatida bajarilgan / muddati kelgan (bajarilgan + muddati o'tgan), %. Hali baholab bo'lmasa null */
  onTimeRate: number | null
  fined: number
}

export function summarizeTasks(
  tasks: (TaskInsightInput & { fine?: { status?: string } | null })[],
  now: number = Date.now()
): TaskSummary {
  const s: TaskSummary = {
    total: 0, done: 0, doneOnTime: 0, doneLate: 0, inProgress: 0, pending: 0, overdue: 0,
    dueSoon: 0, atRisk: 0, open: 0, avgProgress: 0, completionRate: 0, onTimeRate: null, fined: 0,
  }
  let progressSum = 0
  for (const t of tasks) {
    if (t.fine?.status === 'active') s.fined++
    const h = taskHealth(t, now)
    if (h === 'cancelled') continue
    s.total++
    if (h === 'done' || h === 'done_late') {
      s.done++
      if (h === 'done') s.doneOnTime++
      else s.doneLate++
      continue
    }
    s.open++
    progressSum += taskProgress(t)
    if (t.status === 'in_progress') s.inProgress++
    else s.pending++
    if (h === 'overdue') s.overdue++
    if (h === 'due_today' || h === 'due_soon') s.dueSoon++
    if (h === 'at_risk') s.atRisk++
  }
  s.avgProgress = s.open ? Math.round(progressSum / s.open) : 0
  s.completionRate = s.total ? Math.round((s.done / s.total) * 100) : 0
  const due = s.done + s.overdue
  s.onTimeRate = due ? Math.round((s.doneOnTime / due) * 100) : null
  return s
}

/** Natija bahosi (muddatida bajarish foizi bo'yicha) */
export function performanceGrade(rate: number | null): 'excellent' | 'good' | 'average' | 'low' | 'none' {
  if (rate === null) return 'none'
  if (rate >= 90) return 'excellent'
  if (rate >= 75) return 'good'
  if (rate >= 50) return 'average'
  return 'low'
}

/** 'YYYY-MM-DD' → 'DD.MM.YYYY' */
export function fmtDateUz(d?: string | null): string {
  if (!d) return '—'
  const s = String(d).slice(0, 10)
  const [y, m, dd] = s.split('-')
  return y && m && dd ? `${dd}.${m}.${y}` : s
}
