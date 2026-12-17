'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlarmClock, AlertTriangle, CheckCircle2, ChevronRight, Users } from 'lucide-react'
import { tx } from '@/lib/i18n'
import {
  addDaysISO,
  deadlineDate,
  deadlineEnd,
  fmtDateUz,
  isTaskOpen,
  taskHealth,
  taskProgress,
  todayTashkent,
} from '@/lib/tasks'
import { cn } from '@/lib/utils'

interface TaskItem {
  id: string
  title: string
  status?: string | null
  progress?: number | null
  deadline?: string | null
  created_at?: string | null
  completed_at?: string | null
  assigned_to?: string | null
  assignee_name?: string | null
}

/** Bosh sahifada shuncha kun ichida tugaydigan vazifalar ko'rsatiladi */
const SOON_DAYS = 3
const MAX_ITEMS = 6

type Urgency = 'overdue' | 'today' | 'tomorrow' | 'soon'

const URGENCY: Record<Urgency, { bar: string; chip: string; label: string }> = {
  overdue: {
    bar: 'bg-red-500',
    chip: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400',
    label: 'Muddati o‘tgan',
  },
  today: {
    bar: 'bg-orange-500',
    chip: 'bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-400',
    label: 'Bugun tugaydi',
  },
  tomorrow: {
    bar: 'bg-amber-400',
    chip: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
    label: 'Ertaga tugaydi',
  },
  soon: {
    bar: 'bg-blue-500',
    chip: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400',
    label: 'Yaqinda tugaydi',
  },
}

function urgencyOf(t: TaskItem, now: number): Urgency | null {
  if (!isTaskOpen(t)) return null
  const dl = deadlineDate(t.deadline)
  const end = deadlineEnd(t.deadline)
  if (!dl || !end) return null
  if (end.getTime() < now) return 'overdue'
  const today = todayTashkent(new Date(now))
  if (dl === today) return 'today'
  if (dl === addDaysISO(today, 1)) return 'tomorrow'
  if (dl <= addDaysISO(today, SOON_DAYS)) return 'soon'
  return null
}

function leftText(t: TaskItem, now: number): string {
  const end = deadlineEnd(t.deadline)
  if (!end) return ''
  const diff = end.getTime() - now
  const abs = Math.abs(diff)
  const days = Math.floor(abs / 86_400_000)
  const hours = Math.floor((abs / 3_600_000) % 24)
  const minutes = Math.floor((abs / 60_000) % 60)
  if (diff < 0) {
    return days > 0 ? tx('{v0} kun kechikdi', { v0: days }) : tx('{v0} soat kechikdi', { v0: Math.max(1, hours) })
  }
  if (days > 0) return tx('{v0} kun {v1} soat qoldi', { v0: days, v1: hours })
  if (hours > 0) return tx('{v0} soat {v1} min qoldi', { v0: hours, v1: minutes })
  return tx('{v0} min qoldi', { v0: Math.max(1, minutes) })
}

