'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  Plus, Search, ChevronDown, ChevronRight, Pencil, Trash2, Play, CheckCircle2,
  AlertTriangle, Info, ClipboardList, Lock, RefreshCw,
} from 'lucide-react'
import { useStore } from '@/lib/store'
import { useAccess } from '@/lib/access-store'
import { api } from '@/lib/api-client'
import { tx, useLang } from '@/lib/i18n'
import { DATE_RE, todayTashkent, deadlineEnd } from '@/lib/tasks'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { TaskFineSettings, type TaskFineUser } from '@/components/tasks/task-fine-settings'
import { EmployeeResults, HealthBadge, SummaryPanel, TaskProgressBlock } from '@/components/tasks/task-insights'
import { cn } from '@/lib/utils'

interface TaskRow {
  id: string
  title: string
  description?: string | null
  assigned_to: string | null
  assigned_by: string | null
  status: 'pending' | 'in_progress' | 'completed' | 'cancelled'
  progress?: number | null
  note?: string | null
  deadline?: string | null
  is_locked?: boolean | null
  created_at?: string | null
  completed_at?: string | null
  assignee_name?: string | null
  assignee_role?: string | null
  creator_name?: string | null
  self_created?: boolean
  overdue?: boolean
  fine?: { id: string; percent: number; status: 'active' | 'cancelled'; cancel_reason?: string | null } | null
}

interface TasksResponse {
  isBoss: boolean
  me: string
  ready: boolean
  setupHint: string | null
  reminderHint?: string | null
  retentionMonths: number
  fineSettings: { enabled: boolean; percent: number } | null
  users: TaskFineUser[]
  tasks: TaskRow[]
}

type StatusFilter = 'all' | 'pending' | 'in_progress' | 'completed' | 'overdue' | 'fined'
type PeriodFilter = '7' | '30' | '90'

const STATUS_LABEL: Record<string, string> = {
  pending: 'Kutilmoqda',
  in_progress: 'Jarayonda',
  completed: 'Bajarildi',
  cancelled: 'Bekor qilingan',
}

const STATUS_CLS: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-500/15 dark:text-yellow-400',
  in_progress: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400',
  completed: 'bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-400',
  cancelled: 'bg-muted text-muted-foreground',
}

const emptyForm = { title: '', description: '', deadline: '', assignedTo: '', isKPI: false }

function daysAgoISO(days: number) {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return d.getTime()
}

