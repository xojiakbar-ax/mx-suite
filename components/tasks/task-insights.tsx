'use client'

import { useMemo, useState } from 'react'
import {
  AlarmClock, AlertTriangle, CheckCircle2, CircleDashed, Clock3, Hourglass, ListChecks, Search,
  TrendingDown, TrendingUp, XCircle,
} from 'lucide-react'
import { tx } from '@/lib/i18n'
import {
  performanceGrade,
  summarizeTasks,
  taskHealth,
  taskProgress,
  timeElapsedRatio,
  type TaskHealth,
  type TaskInsightInput,
  type TaskSummary,
} from '@/lib/tasks'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'

// ================= Vazifa holati (sog'ligi) =================

export const HEALTH_META: Record<TaskHealth, { label: string; cls: string; bar: string; icon: React.ElementType }> = {
  done: { label: 'Muddatida bajarildi', cls: 'bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-400', bar: 'bg-green-500', icon: CheckCircle2 },
  done_late: { label: 'Kech bajarildi', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400', bar: 'bg-amber-500', icon: CheckCircle2 },
  overdue: { label: 'Muddati o‘tdi', cls: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400', bar: 'bg-red-500', icon: XCircle },
  due_today: { label: 'Bugun tugaydi', cls: 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-400', bar: 'bg-orange-500', icon: AlarmClock },
  due_soon: { label: 'Ertaga tugaydi', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400', bar: 'bg-amber-400', icon: AlarmClock },
  at_risk: { label: 'Orqada qolyapti', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400', bar: 'bg-rose-500', icon: TrendingDown },
  on_track: { label: 'Reja bo‘yicha', cls: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400', bar: 'bg-blue-500', icon: TrendingUp },
  no_deadline: { label: 'Muddatsiz', cls: 'bg-muted text-muted-foreground', bar: 'bg-slate-400', icon: CircleDashed },
  cancelled: { label: 'Bekor qilingan', cls: 'bg-muted text-muted-foreground', bar: 'bg-slate-300', icon: XCircle },
}

export function HealthBadge({ task, now }: { task: TaskInsightInput; now: number }) {
  const h = taskHealth(task, now)
  const meta = HEALTH_META[h]
  const Icon = meta.icon
  return (
    <span data-testid="task-health" data-health={h} className={cn('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium', meta.cls)}>
      <Icon className="h-3 w-3" />
      {tx(meta.label)}
    </span>
  )
}

/**
 * Ish progressi + vaqt belgisi: chiziq — qancha ish bajarilgan, vertikal belgi — ajratilgan vaqtning
 * qancha qismi o'tgan. Belgi chiziqdan o'ngda bo'lsa — ish vaqtdan orqada.
 */
export function TaskProgressBlock({ task, now }: { task: TaskInsightInput; now: number }) {
  const h = taskHealth(task, now)
  const p = taskProgress(task)
  const ratio = task.status === 'completed' || task.status === 'cancelled' ? null : timeElapsedRatio(task, now)
  const timePct = ratio === null ? null : Math.round(ratio * 100)
  return (
    <div className="space-y-1.5" data-testid="task-progress">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{tx('Bajarilishi')}</span>
        <span className="font-semibold tabular-nums">{p}%</span>
      </div>
      <div className="relative h-2.5 rounded-full bg-muted">
        <div className={cn('h-full rounded-full transition-all duration-500', HEALTH_META[h].bar)} style={{ width: `${p}%` }} />
        {timePct !== null && (
          <span
            className="absolute -top-1 w-0.5 rounded bg-foreground/70"
            style={{ left: `calc(${timePct}% - 1px)`, height: '18px' }}
            title={tx('Vaqt: {v0}% o‘tdi', { v0: timePct })}
          />
        )}
      </div>
      {timePct !== null && (
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Hourglass className="h-3 w-3" /> {tx('Vaqt: {v0}% o‘tdi', { v0: timePct })}
          </span>
          {timePct - p > 10 ? (
            <span className={cn(timePct - p > 25 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400')}>
              {tx('Ish vaqtdan {v0}% orqada', { v0: timePct - p })}
            </span>
          ) : p > timePct ? (
            <span className="text-green-600 dark:text-green-400">{tx('Ish vaqtdan oldinda')}</span>
          ) : (
            <span className="text-green-600 dark:text-green-400">{tx('Ish vaqtga mos')}</span>
          )}
        </div>
      )}
    </div>
  )
}

// ================= Halqa va ranglarga bo'lingan chiziq =================

const GRADE: Record<ReturnType<typeof performanceGrade>, { label: string; color: string; cls: string }> = {
  excellent: { label: 'A’lo', color: '#16a34a', cls: 'bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-400' },
  good: { label: 'Yaxshi', color: '#2563eb', cls: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400' },
  average: { label: 'O‘rtacha', color: '#d97706', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400' },
  low: { label: 'Past', color: '#dc2626', cls: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400' },
  none: { label: 'Hali baholanmagan', color: '#94a3b8', cls: 'bg-muted text-muted-foreground' },
}

export function ProgressRing({ value, size = 76, stroke = 8, color }: { value: number | null; size?: number; stroke?: number; color: string }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = value === null ? 0 : Math.max(0, Math.min(100, value))
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-muted" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (c * v) / 100}
          style={{ transition: 'stroke-dashoffset .6s ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-base font-bold tabular-nums leading-none">{value === null ? '—' : `${v}%`}</span>
      </div>
    </div>
  )
}

const SEGMENTS: { key: keyof TaskSummary; label: string; cls: string }[] = [
  { key: 'doneOnTime', label: 'Muddatida bajarildi', cls: 'bg-green-500' },
  { key: 'doneLate', label: 'Kech bajarildi', cls: 'bg-amber-500' },
  { key: 'inProgress', label: 'Jarayonda', cls: 'bg-blue-500' },
  { key: 'pending', label: 'Boshlanmagan', cls: 'bg-slate-400' },
  { key: 'overdue', label: 'Muddati o‘tgan', cls: 'bg-red-500' },
]

/** pending/inProgress ichida muddati o'tganlar ham bor — chiziqda ular faqat "muddati o'tgan" sifatida chiqadi */
function segmentValues(s: TaskSummary, overdueInProgress: number) {
  return {
    doneOnTime: s.doneOnTime,
    doneLate: s.doneLate,
    inProgress: Math.max(0, s.inProgress - overdueInProgress),
    pending: Math.max(0, s.pending - (s.overdue - overdueInProgress)),
    overdue: s.overdue,
  } as Record<string, number>
}

export function StackedBar({ summary, overdueInProgress = 0, showLegend = false }: { summary: TaskSummary; overdueInProgress?: number; showLegend?: boolean }) {
  const vals = segmentValues(summary, overdueInProgress)
  const total = summary.total || 1
  return (
    <div className="space-y-2">
      <div className="flex h-2.5 overflow-hidden rounded-full bg-muted" data-testid="stacked-bar">
        {SEGMENTS.map(seg =>
          vals[seg.key] > 0 ? (
            <div
              key={seg.key}
              className={cn('h-full transition-all duration-500', seg.cls)}
              style={{ width: `${(vals[seg.key] / total) * 100}%` }}
              title={`${tx(seg.label)}: ${vals[seg.key]}`}
            />
          ) : null
        )}
      </div>
      {showLegend && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          {SEGMENTS.map(seg => (
            <span key={seg.key} className="inline-flex items-center gap-1">
              <span className={cn('h-2 w-2 rounded-full', seg.cls)} />
              {tx(seg.label)}: <b className="text-foreground">{vals[seg.key]}</b>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function countOverdueInProgress(tasks: TaskInsightInput[], now: number) {
  return tasks.filter(t => t.status === 'in_progress' && taskHealth(t, now) === 'overdue').length
}

// ================= Xulosa kartasi (xodim — "Mening natijalarim", boss — umumiy) =================

export function SummaryPanel({
  title,
  subtitle,
  tasks,
  now,
}: {
  title: string
  subtitle?: string
  tasks: (TaskInsightInput & { fine?: { status?: string } | null })[]
  now: number
}) {
  const s = useMemo(() => summarizeTasks(tasks, now), [tasks, now])
  const grade = performanceGrade(s.onTimeRate)
  const oip = useMemo(() => countOverdueInProgress(tasks, now), [tasks, now])
  const tiles: { label: string; value: number | string; cls?: string; icon: React.ElementType }[] = [
    { label: 'Jami', value: s.total, icon: ListChecks },
    { label: 'Bajarildi', value: s.done, cls: 'text-green-600', icon: CheckCircle2 },
    { label: 'Jarayonda', value: s.inProgress, cls: 'text-blue-600', icon: Clock3 },
    { label: 'Muddati yaqin', value: s.dueSoon, cls: 'text-orange-600', icon: AlarmClock },
    { label: 'Muddati o‘tgan', value: s.overdue, cls: 'text-red-600', icon: AlertTriangle },
    { label: 'Jarima olgan', value: s.fined, cls: 'text-red-600', icon: XCircle },
  ]
  return (
    <Card className="rounded-2xl" data-testid="summary-panel">
      <CardContent className="space-y-4 p-4 md:p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          <div className="flex items-center gap-4">
            <ProgressRing value={s.onTimeRate} color={GRADE[grade].color} />
            <div>
              <p className="font-semibold">{title}</p>
              {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span className={cn('rounded-md px-2 py-0.5 text-xs font-semibold', GRADE[grade].cls)}>{tx(GRADE[grade].label)}</span>
                <span className="text-xs text-muted-foreground">{tx('Muddatida bajarish')}</span>
              </div>
            </div>
          </div>
          <div className="grid flex-1 grid-cols-3 gap-2 sm:grid-cols-6">
            {tiles.map(tile => (
              <div key={tile.label} className="rounded-xl bg-muted/50 px-3 py-2">
                <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <tile.icon className="h-3 w-3" /> {tx(tile.label)}
                </p>
                <p className={cn('text-xl font-bold tabular-nums', tile.cls)}>{tile.value}</p>
              </div>
            ))}
          </div>
        </div>
        <StackedBar summary={s} overdueInProgress={oip} showLegend />
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>{tx('Bajarilgan: {v0}%', { v0: s.completionRate })}</span>
          <span>{tx('Ochiq vazifalar o‘rtacha progressi: {v0}%', { v0: s.avgProgress })}</span>
          {s.atRisk > 0 && <span className="text-rose-600">{tx('Orqada qolayotgan: {v0}', { v0: s.atRisk })}</span>}
        </div>
      </CardContent>
    </Card>
  )
}

// ================= Direktor / CTO: xodimlar natijalari =================

export interface EmployeeLite {
  id: string
  name: string
  role?: string | null
}

type SortKey = 'score' | 'overdue' | 'name' | 'tasks'

export function EmployeeResults({
  employees,
  tasks,
  now,
  me,
  roleLabel,
  onOpen,
  toolbar,
}: {
  toolbar?: React.ReactNode
  employees: EmployeeLite[]
  tasks: (TaskInsightInput & { assigned_to: string | null; assignee_name?: string | null; assignee_role?: string | null; fine?: { status?: string } | null })[]
  now: number
  me: string
  roleLabel: (role: string) => string
  onOpen: (userId: string) => void
}) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<SortKey>('score')

  const rows = useMemo(() => {
    const byUser = new Map<string, { emp: EmployeeLite; tasks: typeof tasks }>()
    for (const e of employees) byUser.set(String(e.id), { emp: e, tasks: [] })
    for (const t of tasks) {
      const id = String(t.assigned_to || '')
      if (!id) continue
      if (!byUser.has(id)) byUser.set(id, { emp: { id, name: t.assignee_name || tx('Noma’lum'), role: t.assignee_role }, tasks: [] })
      byUser.get(id)!.tasks.push(t)
    }
    const needle = q.trim().toLowerCase()
    const list = Array.from(byUser.values())
      .filter(r => !needle || r.emp.name.toLowerCase().includes(needle) || roleLabel(String(r.emp.role || '')).toLowerCase().includes(needle))
      .map(r => ({ ...r, s: summarizeTasks(r.tasks, now), oip: countOverdueInProgress(r.tasks, now) }))
    const scoreOf = (x: (typeof list)[number]) => (x.s.onTimeRate === null ? -1 : x.s.onTimeRate)
    list.sort((a, b) => {
      if (sort === 'name') return a.emp.name.localeCompare(b.emp.name)
      if (sort === 'overdue') return b.s.overdue - a.s.overdue || a.emp.name.localeCompare(b.emp.name)
      if (sort === 'tasks') return b.s.total - a.s.total || a.emp.name.localeCompare(b.emp.name)
      return scoreOf(b) - scoreOf(a) || b.s.total - a.s.total || a.emp.name.localeCompare(b.emp.name)
    })
    return list
  }, [employees, tasks, now, q, sort, roleLabel])

  return (
    <div className="space-y-4" data-testid="employee-results">
      <Card className="rounded-2xl">
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="rounded-xl pl-9" placeholder={tx('Xodim yoki rol bo‘yicha qidirish...')} value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <Select value={sort} onValueChange={v => setSort(v as SortKey)}>
            <SelectTrigger className="w-[230px] rounded-xl"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="score">{tx('Natija bo‘yicha (yuqoridan)')}</SelectItem>
              <SelectItem value="overdue">{tx('Muddati o‘tganlar ko‘p')}</SelectItem>
              <SelectItem value="tasks">{tx('Vazifalar soni bo‘yicha')}</SelectItem>
              <SelectItem value="name">{tx('Ism bo‘yicha')}</SelectItem>
            </SelectContent>
          </Select>
          {toolbar}
        </CardContent>
      </Card>

      {rows.length === 0 ? (
        <Card className="rounded-2xl">
          <CardContent className="p-10 text-center text-sm text-muted-foreground">{tx('Xodim topilmadi')}</CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ emp, s, oip }) => {
            const grade = performanceGrade(s.onTimeRate)
            return (
              <Card key={emp.id} data-testid="employee-result" className="rounded-2xl transition-shadow hover:shadow-lg">
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-center gap-3">
                    <ProgressRing value={s.onTimeRate} size={64} stroke={7} color={GRADE[grade].color} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">
                        {emp.name} {String(emp.id) === String(me) && <span className="text-xs font-normal text-primary">{tx('(siz)')}</span>}
                      </p>
                      {emp.role && <p className="truncate text-xs text-muted-foreground">{roleLabel(String(emp.role))}</p>}
                      <span className={cn('mt-1 inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold', GRADE[grade].cls)}>
                        {tx(GRADE[grade].label)}
                      </span>
                    </div>
                  </div>

                  {s.total === 0 ? (
                    <p className="rounded-xl bg-muted/50 px-3 py-3 text-center text-xs text-muted-foreground">{tx('Bu davrda vazifa yo‘q')}</p>
                  ) : (
                    <>
                      <StackedBar summary={s} overdueInProgress={oip} />
                      <div className="grid grid-cols-4 gap-1.5 text-center">
                        <Metric label={tx('Jami')} value={s.total} />
                        <Metric label={tx('Bajarildi')} value={s.done} cls="text-green-600" />
                        <Metric label={tx('Jarayonda')} value={s.inProgress} cls="text-blue-600" />
                        <Metric label={tx('O‘tgan')} value={s.overdue} cls={s.overdue ? 'text-red-600' : ''} />
                      </div>
                      <div className="space-y-1 text-xs text-muted-foreground">
                        <div className="flex justify-between">
                          <span>{tx('Muddatida bajarilgan')}</span>
                          <b className="text-foreground">{s.doneOnTime}/{s.done + s.overdue}</b>
                        </div>
                        <div className="flex justify-between">
                          <span>{tx('Ochiq vazifalar progressi')}</span>
                          <b className="text-foreground">{s.open ? `${s.avgProgress}%` : '—'}</b>
                        </div>
                        {(s.dueSoon > 0 || s.atRisk > 0 || s.fined > 0) && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {s.dueSoon > 0 && <span className="rounded bg-orange-100 px-1.5 py-0.5 text-[11px] text-orange-700 dark:bg-orange-500/15 dark:text-orange-400">⏰ {tx('Muddati yaqin: {v0}', { v0: s.dueSoon })}</span>}
                            {s.atRisk > 0 && <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] text-rose-700 dark:bg-rose-500/15 dark:text-rose-400">{tx('Orqada qolayotgan: {v0}', { v0: s.atRisk })}</span>}
                            {s.fined > 0 && <span className="rounded bg-red-100 px-1.5 py-0.5 text-[11px] text-red-700 dark:bg-red-500/15 dark:text-red-400">💸 {tx('Jarima: {v0}', { v0: s.fined })}</span>}
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  <Button size="sm" variant="outline" className="w-full rounded-lg" onClick={() => onOpen(String(emp.id))} disabled={s.total === 0}>
                    {tx('Vazifalarini ko‘rish')}
                  </Button>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Metric({ label, value, cls }: { label: string; value: number; cls?: string }) {
  return (
    <div className="rounded-lg bg-muted/50 px-1 py-1.5">
      <p className={cn('text-base font-bold tabular-nums leading-tight', cls)}>{value}</p>
      <p className="truncate text-[10px] text-muted-foreground">{label}</p>
    </div>
  )
}