export function TaskDeadlineReminders({
  tasks,
  userId,
  isBoss,
}: {
  tasks: TaskItem[]
  userId: string
  isBoss: boolean
}) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(t)
  }, [])

  const mine = useMemo(() => {
    const order: Record<Urgency, number> = { overdue: 0, today: 1, tomorrow: 2, soon: 3 }
    return (tasks || [])
      .filter(t => String(t.assigned_to) === String(userId))
      .map(t => ({ t, u: urgencyOf(t, now) }))
      .filter((x): x is { t: TaskItem; u: Urgency } => !!x.u)
      .sort((a, b) => order[a.u] - order[b.u] || String(a.t.deadline).localeCompare(String(b.t.deadline)))
  }, [tasks, userId, now])

  // Direktor/CTO: xodimlardagi muammoli vazifalar (o'zinikidan tashqari)
  const team = useMemo(() => {
    if (!isBoss) return null
    let overdue = 0
    let today = 0
    const people = new Set<string>()
    for (const t of tasks || []) {
      if (!t.assigned_to || String(t.assigned_to) === String(userId)) continue
      const h = taskHealth(t, now)
      if (h === 'overdue') {
        overdue++
        people.add(String(t.assigned_to))
      } else if (h === 'due_today') {
        today++
      }
    }
    return { overdue, today, people: people.size }
  }, [tasks, userId, isBoss, now])

  const counts = useMemo(() => {
    const c: Record<Urgency, number> = { overdue: 0, today: 0, tomorrow: 0, soon: 0 }
    for (const x of mine) c[x.u]++
    return c
  }, [mine])

  const teamBlock =
    team && (team.overdue > 0 || team.today > 0) ? (
      <Link
        href="/dashboard/tasks"
        className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed px-3 py-2 text-sm transition-colors hover:bg-muted"
      >
        <Users className="h-4 w-4 text-muted-foreground" />
        <span className="font-medium">{tx('Xodimlar vazifalari')}:</span>
        {team.overdue > 0 && (
          <span className="rounded-md bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-500/15 dark:text-red-400">
            {tx('{v0} ta muddati o‘tgan ({v1} xodim)', { v0: team.overdue, v1: team.people })}
          </span>
        )}
        {team.today > 0 && (
          <span className="rounded-md bg-orange-100 px-2 py-0.5 text-xs font-medium text-orange-700 dark:bg-orange-500/15 dark:text-orange-400">
            {tx('{v0} ta bugun tugaydi', { v0: team.today })}
          </span>
        )}
        <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
      </Link>
    ) : null

  if (mine.length === 0) {
    return (
      <div className="space-y-2" data-testid="deadline-reminders">
        <div className="flex items-center gap-2 rounded-2xl border border-green-200 bg-green-50/70 px-4 py-3 text-sm text-green-700 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {tx('Muddati yaqin yoki o‘tgan vazifalaringiz yo‘q')}
        </div>
        {teamBlock}
      </div>
    )
  }

  const urgent = counts.overdue > 0 || counts.today > 0

  return (
    <div
      data-testid="deadline-reminders"
      className={cn(
        'rounded-2xl border p-4 shadow-sm',
        urgent
          ? 'border-orange-200 bg-gradient-to-br from-orange-50 to-white dark:border-orange-500/30 dark:from-orange-500/10 dark:to-transparent'
          : 'border-blue-200 bg-gradient-to-br from-blue-50 to-white dark:border-blue-500/30 dark:from-blue-500/10 dark:to-transparent'
      )}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-xl',
            urgent ? 'bg-orange-100 text-orange-600 dark:bg-orange-500/20' : 'bg-blue-100 text-blue-600 dark:bg-blue-500/20'
          )}
        >
          {counts.overdue > 0 ? <AlertTriangle className="h-5 w-5" /> : <AlarmClock className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold leading-tight">{tx('⏰ Muddati yaqin vazifalarim')}</h3>
          <p className="text-xs text-muted-foreground">{tx('Vazifani o‘z vaqtida yakunlang — muddat kunning 23:59 da tugaydi')}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(counts) as Urgency[])
            .filter(k => counts[k] > 0)
            .map(k => (
              <span key={k} className={cn('rounded-md px-2 py-0.5 text-xs font-medium', URGENCY[k].chip)}>
                {tx(URGENCY[k].label)}: {counts[k]}
              </span>
            ))}
        </div>
      </div>

      <div className="grid gap-2 md:grid-cols-2">
        {mine.slice(0, MAX_ITEMS).map(({ t, u }) => {
          const p = taskProgress(t)
          return (
            <Link
              key={t.id}
              href="/dashboard/tasks"
              data-testid="deadline-reminder-item"
              className="group relative flex gap-3 overflow-hidden rounded-xl border bg-card p-3 pl-4 transition-shadow hover:shadow-md"
            >
              <span className={cn('absolute inset-y-0 left-0 w-1', URGENCY[u].bar)} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate text-sm font-medium">{t.title}</p>
                  <span className={cn('shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium', URGENCY[u].chip)}>
                    {leftText(t, now)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className={cn('h-full rounded-full transition-all', URGENCY[u].bar)} style={{ width: `${p}%` }} />
                  </div>
                  <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">{p}%</span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  📅 {fmtDateUz(deadlineDate(t.deadline))} · {t.status === 'in_progress' ? tx('Jarayonda') : tx('Boshlanmagan')}
                </p>
              </div>
            </Link>
          )
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {mine.length > MAX_ITEMS && (
          <span className="text-xs text-muted-foreground">{tx('yana {v0} ta', { v0: mine.length - MAX_ITEMS })}</span>
        )}
        <Link href="/dashboard/tasks" className="ml-auto inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
          {tx('Barcha vazifalar')} <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
      {teamBlock && <div className="mt-3">{teamBlock}</div>}
    </div>
  )
}
