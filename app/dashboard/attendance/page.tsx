'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import * as XLSX from 'xlsx'
import { saveAs } from 'file-saver'
import {
  Users, UserCheck, AlarmClock, UserX, Search, Download, CalendarDays, Clock, LogOut,
  Building2, ChevronLeft, ChevronRight, Image as ImageIcon, Trash2, RefreshCw, TrendingUp,
} from 'lucide-react'
import { api } from '@/lib/api-client'
import { useAccess } from '@/lib/access-store'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { tx, uiLocale, useLang } from '@/lib/i18n'
import { WorkScheduleManager } from '@/components/attendance/work-schedule-manager'

// ---------------------------------------------------------------------
// Turlar
// ---------------------------------------------------------------------
interface Employee {
  id: string
  name: string
  email?: string
  role: string
  branch_id: string | null
  avatar_url?: string | null
  created_at?: string
  work_start?: string
  work_end?: string
  schedule_source?: 'user' | 'branch' | 'default'
  late_fine_enabled?: boolean
  late_fine_percent?: number | null
}
interface Record_ {
  id: string
  user_id: string
  user_name?: string
  branch_id: string | null
  date: string
  check_in_time: string | null
  check_out_time: string | null
  is_late: boolean
  late_minutes: number
  penalty: number
  caption?: string
  scheduled_start?: string
  scheduled_end?: string
  early_leave_minutes?: number
  fine?: { id: string; percent: number; status: 'active' | 'cancelled' } | null
}
interface Payload {
  from: string
  to: string
  today: string
  canManage: boolean
  employees: Employee[]
  records: Record_[]
  branches: { id: string; name: string; work_start_time?: string }[]
}
type DayStatus = 'present' | 'late' | 'absent' | 'off' | 'before'

// Yakshanba — dam olish kuni (davomat hisobiga kirmaydi)
const DAYS_OFF = [0]
const WEEKDAYS = ['Yak', 'Dush', 'Sesh', 'Chor', 'Pay', 'Jum', 'Shan']