export default function TasksPage() {
  useLang()
  const user = useStore(s => s.user)
  const { branchFilter, roleLabel } = useAccess()

  const [data, setData] = useState<TasksResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [period, setPeriod] = useState<PeriodFilter>('90')
  const [employee, setEmployee] = useState<string>('all')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<TaskRow | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [now, setNow] = useState(Date.now())
  const [tab, setTab] = useState<'results' | 'tasks' | 'fines'>('results')

  const load = useCallback(async (refresh = false) => {
    try {
      const params = new URLSearchParams()
      if (branchFilter) params.set('branch', branchFilter)
      if (refresh) params.set('refresh', '1')
      const res = await api<TasksResponse>(`/api/tasks?${params}`)
      setData(res)
      setError('')
      useStore.setState({ tasks: res.tasks as any })
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [branchFilter])

  useEffect(() => {
    load()
    const t = setInterval(() => load(), 60_000)
    return () => clearInterval(t)
  }, [load])

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])

  const isBoss = !!data?.isBoss
  const me = data?.me || user?.id || ''

  // ================= FILTR =================
  const filtered = useMemo(() => {
    const list = data?.tasks || []
    const q = search.trim().toLowerCase()
    const since = daysAgoISO(Number(period))
    return list.filter(t => {
      if (t.created_at && new Date(t.created_at).getTime() < since) return false
      if (isBoss && employee !== 'all' && t.assigned_to !== employee) return false
      if (status === 'overdue' && !t.overdue) return false
      if (status === 'fined' && !(t.fine && t.fine.status === 'active')) return false
      if (['pending', 'in_progress', 'completed'].includes(status) && t.status !== status) return false
      if (q) {
        const hay = [t.title, t.description, t.assignee_name, t.creator_name, t.note].map(v => String(v || '').toLowerCase())
        if (!hay.some(h => h.includes(q))) return false
      }
      return true
    })
  }, [data, search, status, period, employee, isBoss])

  // faqat davr bo'yicha (natijalar shu ro'yxatdan hisoblanadi — holat/qidiruv filtri ta'sir qilmaydi)
  const periodTasks = useMemo(() => {
    const since = daysAgoISO(Number(period))
    return (data?.tasks || []).filter(t => !t.created_at || new Date(t.created_at).getTime() >= since)
  }, [data, period])
  const myPeriodTasks = useMemo(() => periodTasks.filter(t => t.assigned_to === me), [periodTasks, me])

  const openEmployee = (id: string) => {
    setEmployee(id)
    setStatus('all')
    setSearch('')
    setCollapsed(new Set())
    setTab('tasks')
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const stats = useMemo(() => {
    const s = { total: filtered.length, completed: 0, in_progress: 0, overdue: 0, fined: 0 }
    for (const t of filtered) {
      if (t.status === 'completed') s.completed++
      if (t.status === 'in_progress') s.in_progress++
      if (t.overdue) s.overdue++
      if (t.fine?.status === 'active') s.fined++
    }
    return s
  }, [filtered])

  // KPI vazifa: o'z vazifalarining 90% bajarilmaguncha yopiq (avvalgi mantiq)
  const myProgress = useMemo(() => {
    const mine = (data?.tasks || []).filter(t => t.assigned_to === me)
    if (!mine.length) return 0
    return Math.round((mine.filter(t => t.status === 'completed').length / mine.length) * 100)
  }, [data, me])

  // xodimlar bo'yicha guruhlash
  const groups = useMemo(() => {
    const map = new Map<string, { id: string; name: string; role: string | null; tasks: TaskRow[] }>()
    for (const t of filtered) {
      const id = t.assigned_to || 'none'
      if (!map.has(id)) map.set(id, { id, name: t.assignee_name || tx('Noma’lum'), role: t.assignee_role || null, tasks: [] })
      map.get(id)!.tasks.push(t)
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name))
  }, [filtered])

  // ================= AMALLAR =================
  const openCreate = () => {
    setEditing(null)
    setForm({ ...emptyForm, assignedTo: isBoss ? me : '' })
    setDialogOpen(true)
  }

  const openEdit = (t: TaskRow) => {
    setEditing(t)
    setForm({
      title: t.title || '',
      description: t.description || '',
      deadline: t.deadline && DATE_RE.test(String(t.deadline).slice(0, 10)) ? String(t.deadline).slice(0, 10) : '',
      assignedTo: t.assigned_to || '',
      isKPI: !!t.is_locked,
    })
    setDialogOpen(true)
  }

  const submit = async () => {
    if (!form.title.trim()) return toast.error(tx('Vazifa nomini kiriting'))
    if (!DATE_RE.test(form.deadline)) return toast.error(tx('Muddatni (sana) kiriting'))
    setSaving(true)
    try {
      if (editing) {
        const body: Record<string, unknown> = { id: editing.id, title: form.title, description: form.description }
        if (isBoss) Object.assign(body, { deadline: form.deadline, assigned_to: form.assignedTo || editing.assigned_to, is_locked: form.isKPI })
        await api('/api/tasks', { method: 'PATCH', body })
        toast.success(tx('Vazifa yangilandi'))
      } else {
        await api('/api/tasks', {
          method: 'POST',
          body: {
            title: form.title,
            description: form.description,
            deadline: form.deadline,
            assigned_to: isBoss ? form.assignedTo || me : undefined,
            is_locked: isBoss ? form.isKPI : false,
          },
        })
        toast.success(tx('Vazifa qo‘shildi'))
      }
      setDialogOpen(false)
      setForm(emptyForm)
      setEditing(null)
      await load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  const patch = async (t: TaskRow, body: Record<string, unknown>, ok?: string) => {
    setBusy(t.id)
    try {
      await api('/api/tasks', { method: 'PATCH', body: { id: t.id, ...body } })
      if (ok) toast.success(ok)
      await load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(null)
    }
  }

  const remove = async (t: TaskRow) => {
    if (!window.confirm(tx('"{v0}" vazifasini o‘chirasizmi?', { v0: t.title }))) return
    setBusy(t.id)
    try {
      await api(`/api/tasks?id=${encodeURIComponent(t.id)}`, { method: 'DELETE' })
      toast.success(tx('Vazifa o‘chirildi'))
      await load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(null)
    }
  }

  const timeLeft = (deadline?: string | null) => {
    const end = deadlineEnd(deadline)
    if (!end) return null
    const diff = end.getTime() - now
    if (diff <= 0) return null
    const days = Math.floor(diff / 86_400_000)
    const hours = Math.floor((diff / 3_600_000) % 24)
    const minutes = Math.floor((diff / 60_000) % 60)
    if (days > 0) return tx('{v0} kun {v1} soat', { v0: days, v1: hours })
    if (hours > 0) return tx('{v0} soat {v1} min', { v0: hours, v1: minutes })
    return `${minutes} min`
  }

  const fmtDate = (d?: string | null) => {
    if (!d) return '—'
    const s = String(d).slice(0, 10)
    const [y, m, d2] = s.split('-')
    return y && m && d2 ? `${d2}.${m}.${y}` : s
  }

  // ================= UI =================
  if (!user) return null

  const taskCard = (t: TaskRow) => {
    const isAssignee = t.assigned_to === me
    const locked = !!t.is_locked && !isBoss && myProgress < 90
    const progress = Math.max(0, Math.min(100, Number(t.progress) || 0))
    const left = timeLeft(t.deadline)
    const canWork = (isAssignee || isBoss) && t.status !== 'cancelled'
    return (
      <Card
        key={t.id}
        className={cn(
          'relative overflow-hidden rounded-2xl border transition-shadow hover:shadow-lg',
          t.overdue && t.status !== 'completed' && 'border-red-300 bg-red-50/60 dark:border-red-500/40 dark:bg-red-500/5'
        )}
      >
        {locked && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-background/85 p-4 text-center text-sm font-medium">
            <Lock className="mr-2 h-4 w-4" /> {tx('🔒 KPI Task (90% ga yetmaguncha yopiq)')}
          </div>
        )}
        <CardContent className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-semibold leading-snug break-words">
              {t.is_locked && <span className="mr-1 rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700 dark:bg-purple-500/15 dark:text-purple-300">KPI</span>}
              {t.title}
            </h3>
            <Badge className={cn('shrink-0 border-0', STATUS_CLS[t.status] || STATUS_CLS.pending)}>{tx(STATUS_LABEL[t.status] || t.status)}</Badge>
          </div>

          <HealthBadge task={t} now={now} />

          {t.description && <p className="line-clamp-3 text-sm text-muted-foreground whitespace-pre-wrap">{t.description}</p>}

          {!t.self_created && t.creator_name && (
            <p className="text-xs text-muted-foreground">👤 {tx('Bergan')}: {t.creator_name}</p>
          )}

          {/* muddat */}
          <div
            className={cn(
              'flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs',
              t.overdue ? 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400' : 'bg-muted text-muted-foreground'
            )}
          >
            <span>📅 {tx('Muddat')}: <b>{fmtDate(t.deadline)}</b></span>
            {t.status === 'completed' ? (
              <span className={t.overdue ? 'font-semibold' : 'text-green-600'}>
                {t.overdue ? tx('⚠️ Kech bajarildi') : tx('✅ Muddatida bajarildi')}
              </span>
            ) : t.overdue ? (
              <span className="font-semibold">{tx('⚠️ Muddati o‘tdi')}</span>
            ) : left ? (
              <span className={progress < 50 ? 'text-yellow-700 dark:text-yellow-400' : 'text-green-600'}>⏳ {left}</span>
            ) : null}
          </div>

          {t.fine && (
            <div
              className={cn(
                'rounded-lg border px-3 py-1.5 text-xs',
                t.fine.status === 'active'
                  ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-400'
                  : 'text-muted-foreground line-through'
              )}
              title={t.fine.cancel_reason || ''}
            >
              💸 {tx('Jarima: oylikning {v0}%', { v0: t.fine.percent })}
              {t.fine.status === 'cancelled' && ` · ${tx('Bekor qilingan')}`}
            </div>
          )}

          {/* progress: ish + o'tgan vaqt belgisi */}
          <TaskProgressBlock task={t} now={now} />

          {/* ijrochi amallari */}
          {canWork && !locked && (
            <div className="space-y-2">
              {t.status === 'pending' && isAssignee && (
                <Button size="sm" className="w-full rounded-lg" disabled={busy === t.id} onClick={() => patch(t, { status: 'in_progress', progress: Math.max(progress, 0) })}>
                  <Play className="mr-1 h-3.5 w-3.5" /> {tx('Boshlash')}
                </Button>
              )}
              {t.status === 'in_progress' && isAssignee && (
                <>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    defaultValue={progress}
                    key={`${t.id}-${progress}`}
                    className="w-full accent-primary"
                    onMouseUp={e => patch(t, { progress: Number(e.currentTarget.value) })}
                    onTouchEnd={e => patch(t, { progress: Number((e.currentTarget as HTMLInputElement).value) })}
                    onKeyUp={e => patch(t, { progress: Number(e.currentTarget.value) })}
                  />
                  <Button size="sm" className="w-full rounded-lg bg-green-600 hover:bg-green-700" disabled={busy === t.id} onClick={() => patch(t, { status: 'completed' }, tx('Vazifa bajarildi'))}>
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> {tx('Bajarildi')}
                  </Button>
                </>
              )}
              {isAssignee && (
                <NoteBox
                  value={t.note || ''}
                  onSave={note => patch(t, { note })}
                />
              )}
            </div>
          )}

          {isBoss && (
            <div className="flex gap-2 pt-1">
              <Button size="sm" variant="outline" className="flex-1 rounded-lg" onClick={() => openEdit(t)}>
                <Pencil className="mr-1 h-3.5 w-3.5" /> {tx('Tahrirlash')}
              </Button>
              <Button size="sm" variant="outline" className="rounded-lg text-red-600 hover:text-red-700" disabled={busy === t.id} onClick={() => remove(t)}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
          {!isBoss && t.assigned_by === me && (
            <Button size="sm" variant="ghost" className="h-8 w-full rounded-lg text-muted-foreground" onClick={() => openEdit(t)}>
              <Pencil className="mr-1 h-3.5 w-3.5" /> {tx('Tahrirlash')}
            </Button>
          )}
        </CardContent>
      </Card>
    )
  }

  const listView = (
    <div className="space-y-4">
      {/* filtrlar */}
      <Card className="rounded-2xl">
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="rounded-xl pl-9"
              placeholder={isBoss ? tx('Vazifa yoki xodim bo‘yicha qidirish...') : tx('Vazifa bo‘yicha qidirish...')}
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          {isBoss && (
            <Select value={employee} onValueChange={setEmployee}>
              <SelectTrigger className="w-[200px] rounded-xl"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tx('Barcha xodimlar')}</SelectItem>
                {(data?.users || []).map(u => (
                  <SelectItem key={u.id} value={u.id}>{u.id === me ? tx('🧑 O‘zimga') : u.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={status} onValueChange={v => setStatus(v as StatusFilter)}>
            <SelectTrigger className="w-[180px] rounded-xl"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tx('Barcha holatlar')}</SelectItem>
              <SelectItem value="pending">{tx('Kutilmoqda')}</SelectItem>
              <SelectItem value="in_progress">{tx('Jarayonda')}</SelectItem>
              <SelectItem value="completed">{tx('Bajarildi')}</SelectItem>
              <SelectItem value="overdue">{tx('Muddati o‘tgan')}</SelectItem>
              <SelectItem value="fined">{tx('Jarima olgan')}</SelectItem>
            </SelectContent>
          </Select>
          <Select value={period} onValueChange={v => setPeriod(v as PeriodFilter)}>
            <SelectTrigger className="w-[150px] rounded-xl"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="7">{tx('7 kun')}</SelectItem>
              <SelectItem value="30">{tx('30 kun')}</SelectItem>
              <SelectItem value="90">{tx('3 oy')}</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="icon" className="rounded-xl" onClick={() => load(true)} title={tx('Yangilash')}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </CardContent>
      </Card>

      {isBoss ? (
        <SummaryPanel
          title={employee !== 'all'
            ? tx('{v0} — natijalar', { v0: (data?.users || []).find(u => u.id === employee)?.name || tx('Xodim') })
            : tx('Tanlangan vazifalar natijasi')}
          subtitle={tx('Filtr bo‘yicha: {v0} ta vazifa', { v0: stats.total })}
          tasks={filtered}
          now={now}
        />
      ) : (
        <SummaryPanel
          title={tx('Mening natijalarim')}
          subtitle={tx('Tanlangan davr: {v0}', { v0: period === '7' ? tx('7 kun') : period === '30' ? tx('30 kun') : tx('3 oy') })}
          tasks={myPeriodTasks}
          now={now}
        />
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map(i => <Skeleton key={i} className="h-48 rounded-2xl" />)}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="rounded-2xl">
          <CardContent className="flex flex-col items-center gap-2 p-10 text-center text-muted-foreground">
            <ClipboardList className="h-8 w-8" />
            <p>{tx('Vazifa topilmadi')}</p>
          </CardContent>
        </Card>
      ) : isBoss ? (
        <div className="space-y-4">
          {groups.map(g => {
            const open = !collapsed.has(g.id)
            const done = g.tasks.filter(t => t.status === 'completed').length
            const overdue = g.tasks.filter(t => t.overdue).length
            const fined = g.tasks.filter(t => t.fine?.status === 'active').length
            const countable = g.tasks.filter(t => t.status !== 'cancelled').length
            const donePct = countable ? Math.round((done / countable) * 100) : 0
            return (
              <Card key={g.id} className="rounded-2xl">
                <button
                  type="button"
                  className="flex w-full flex-wrap items-center gap-3 p-4 text-left"
                  onClick={() => {
                    const next = new Set(collapsed)
                    open ? next.add(g.id) : next.delete(g.id)
                    setCollapsed(next)
                  }}
                >
                  {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">
                    {(g.name || '?').charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {g.name} {g.id === me && <span className="text-xs font-normal text-primary">{tx('(siz)')}</span>}
                    </p>
                    {g.role && <p className="text-xs text-muted-foreground">{roleLabel(g.role)}</p>}
                    <div className="mt-1.5 flex max-w-xs items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-green-500 transition-all" style={{ width: `${donePct}%` }} />
                      </div>
                      <span className="text-[11px] tabular-nums text-muted-foreground">{donePct}%</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    <Badge variant="outline">{tx('Vazifalar: {v0}', { v0: g.tasks.length })}</Badge>
                    <Badge variant="outline" className="text-green-600">{tx('Bajarildi: {v0}', { v0: done })}</Badge>
                    {overdue > 0 && <Badge variant="outline" className="border-red-300 text-red-600">{tx('Muddati o‘tgan: {v0}', { v0: overdue })}</Badge>}
                    {fined > 0 && <Badge variant="outline" className="border-red-300 bg-red-50 text-red-700 dark:bg-red-500/10">💸 {tx('Jarima: {v0}', { v0: fined })}</Badge>}
                  </div>
                </button>
                {open && (
                  <CardContent className="grid gap-4 border-t p-4 md:grid-cols-2 xl:grid-cols-3">
                    {g.tasks.map(taskCard)}
                  </CardContent>
                )}
              </Card>
            )
          })}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{filtered.map(taskCard)}</div>
      )}
    </div>
  )

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold md:text-3xl">{tx('Vazifalar')}</h1>
          <p className="text-sm text-muted-foreground">
            {isBoss ? tx('Barcha xodimlarning vazifalari — xodimlar bo‘yicha') : tx('O‘z vazifalaringizni kiriting va muddatida bajaring')}
            {' · '}
            {tx('Vazifalar {v0} oy saqlanadi', { v0: data?.retentionMonths || 3 })}
          </p>
        </div>
        <Button className="gap-2 rounded-xl" onClick={openCreate}>
          <Plus className="h-4 w-4" /> {tx('Vazifa qo‘shish')}
        </Button>
      </div>

      {error && (
        <Card className="rounded-2xl border-red-300">
          <CardContent className="flex items-center gap-2 p-4 text-sm text-red-600">
            <AlertTriangle className="h-4 w-4" /> {error}
          </CardContent>
        </Card>
      )}

      {data && !data.ready && data.setupHint && (
        <Card className="rounded-2xl border-amber-300 bg-amber-50 dark:bg-amber-500/10">
          <CardContent className="flex items-center gap-2 p-4 text-sm text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" /> {tx(data.setupHint)}
          </CardContent>
        </Card>
      )}

      {isBoss && data?.reminderHint && (
        <Card className="rounded-2xl border-amber-300 bg-amber-50 dark:bg-amber-500/10">
          <CardContent className="flex items-center gap-2 p-4 text-sm text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" /> {tx(data.reminderHint)}
          </CardContent>
        </Card>
      )}

      {!isBoss && data?.fineSettings?.enabled && (
        <Card className="rounded-2xl border-red-200 bg-red-50/60 dark:border-red-500/30 dark:bg-red-500/5">
          <CardContent className="flex items-center gap-2 p-4 text-sm text-red-700 dark:text-red-400">
            <Info className="h-4 w-4 shrink-0" />
            {tx('Muddatida bajarilmagan har bir vazifa uchun oylikning {v0}% miqdorida jarima yoziladi.', { v0: data.fineSettings.percent })}
          </CardContent>
        </Card>
      )}

      {isBoss ? (
        <Tabs value={tab} onValueChange={v => setTab(v as typeof tab)} className="space-y-4">
          <TabsList className="h-auto flex-wrap rounded-xl">
            <TabsTrigger value="results">{tx('Xodimlar natijalari')}</TabsTrigger>
            <TabsTrigger value="tasks">{tx('Xodimlar bo‘yicha vazifalar')}</TabsTrigger>
            <TabsTrigger value="fines">{tx('Jarima sozlamalari')}</TabsTrigger>
          </TabsList>
          <TabsContent value="results" className="space-y-4">
            <SummaryPanel
              title={tx('Umumiy natija')}
              subtitle={tx('Barcha xodimlar · {v0}', { v0: period === '7' ? tx('7 kun') : period === '30' ? tx('30 kun') : tx('3 oy') })}
              tasks={periodTasks}
              now={now}
            />
            <EmployeeResults
              employees={(data?.users || []).map(u => ({ id: u.id, name: u.name, role: u.role }))}
              tasks={periodTasks}
              now={now}
              me={me}
              roleLabel={roleLabel}
              onOpen={openEmployee}
              toolbar={
                <Select value={period} onValueChange={v => setPeriod(v as PeriodFilter)}>
                  <SelectTrigger className="w-[150px] rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7">{tx('7 kun')}</SelectItem>
                    <SelectItem value="30">{tx('30 kun')}</SelectItem>
                    <SelectItem value="90">{tx('3 oy')}</SelectItem>
                  </SelectContent>
                </Select>
              }
            />
          </TabsContent>
          <TabsContent value="tasks">{listView}</TabsContent>
          <TabsContent value="fines">
            <TaskFineSettings users={data?.users || []} onSaved={() => load()} />
          </TabsContent>
        </Tabs>
      ) : (
        listView
      )}

      {/* YARATISH / TAHRIRLASH */}
      <Dialog open={dialogOpen} onOpenChange={o => { setDialogOpen(o); if (!o) setEditing(null) }}>
        <DialogContent className="rounded-2xl sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? tx('Vazifani tahrirlash') : tx('Yangi vazifa')}</DialogTitle>
            <DialogDescription>
              {isBoss ? tx('Vazifa va uning muddatini belgilang') : tx('Bugun / shu hafta qiladigan ishingizni va muddatini kiriting')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Input placeholder={tx('Vazifa nomi')} value={form.title} maxLength={200} onChange={e => setForm({ ...form, title: e.target.value })} />
            <Textarea placeholder={tx('Izoh')} value={form.description} maxLength={2000} onChange={e => setForm({ ...form, description: e.target.value })} />
            <div className="space-y-1">
              <label className="text-sm font-medium">{tx('Muddat')}</label>
              <Input
                type="date"
                value={form.deadline}
                min={editing ? undefined : todayTashkent()}
                disabled={!!editing && !isBoss}
                onChange={e => setForm({ ...form, deadline: e.target.value })}
              />
              {!!editing && !isBoss && (
                <p className="text-xs text-muted-foreground">{tx('Muddatni faqat Direktor yoki CTO o‘zgartira oladi')}</p>
              )}
            </div>
            {isBoss && (
              <>
                <Select value={form.assignedTo} onValueChange={v => setForm({ ...form, assignedTo: v })}>
                  <SelectTrigger className="rounded-xl"><SelectValue placeholder={tx('Kimga beriladi')} /></SelectTrigger>
                  <SelectContent>
                    {me && <SelectItem value={me}>{tx('🧑 O‘zimga')}</SelectItem>}
                    {(data?.users || []).filter(u => u.id !== me).map(u => (
                      <SelectItem key={u.id} value={u.id}>👤 {u.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.isKPI} onChange={e => setForm({ ...form, isKPI: e.target.checked })} />
                  KPI
                </label>
              </>
            )}
            <Button className="w-full rounded-xl" disabled={saving} onClick={submit}>
              {tx('Saqlash')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Izoh — yozib bo'lgach (fokusdan chiqqanda) saqlanadi */
function NoteBox({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value)
  const last = useRef(value)
  useEffect(() => {
    setV(value)
    last.current = value
  }, [value])
  return (
    <Textarea
      className="min-h-[60px] text-sm"
      placeholder={tx('Izoh yozing...')}
      value={v}
      maxLength={2000}
      onChange={e => setV(e.target.value)}
      onBlur={() => {
        if (v !== last.current) {
          last.current = v
          onSave(v)
        }
      }}
    />
  )
}