// ---------------------------------------------------------------------
// Yordamchilar
// ---------------------------------------------------------------------
const addDays = (date: string, n: number) => {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const dayOfWeek = (date: string) => new Date(date + 'T00:00:00Z').getUTCDay()
const fmtDate = (date: string) => {
  const [y, m, d] = date.split('-')
  return `${d}.${m}.${y}`
}
const hm = (t?: string | null) => (t ? t.slice(0, 5) : '—')
const toMinutes = (t?: string | null) => {
  if (!t) return null
  const [h, m] = t.split(':').map(Number)
  return Number.isFinite(h) ? h * 60 + (m || 0) : null
}
const fromMinutes = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`
const dateRange = (from: string, to: string) => {
  const out: string[] = []
  for (let d = to; d >= from; d = addDays(d, -1)) out.push(d)
  return out // yangi -> eski
}
const startDate = (e: Employee) => (e.created_at ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date(e.created_at)) : '0000-00-00')

const STATUS_META: Record<DayStatus, { label: string; cls: string; dot: string }> = {
  present: { get label() { return tx("Vaqtida keldi") }, cls: 'bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/20', dot: 'bg-green-500' },
  late: { get label() { return tx("Kech qoldi") }, cls: 'bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-500/20', dot: 'bg-orange-500' },
  absent: { get label() { return tx("Kelmadi") }, cls: 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20', dot: 'bg-red-500' },
  off: { get label() { return tx("Dam olish") }, cls: 'bg-muted text-muted-foreground', dot: 'bg-muted-foreground/30' },
  before: { get label() { return tx("Ishga kirmagan") }, cls: 'bg-muted text-muted-foreground', dot: 'bg-transparent border border-dashed border-muted-foreground/40' },
}

export default function AttendancePage() {
  useLang()
  const { branchFilter, branchName, roleLabel, isSuperAdmin } = useAccess()

  const [data, setData] = useState<Payload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [rangeDays, setRangeDays] = useState('30') // standart: oxirgi 30 kun
  const [selectedDate, setSelectedDate] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | DayStatus>('all')
  const [roleFilter, setRoleFilter] = useState('all')
  const [detail, setDetail] = useState<Employee | null>(null)
  const [photo, setPhoto] = useState<{ open: boolean; src: string | null; loading: boolean; title: string }>({ open: false, src: null, loading: false, title: '' })

  // ----------------------------- yuklash -----------------------------
  // anchor — davrning oxirgi kuni ('' = bugun). Arxivdan sana tanlansa o'zgaradi.
  const [anchor, setAnchor] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (branchFilter) params.set('branch', branchFilter)
      const end = anchor || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date())
      params.set('to', end)
      params.set('from', addDays(end, -(Number(rangeDays) - 1)))
      const res = await api<Payload>(`/api/attendance?${params.toString()}`)
      setData(res)
      setError('')
      setSelectedDate(prev => (prev && prev >= res.from && prev <= res.to ? prev : res.to))
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [branchFilter, rangeDays, anchor])

  /** Kun tanlash: davrdan tashqarida bo'lsa — arxivdan yuklanadi */
  const pickDate = (v: string) => {
    if (!v) return
    if (data && v > data.today) v = data.today
    setSelectedDate(v)
    if (data && (v < data.from || v > data.to)) setAnchor(v === data.today ? '' : v)
  }

  useEffect(() => {
    load()
  }, [load])

  // ----------------------------- hisob-kitob -----------------------------
  const days = useMemo(() => (data ? dateRange(data.from, data.to) : []), [data])

  /** user_id -> date -> record */
  const index = useMemo(() => {
    const map = new Map<string, Map<string, Record_>>()
    for (const r of data?.records || []) {
      if (!map.has(r.user_id)) map.set(r.user_id, new Map())
      map.get(r.user_id)!.set(r.date, r)
    }
    return map
  }, [data])

  const statusOf = useCallback(
    (emp: Employee, date: string): DayStatus => {
      const rec = index.get(emp.id)?.get(date)
      if (rec) return rec.is_late ? 'late' : 'present'
      if (date < startDate(emp)) return 'before'
      if (DAYS_OFF.includes(dayOfWeek(date))) return 'off'
      return 'absent'
    },
    [index]
  )

  const roles = useMemo(() => Array.from(new Set((data?.employees || []).map(e => e.role))), [data])

  const employees = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (data?.employees || []).filter(e => {
      if (roleFilter !== 'all' && e.role !== roleFilter) return false
      if (!q) return true
      return [e.name, e.email, roleLabel(e.role), branchName(e.branch_id)].some(v => String(v || '').toLowerCase().includes(q))
    })
  }, [data, search, roleFilter, roleLabel, branchName])

  /** Har bir xodim bo'yicha davr statistikasi */
  const summary = useMemo(() => {
    return employees.map(emp => {
      let present = 0, late = 0, absent = 0, workDays = 0, lateMinutes = 0
      const arrivals: number[] = []
      for (const d of days) {
        const st = statusOf(emp, d)
        if (st === 'off' || st === 'before') continue
        workDays++
        if (st === 'present') present++
        if (st === 'late') {
          late++
          lateMinutes += index.get(emp.id)?.get(d)?.late_minutes || 0
        }
        if (st === 'absent') absent++
        const m = toMinutes(index.get(emp.id)?.get(d)?.check_in_time)
        if (m !== null) arrivals.push(m)
      }
      const attended = present + late
      return {
        emp,
        present,
        late,
        absent,
        workDays,
        lateMinutes,
        rate: workDays ? Math.round((attended / workDays) * 100) : 0,
        punctuality: attended ? Math.round((present / attended) * 100) : 0,
        avgArrival: arrivals.length ? fromMinutes(arrivals.reduce((a, b) => a + b, 0) / arrivals.length) : '—',
      }
    })
  }, [employees, days, statusOf, index])

  const dayRows = useMemo(() => {
    if (!selectedDate) return []
    return employees
      .map(emp => ({ emp, status: statusOf(emp, selectedDate), rec: index.get(emp.id)?.get(selectedDate) || null }))
      .filter(r => statusFilter === 'all' || r.status === statusFilter)
      .sort((a, b) => {
        const order: Record<DayStatus, number> = { late: 0, absent: 1, present: 2, off: 3, before: 4 }
        return order[a.status] - order[b.status] || (a.rec?.check_in_time || '99').localeCompare(b.rec?.check_in_time || '99')
      })
  }, [employees, selectedDate, statusOf, index, statusFilter])

  const dayStats = useMemo(() => {
    const all = employees.map(emp => statusOf(emp, selectedDate))
    const expected = all.filter(s => s !== 'off' && s !== 'before').length
    const present = all.filter(s => s === 'present').length
    const late = all.filter(s => s === 'late').length
    const absent = all.filter(s => s === 'absent').length
    return { total: employees.length, expected, present, late, absent, rate: expected ? Math.round(((present + late) / expected) * 100) : 0 }
  }, [employees, selectedDate, statusOf])

  /** Filiallar bo'yicha (faqat "Barcha filiallar" tanlanganda) */
  const byBranch = useMemo(() => {
    if (!data || branchFilter) return []
    return data.branches.map(b => {
      const emps = employees.filter(e => String(e.branch_id) === String(b.id))
      const st = emps.map(e => statusOf(e, selectedDate))
      return {
        id: b.id,
        name: b.name,
        total: emps.length,
        present: st.filter(s => s === 'present').length,
        late: st.filter(s => s === 'late').length,
        absent: st.filter(s => s === 'absent').length,
      }
    })
  }, [data, branchFilter, employees, selectedDate, statusOf])

  // ----------------------------- amallar -----------------------------
  const openPhoto = async (rec: Record_, title: string) => {
    setPhoto({ open: true, src: null, loading: true, title })
    try {
      const res = await api<{ image: string | null }>(`/api/attendance/image?id=${rec.id}`)
      setPhoto(p => ({ ...p, src: res.image, loading: false }))
    } catch (e: any) {
      toast.error(e.message)
      setPhoto(p => ({ ...p, loading: false }))
    }
  }

  const deleteRecord = async (rec: Record_) => {
    if (!confirm(tx("Bu check-in yozuvini o‘chirasizmi? Xodim shu kuni “kelmadi” bo‘lib qoladi."))) return
    try {
      await api(`/api/attendance?id=${rec.id}`, { method: 'DELETE' })
      toast.success(tx("Yozuv o‘chirildi"))
      load()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const exportExcel = () => {
    if (!data) return
    const wb = XLSX.utils.book_new()

    const summarySheet = XLSX.utils.json_to_sheet(
      summary.map(s => ({
        Xodim: s.emp.name,
        Rol: roleLabel(s.emp.role),
        Filial: branchName(s.emp.branch_id),
        'Ish kunlari': s.workDays,
        'Vaqtida': s.present,
        'Kech qoldi': s.late,
        'Kelmadi': s.absent,
        'Jami kechikish (daq.)': s.lateMinutes,
        "O'rtacha kelish": s.avgArrival,
        'Davomat %': s.rate,
      }))
    )
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Umumiy')

    const detailRows: any[] = []
    for (const d of days) {
      for (const emp of employees) {
        const st = statusOf(emp, d)
        if (st === 'before') continue
        const rec = index.get(emp.id)?.get(d)
        detailRows.push({
          Sana: fmtDate(d),
          Xodim: emp.name,
          Filial: branchName(emp.branch_id),
          Holat: STATUS_META[st].label,
          Keldi: hm(rec?.check_in_time),
          Ketdi: hm(rec?.check_out_time),
          'Kechikish (daq.)': rec?.late_minutes || 0,
          Izoh: rec?.caption || '',
        })
      }
    }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows), 'Kunlik')

    const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
    saveAs(new Blob([buf], { type: 'application/octet-stream' }), `davomat_${data.from}_${data.to}.xlsx`)
  }

  // ----------------------------- render -----------------------------
  const canNext = data && selectedDate < data.today

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold">{tx("📊 Attendance")}</h1>
          <p className="text-sm text-muted-foreground flex items-center gap-1.5">
            <Building2 className="h-4 w-4" />
            {branchFilter ? branchName(branchFilter) : isSuperAdmin ? tx("Barcha filiallar") : '—'}
            {data && <> · {fmtDate(data.from)} — {fmtDate(data.to)}</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={rangeDays} onValueChange={setRangeDays}>
            <SelectTrigger className="w-40 rounded-xl"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="7">{tx("7 kun")}</SelectItem>
              <SelectItem value="30">{tx("30 kun")}</SelectItem>
              <SelectItem value="90">{tx("90 kun")}</SelectItem>
            </SelectContent>
          </Select>
          {anchor && (
            <Button variant="outline" className="rounded-xl" onClick={() => { setAnchor(''); setSelectedDate('') }}>
              {tx("Bugunga qaytish")}
            </Button>
          )}
          <Button variant="outline" className="rounded-xl" onClick={load} disabled={loading}>
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
          </Button>
          <Button variant="outline" className="rounded-xl" onClick={exportExcel} disabled={!data}>
            <Download className="mr-2 h-4 w-4" /> Excel
          </Button>
        </div>
      </div>

      {error && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="p-4 text-sm text-destructive">{error}</CardContent>
        </Card>
      )}

      {/* KUN TANLASH */}
      <Card className="rounded-2xl">
        <CardContent className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
          <div className="flex items-center gap-2">
            <Button size="icon" variant="outline" className="rounded-xl" disabled={!selectedDate || loading} onClick={() => pickDate(addDays(selectedDate, -1))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <div className="relative">
              <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="date"
                value={selectedDate}
                max={data?.today}
                onChange={e => pickDate(e.target.value)}
                className="w-44 rounded-xl pl-9"
              />
            </div>
            <Button size="icon" variant="outline" className="rounded-xl" disabled={!canNext || loading} onClick={() => pickDate(addDays(selectedDate, 1))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
            {selectedDate && (
              <span className="text-sm text-muted-foreground">{tx(WEEKDAYS[dayOfWeek(selectedDate)])}</span>
            )}
          </div>
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder={tx("Xodim ismi bo‘yicha qidirish...")} className="rounded-xl pl-9" />
          </div>
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="md:w-48 rounded-xl"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tx("Barcha rollar")}</SelectItem>
              {roles.map(r => <SelectItem key={r} value={r}>{roleLabel(r)}</SelectItem>)}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* STATISTIKA */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {[
          { key: 'all', label: tx("Jami xodim"), value: dayStats.total, icon: Users, color: 'text-primary bg-primary/10' },
          { key: 'present', label: tx("Vaqtida keldi"), value: dayStats.present, icon: UserCheck, color: 'text-green-600 bg-green-500/10' },
          { key: 'late', label: tx("Kech qoldi"), value: dayStats.late, icon: AlarmClock, color: 'text-orange-600 bg-orange-500/10' },
          { key: 'absent', label: tx("Kelmadi"), value: dayStats.absent, icon: UserX, color: 'text-red-600 bg-red-500/10' },
        ].map(s => (
          <button
            key={s.key}
            onClick={() => setStatusFilter(s.key as any)}
            className={cn('text-left rounded-2xl border bg-card transition hover:shadow-md', statusFilter === s.key && 'ring-2 ring-primary')}
          >
            <div className="flex items-center gap-4 p-5">
              <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${s.color}`}>
                <s.icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{s.label}</p>
                <p className="text-2xl font-bold">{loading ? '—' : s.value}</p>
              </div>
            </div>
          </button>
        ))}
        <Card className="col-span-2 rounded-2xl lg:col-span-1">
          <CardContent className="space-y-2 p-5">
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><TrendingUp className="h-4 w-4" /> {tx("Davomat")}</p>
            <p className="text-2xl font-bold">{loading ? '—' : `${dayStats.rate}%`}</p>
            <Progress value={dayStats.rate} />
          </CardContent>
        </Card>
      </div>

      {/* FILIALLAR KESIMIDA */}
      {byBranch.length > 1 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {byBranch.map(b => (
            <Card key={b.id} className="rounded-2xl">
              <CardContent className="p-4">
                <p className="flex items-center gap-2 font-medium"><Building2 className="h-4 w-4 text-primary" /> {b.name}</p>
                <div className="mt-3 flex gap-3 text-sm">
                  <span className="text-green-600">✔ {b.present}</span>
                  <span className="text-orange-600">⏰ {b.late}</span>
                  <span className="text-red-600">✖ {b.absent}</span>
                  <span className="ml-auto text-muted-foreground">{b.total} {tx("xodim")}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Tabs defaultValue="day">
        <TabsList className="rounded-xl">
          <TabsTrigger value="day">{tx("Kunlik holat")}</TabsTrigger>
          <TabsTrigger value="summary">{tx("Xodimlar bo‘yicha (")}{days.length} {tx("kun)")}</TabsTrigger>
          {isSuperAdmin && <TabsTrigger value="schedule">{tx('Ish jadvali va jarimalar')}</TabsTrigger>}
        </TabsList>

        {isSuperAdmin && (
          <TabsContent value="schedule" className="mt-4">
            <WorkScheduleManager onSaved={load} />
          </TabsContent>
        )}

        {/* ------------------- KUNLIK ------------------- */}
        <TabsContent value="day" className="mt-4">
          <Card className="rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <p className="font-semibold">{selectedDate ? fmtDate(selectedDate) : ''}</p>
              {statusFilter !== 'all' && (
                <Button size="sm" variant="ghost" onClick={() => setStatusFilter('all')}>{tx("Filtrni tozalash")}</Button>
              )}
            </div>
            {loading ? (
              <div className="space-y-2 p-4">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div>
            ) : dayRows.length === 0 ? (
              <p className="py-12 text-center text-muted-foreground">{tx("Hech qanday ma'lumot yo‘q")}</p>
            ) : (
              <div className="divide-y">
                {dayRows.map(({ emp, status, rec }) => (
                  <div key={emp.id} className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center">
                    <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setDetail(emp)}>
                      <div className={cn('h-2.5 w-2.5 flex-shrink-0 rounded-full', STATUS_META[status].dot)} />
                      <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">
                        {emp.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-medium hover:underline">{emp.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {roleLabel(emp.role)}{!branchFilter && ` · ${branchName(emp.branch_id)}`}
                        </p>
                        {(rec?.scheduled_start || emp.work_start) && (
                          <p className="truncate text-[11px] text-muted-foreground">
                            🕘 {tx('Ish vaqti:')} {rec?.scheduled_start || emp.work_start}–{rec?.scheduled_end || emp.work_end}
                            {emp.late_fine_enabled && <span className="ml-1 text-red-600">· {tx('jarima {v0}%', { v0: emp.late_fine_percent ?? 10 })}</span>}
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="flex flex-wrap items-center gap-2 md:gap-4">
                      <Badge variant="outline" className={STATUS_META[status].cls}>
                        {STATUS_META[status].label}
                        {status === 'late' && rec?.late_minutes ? ' ' + tx("· {v0} daq.", { v0: rec.late_minutes }) : ''}
                      </Badge>
                      <span className="inline-flex w-20 items-center gap-1 text-sm"><Clock className="h-3.5 w-3.5 text-muted-foreground" /> {hm(rec?.check_in_time)}</span>
                      <span className="inline-flex w-20 items-center gap-1 text-sm text-muted-foreground"><LogOut className="h-3.5 w-3.5" /> {hm(rec?.check_out_time)}</span>
                      {!!rec?.early_leave_minutes && (
                        <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400">
                          {tx('Erta ketdi · {v0} daq.', { v0: rec.early_leave_minutes })}
                        </Badge>
                      )}
                      {rec?.fine && (
                        <Badge
                          variant="outline"
                          className={rec.fine.status === 'active' ? 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400' : 'text-muted-foreground line-through'}
                        >
                          {tx('Jarima {v0}%', { v0: rec.fine.percent })}
                        </Badge>
                      )}
                      {rec?.caption && <span className="max-w-48 truncate text-xs text-muted-foreground" title={rec.caption}>💬 {rec.caption}</span>}
                      {rec && (
                        <Button size="icon" variant="ghost" title={tx("Rasm")} onClick={() => openPhoto(rec, `${emp.name} — ${fmtDate(rec.date)} ${hm(rec.check_in_time)}`)}>
                          <ImageIcon className="h-4 w-4" />
                        </Button>
                      )}
                      {rec && data?.canManage && (
                        <Button size="icon" variant="ghost" title={tx("O‘chirish")} onClick={() => deleteRecord(rec)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </TabsContent>

        {/* ------------------- XODIMLAR BO'YICHA ------------------- */}
        <TabsContent value="summary" className="mt-4">
          <Card className="rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left">
                  <tr>
                    <th className="px-4 py-3 font-medium">{tx("Xodim")}</th>
                    <th className="px-3 py-3 text-center font-medium">{tx("Ish kuni")}</th>
                    <th className="px-3 py-3 text-center font-medium text-green-600">{tx("Vaqtida")}</th>
                    <th className="px-3 py-3 text-center font-medium text-orange-600">{tx("Kech")}</th>
                    <th className="px-3 py-3 text-center font-medium text-red-600">{tx("Kelmadi")}</th>
                    <th className="px-3 py-3 text-center font-medium">{tx("O‘rt. kelish")}</th>
                    <th className="px-3 py-3 font-medium">{tx("Oxirgi 14 kun")}</th>
                    <th className="px-4 py-3 font-medium w-40">{tx("Davomat")}</th>
                  </tr>
                </thead>
                <tbody>
                  {loading &&
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i} className="border-t"><td colSpan={8} className="px-4 py-3"><Skeleton className="h-8" /></td></tr>
                    ))}
                  {!loading && summary.length === 0 && (
                    <tr><td colSpan={8} className="py-12 text-center text-muted-foreground">{tx("Xodim topilmadi")}</td></tr>
                  )}
                  {!loading &&
                    [...summary]
                      .sort((a, b) => a.rate - b.rate || b.late - a.late)
                      .map(s => (
                        <tr key={s.emp.id} className="cursor-pointer border-t hover:bg-muted/30" onClick={() => setDetail(s.emp)}>
                          <td className="px-4 py-3">
                            <p className="font-medium">{s.emp.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {roleLabel(s.emp.role)}{!branchFilter && ` · ${branchName(s.emp.branch_id)}`}
                            </p>
                          </td>
                          <td className="px-3 py-3 text-center">{s.workDays}</td>
                          <td className="px-3 py-3 text-center font-medium text-green-600">{s.present}</td>
                          <td className="px-3 py-3 text-center font-medium text-orange-600">
                            {s.late}{s.lateMinutes ? <span className="block text-[10px] text-muted-foreground">{s.lateMinutes} {tx("daq.")}</span> : null}
                          </td>
                          <td className="px-3 py-3 text-center font-medium text-red-600">{s.absent}</td>
                          <td className="px-3 py-3 text-center">{s.avgArrival}</td>
                          <td className="px-3 py-3">
                            <div className="flex gap-0.5">
                              {days.slice(0, 14).reverse().map(d => {
                                const st = statusOf(s.emp, d)
                                return <span key={d} title={`${fmtDate(d)} — ${STATUS_META[st].label}`} className={cn('h-4 w-2.5 rounded-sm', STATUS_META[st].dot)} />
                              })}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <Progress value={s.rate} className="h-2" />
                              <span className={cn('w-10 text-right font-semibold', s.rate >= 90 ? 'text-green-600' : s.rate >= 70 ? 'text-orange-600' : 'text-red-600')}>
                                {s.rate}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ------------------- XODIM TAFSILOTI ------------------- */}
      <Dialog open={!!detail} onOpenChange={o => !o && setDetail(null)}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          {detail && (() => {
            const s = summary.find(x => x.emp.id === detail.id)
            const calendarDays = [...days].reverse() // eski -> yangi
            const pad = calendarDays.length ? (dayOfWeek(calendarDays[0]) + 6) % 7 : 0 // dushanbadan boshlash
            return (
              <>
                <DialogHeader>
                  <DialogTitle>{detail.name}</DialogTitle>
                  <DialogDescription>
                    {roleLabel(detail.role)} · {branchName(detail.branch_id)}
                    {detail.created_at && <> {tx("· ishga qo‘shilgan:")} {fmtDate(startDate(detail))}</>}
                  </DialogDescription>
                </DialogHeader>

                {s && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    {[
                      [tx("Ish kuni"), s.workDays, ''],
                      [tx("Vaqtida"), s.present, 'text-green-600'],
                      [tx("Kech qoldi"), s.late, 'text-orange-600'],
                      [tx("Kelmadi"), s.absent, 'text-red-600'],
                      [tx("Davomat"), `${s.rate}%`, 'text-primary'],
                    ].map(([l, v, c]) => (
                      <div key={String(l)} className="rounded-xl bg-muted/50 p-3 text-center">
                        <p className={cn('text-xl font-bold', c as string)}>{v}</p>
                        <p className="text-xs text-muted-foreground">{l}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Kalendar */}
                <div>
                  <div className="mb-2 grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
                    {[tx("Du"), tx("Se"), tx("Ch"), tx("Pa"), tx("Ju"), tx("Sh"), tx("Ya")].map(d => <span key={d}>{d}</span>)}
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {Array.from({ length: pad }).map((_, i) => <span key={`p${i}`} />)}
                    {calendarDays.map(d => {
                      const st = statusOf(detail, d)
                      const rec = index.get(detail.id)?.get(d)
                      return (
                        <div
                          key={d}
                          title={`${fmtDate(d)} — ${STATUS_META[st].label}`}
                          className={cn('rounded-lg border p-1.5 text-center', STATUS_META[st].cls)}
                        >
                          <p className="text-xs font-semibold">{d.slice(8)}</p>
                          <p className="text-[10px]">{rec ? hm(rec.check_in_time) : st === 'absent' ? '✖' : ''}</p>
                        </div>
                      )
                    })}
                  </div>
                </div>

                {/* Ro'yxat */}
                <div className="divide-y rounded-xl border">
                  {days
                    .map(d => ({ d, st: statusOf(detail, d), rec: index.get(detail.id)?.get(d) }))
                    .filter(x => x.st !== 'before')
                    .map(({ d, st, rec }) => (
                      <div key={d} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                        <span className="w-28">{fmtDate(d)} <span className="text-xs text-muted-foreground">{tx(WEEKDAYS[dayOfWeek(d)])}</span></span>
                        <Badge variant="outline" className={STATUS_META[st].cls}>
                          {STATUS_META[st].label}{st === 'late' && rec?.late_minutes ? ' ' + tx("· {v0} daq.", { v0: rec.late_minutes }) : ''}
                        </Badge>
                        <span className="w-16">{hm(rec?.check_in_time)}</span>
                        <span className="w-16 text-muted-foreground">{hm(rec?.check_out_time)}</span>
                        {rec?.caption && <span className="flex-1 truncate text-xs text-muted-foreground">💬 {rec.caption}</span>}
                        {rec && (
                          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => openPhoto(rec, `${detail.name} — ${fmtDate(d)}`)}>
                            <ImageIcon className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    ))}
                </div>
              </>
            )
          })()}
        </DialogContent>
      </Dialog>

      {/* RASM */}
      <Dialog open={photo.open} onOpenChange={o => !o && setPhoto({ open: false, src: null, loading: false, title: '' })}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base">{photo.title}</DialogTitle>
          </DialogHeader>
          <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl bg-black">
            {photo.loading ? (
              <Skeleton className="h-full w-full" />
            ) : photo.src ? (
              <img src={photo.src} alt="check-in" className="h-full w-full object-contain" />
            ) : (
              <span className="text-sm text-white/70">{tx("Rasm yo‘q")}</span>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
