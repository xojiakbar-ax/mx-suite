'use client'

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  Wallet, Plus, ChevronLeft, ChevronRight, Pencil, Trash2, CheckCircle2, Undo2,
  Copy, Search, Users, TrendingUp, HandCoins, Banknote, UserPlus, Loader2,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { api } from '@/lib/api-client'
import { useAccess } from '@/lib/access-store'
import { MoneyInput } from '@/components/finance/money-input'
import { currentMonth, shiftMonth, monthLabel, formatMoney, salaryGross } from '@/lib/finance'
import { cn } from '@/lib/utils'
import { tx, uiLocale, useLang } from '@/lib/i18n'
import { LateFinesList, type LateFine } from '@/components/finance/late-fines'

interface SalaryRow {
  id: string
  user_id: string
  user_name: string
  role?: string | null
  branch_id?: string | null
  month: string
  base_salary: number
  kpi_bonus: number
  bonus: number
  penalty: number
  note?: string | null
  status: 'pending' | 'paid'
  paid_at?: string | null
  created_by_name?: string | null
  updated_at?: string
  advance: number
  gross: number
  net: number
  late_fines?: LateFine[]
  late_fine_count?: number
  late_fine_total?: number
  task_fine_count?: number
  task_fine_total?: number
}

interface UserRow {
  id: string
  name: string
  email?: string | null
  role?: string | null
  branch_id?: string | null
}

interface AdminData {
  isAdmin: true
  month: string
  rows: SalaryRow[]
  users: UserRow[]
  advancesByUser: Record<string, number>
  finesByUser?: Record<string, { count: number; percent: number; task_count?: number }>
  totals: { gross: number; advance: number; late_fines?: number; net: number; paid: number }
}

interface StaffData {
  isAdmin: false
  month: string
  rows: SalaryRow[]
  currentAdvance: number
  currentFines?: LateFine[]
  lateFineSettings?: { enabled: boolean; percent: number } | null
  taskFineSettings?: { enabled: boolean; percent: number } | null
}

const emptyForm = { user_id: '', base_salary: 0, kpi_bonus: 0, bonus: 0, penalty: 0, note: '' }

export default function SalaryPage() {
  useLang()
  const { isSuperAdmin, profile, branchFilter, roleLabel, activeBranchId } = useAccess()
  const [month, setMonth] = useState(currentMonth())
  const [data, setData] = useState<AdminData | StaffData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<SalaryRow | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const qs = new URLSearchParams({ month })
      if (branchFilter) qs.set('branch', branchFilter)
      const res = await api<AdminData | StaffData>(`/api/salaries?${qs}`)
      setData(res)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [month, branchFilter])

  useEffect(() => {
    load()
  }, [load, activeBranchId])

  // ------------------------------------------------------------------
  // Director / CTO amallari
  // ------------------------------------------------------------------
  const openCreate = (userId = '') => {
    setEditing(null)
    // o'tgan oy okladini taklif qilamiz
    setForm({ ...emptyForm, user_id: userId })
    setFormOpen(true)
  }

  const openEdit = (row: SalaryRow) => {
    setEditing(row)
    setForm({
      user_id: row.user_id,
      base_salary: Number(row.base_salary) || 0,
      kpi_bonus: Number(row.kpi_bonus) || 0,
      bonus: Number(row.bonus) || 0,
      penalty: Number(row.penalty) || 0,
      note: row.note || '',
    })
    setFormOpen(true)
  }

  const save = async () => {
    if (!form.user_id) return toast.error(tx("Xodimni tanlang"))
    if (!form.base_salary) return toast.error(tx("Oklad (asosiy maosh) kiriting"))
    setSaving(true)
    try {
      if (editing) {
        await api('/api/salaries', {
          method: 'PATCH',
          body: { id: editing.id, base_salary: form.base_salary, kpi_bonus: form.kpi_bonus, bonus: form.bonus, penalty: form.penalty, note: form.note },
        })
        toast.success(tx("Maosh yangilandi, xodimga xabar yuborildi"))
      } else {
        await api('/api/salaries', { method: 'POST', body: { ...form, month } })
        toast.success(tx("Maosh belgilandi, xodimga xabar yuborildi"))
      }
      setFormOpen(false)
      load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  const setPaid = async (row: SalaryRow, paid: boolean) => {
    if (paid && !confirm(tx("{v0} ga {v1} to'langanini tasdiqlaysizmi?", { v0: row.user_name, v1: formatMoney(row.net) }))) return
    setBusyId(row.id)
    try {
      await api('/api/salaries', { method: 'PATCH', body: { id: row.id, status: paid ? 'paid' : 'pending' } })
      toast.success(paid ? tx("To'landi deb belgilandi") : tx("To'lanmagan holatiga qaytarildi"))
      load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusyId(null)
    }
  }

  const remove = async (row: SalaryRow) => {
    if (!confirm(tx("{v0} ning {v1} maoshini o'chirasizmi?", { v0: row.user_name, v1: monthLabel(row.month) }))) return
    setBusyId(row.id)
    try {
      await api(`/api/salaries?id=${row.id}`, { method: 'DELETE' })
      toast.success(tx("O'chirildi"))
      load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusyId(null)
    }
  }

  const copyPrevious = async () => {
    if (!confirm(tx("{v0} okladlarini {v1} ga ko'chirasizmi? (Bonus/jarima 0 bo'ladi)", { v0: monthLabel(shiftMonth(month, -1)), v1: monthLabel(month) }))) return
    try {
      const res = await api<{ copied: number }>('/api/salaries', {
        method: 'POST',
        body: { copy_from_previous: true, month, branch: branchFilter },
      })
      toast.success(res.copied ? tx("{v0} ta xodim maoshi ko'chirildi", { v0: res.copied }) : tx("Ko'chiriladigan yangi yozuv yo'q"))
      load()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  // ------------------------------------------------------------------
  const header = (
    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Wallet className="w-6 h-6 text-primary" />
          {tx("Maosh")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {isSuperAdmin
            ? tx("Xodimlarning oylik maoshini belgilang. Har bir xodim faqat o'z maoshini ko'radi.")
            : tx("Sizning oylik maoshingiz (faqat sizga ko'rinadi)")}
        </p>
      </div>
      {isSuperAdmin && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border bg-card">
            <Button variant="ghost" size="icon" className="rounded-xl" onClick={() => setMonth(m => shiftMonth(m, -1))}>
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Input
              type="month"
              value={month}
              onChange={e => e.target.value && setMonth(e.target.value)}
              className="h-9 w-[150px] border-0 shadow-none text-center focus-visible:ring-0"
            />
            <Button variant="ghost" size="icon" className="rounded-xl" onClick={() => setMonth(m => shiftMonth(m, 1))}>
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
          <Button variant="outline" className="rounded-xl gap-2" onClick={copyPrevious}>
            <Copy className="w-4 h-4" /> {tx("O'tgan oydan")}
          </Button>
          <Button className="rounded-xl gap-2" onClick={() => openCreate()}>
            <Plus className="w-4 h-4" /> {tx("Maosh belgilash")}
          </Button>
        </div>
      )}
    </div>
  )

  if (loading && !data) {
    return (
      <div className="space-y-6">
        {header}
        <div className="flex min-h-[30vh] items-center justify-center text-muted-foreground gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> {tx("Yuklanmoqda...")}
        </div>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="space-y-6">
        {header}
        <Card className="rounded-2xl border-destructive/40">
          <CardContent className="p-6 space-y-3">
            <p className="font-medium text-destructive">{tx("Xatolik:")} {error}</p>
            <Button variant="outline" className="rounded-xl" onClick={load}>{tx("Qayta urinish")}</Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {header}
      {data?.isAdmin ? (
        <AdminView
          data={data}
          month={month}
          myId={profile?.id}
          search={search}
          setSearch={setSearch}
          roleLabel={roleLabel}
          busyId={busyId}
          onCreate={openCreate}
          onEdit={openEdit}
          onPaid={setPaid}
          onDelete={remove}
          onReload={load}
        />
      ) : data ? (
        <StaffView data={data as StaffData} roleLabel={roleLabel} />
      ) : null}

      {/* FORM */}
      {data?.isAdmin && (
        <SalaryFormDialog
          open={formOpen}
          onOpenChange={setFormOpen}
          editing={editing}
          form={form}
          setForm={setForm}
          month={month}
          data={data}
          saving={saving}
          onSave={save}
          roleLabel={roleLabel}
        />
      )}
    </div>
  )
}

// =====================================================================
// DIRECTOR / CTO KO'RINISHI
// =====================================================================
function AdminView({
  data, month, myId, search, setSearch, roleLabel, busyId, onCreate, onEdit, onPaid, onDelete, onReload,
}: {
  data: AdminData
  month: string
  myId?: string
  search: string
  setSearch: (v: string) => void
  roleLabel: (k?: string | null) => string
  busyId: string | null
  onCreate: (userId?: string) => void
  onEdit: (r: SalaryRow) => void
  onPaid: (r: SalaryRow, paid: boolean) => void
  onDelete: (r: SalaryRow) => void
  onReload: () => void
}) {
  const [finesOf, setFinesOf] = useState<SalaryRow | null>(null)
  const q = search.trim().toLowerCase()
  const rows = data.rows.filter(r => !q || r.user_name?.toLowerCase().includes(q) || roleLabel(r.role).toLowerCase().includes(q))
  const withSalary = new Set(data.rows.map(r => r.user_id))
  const missing = data.users.filter(u => !withSalary.has(u.id)).filter(u => !q || u.name?.toLowerCase().includes(q))
  const mine = data.rows.find(r => r.user_id === myId)
  const paidCount = data.rows.filter(r => r.status === 'paid').length

  const stats = [
    { label: tx("Maosh belgilangan"), value: `${data.rows.length} / ${data.users.length}`, icon: Users, cls: 'text-blue-600 bg-blue-500/10' },
    { label: tx("Hisoblangan jami"), value: formatMoney(data.totals.gross), icon: TrendingUp, cls: 'text-violet-600 bg-violet-500/10' },
    { label: tx("Berilgan avanslar"), value: formatMoney(data.totals.advance), icon: HandCoins, cls: 'text-amber-600 bg-amber-500/10' },
    { label: tx("To'lanadigan jami"), value: formatMoney(data.totals.net), icon: Banknote, cls: 'text-emerald-600 bg-emerald-500/10', sub: tx("To'langan: {v0} ({v1} ta)", { v0: formatMoney(data.totals.paid), v1: paidCount }) },
  ]

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(s => (
          <Card key={s.label} className="rounded-2xl">
            <CardContent className="p-5 flex items-center gap-4">
              <div className={cn('w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0', s.cls)}>
                <s.icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className="text-lg font-bold truncate tabular-nums">{s.value}</p>
                {s.sub && <p className="text-[11px] text-muted-foreground truncate">{s.sub}</p>}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* MENING MAOSHIM */}
      <Card className="rounded-2xl border-primary/30 bg-primary/5">
        <CardContent className="p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs text-muted-foreground">{tx("Mening maoshim —")} {monthLabel(month)}</p>
            {mine ? (
              <p className="text-2xl font-bold tabular-nums">{formatMoney(mine.net)}</p>
            ) : (
              <p className="text-sm text-muted-foreground mt-1">{tx("Bu oy uchun o'zingizning maoshingiz hali belgilanmagan")}</p>
            )}
            {mine && (
              <p className="text-xs text-muted-foreground">
                {tx("Hisoblangan")} {formatMoney(mine.gross)}{mine.advance ? ' ' + tx("· avans −{v0}", { v0: formatMoney(mine.advance) }) : ''}{mine.late_fine_total ? ' ' + tx("· jarimalar −{v0}", { v0: formatMoney(mine.late_fine_total) }) : ''}
              </p>
            )}
          </div>
          {mine ? (
            <div className="flex items-center gap-2">
              <StatusBadge status={mine.status} />
              <Button variant="outline" size="sm" className="rounded-xl" onClick={() => onEdit(mine)}>
                <Pencil className="w-4 h-4 mr-1" /> {tx("Tahrirlash")}
              </Button>
            </div>
          ) : myId ? (
            <Button size="sm" className="rounded-xl" onClick={() => onCreate(myId)}>
              <Plus className="w-4 h-4 mr-1" /> {tx("O'zimga belgilash")}
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {/* JADVAL */}
      <Card className="rounded-2xl">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between space-y-0">
          <CardTitle className="text-base">{monthLabel(month)} {tx("— xodimlar maoshi")}</CardTitle>
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder={tx("Xodim qidirish...")} className="pl-9 rounded-xl" />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {rows.length === 0 ? (
            <div className="px-6 pb-8 pt-2 text-center text-sm text-muted-foreground">
              {tx("Bu oy uchun hali maosh belgilanmagan. \"Maosh belgilash\" yoki \"O'tgan oydan\" tugmasini bosing.")}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">{tx("Xodim")}</th>
                    <th className="px-3 py-3 text-right font-medium">{tx("Oklad")}</th>
                    <th className="px-3 py-3 text-right font-medium">KPI</th>
                    <th className="px-3 py-3 text-right font-medium">{tx("Bonus")}</th>
                    <th className="px-3 py-3 text-right font-medium">{tx("Jarima")}</th>
                    <th className="px-3 py-3 text-right font-medium">{tx("Jarimalar")}</th>
                    <th className="px-3 py-3 text-right font-medium">{tx("Avans")}</th>
                    <th className="px-3 py-3 text-right font-medium">{tx("Qo'lga")}</th>
                    <th className="px-3 py-3 text-center font-medium">{tx("Holat")}</th>
                    <th className="px-4 py-3 text-right font-medium w-[120px]">{tx("Amallar")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.id} className={cn('border-t hover:bg-muted/30', r.user_id === myId && 'bg-primary/5')}>
                      <td className="px-4 py-3">
                        <p className="font-medium">{r.user_name}{r.user_id === myId && <span className="text-xs text-primary"> {tx("(siz)")}</span>}</p>
                        <p className="text-xs text-muted-foreground">{roleLabel(r.role)}</p>
                        {r.note && <p className="text-xs text-muted-foreground italic max-w-[220px] truncate" title={r.note}>{r.note}</p>}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">{formatMoney(r.base_salary)}</td>
                      <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap text-emerald-600">{r.kpi_bonus ? `+${formatMoney(r.kpi_bonus)}` : '—'}</td>
                      <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap text-emerald-600">{r.bonus ? `+${formatMoney(r.bonus)}` : '—'}</td>
                      <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap text-red-500">{r.penalty ? `−${formatMoney(r.penalty)}` : '—'}</td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        {(r.late_fines?.length || 0) > 0 ? (
                          <button className="text-right tabular-nums text-red-600 hover:underline" onClick={() => setFinesOf(r)} title={tx("Jarimalar tarixi")}>
                            {r.late_fine_total ? `−${formatMoney(r.late_fine_total)}` : '0'}
                            <span className="block text-[11px] text-muted-foreground">⏰ {tx("{v0} ta", { v0: r.late_fine_count || 0 })}</span>
                          </button>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap text-amber-600">{r.advance ? `−${formatMoney(r.advance)}` : '—'}</td>
                      <td className={cn('px-3 py-3 text-right tabular-nums whitespace-nowrap font-bold', r.net < 0 && 'text-red-600')}>{formatMoney(r.net)}</td>
                      <td className="px-3 py-3 text-center"><StatusBadge status={r.status} /></td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          {r.status === 'pending' ? (
                            <>
                              <Button size="icon" variant="ghost" className="h-8 w-8 rounded-lg" title={tx("Tahrirlash")} onClick={() => onEdit(r)}>
                                <Pencil className="w-4 h-4" />
                              </Button>
                              <Button size="icon" variant="outline" className="h-8 w-8 rounded-lg text-emerald-600" title={tx("To'landi deb belgilash")} disabled={busyId === r.id} onClick={() => onPaid(r, true)}>
                                <CheckCircle2 className="w-4 h-4" />
                              </Button>
                              <Button size="icon" variant="ghost" className="h-8 w-8 rounded-lg text-red-500" title={tx("O'chirish")} disabled={busyId === r.id} onClick={() => onDelete(r)}>
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </>
                          ) : (
                            <Button size="icon" variant="ghost" className="h-8 w-8 rounded-lg text-muted-foreground" title={tx("To'lanmagan holatiga qaytarish")} disabled={busyId === r.id} onClick={() => onPaid(r, false)}>
                              <Undo2 className="w-4 h-4" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* MAOSHI BELGILANMAGANLAR */}
      {missing.length > 0 && (
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-amber-500" />
              {tx("Maoshi belgilanmagan xodimlar (")}{missing.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {missing.map(u => (
              <div key={u.id} className="flex items-center justify-between gap-2 rounded-xl border p-3">
                <div className="min-w-0">
                  <p className="font-medium truncate">{u.name || u.email}</p>
                  <p className="text-xs text-muted-foreground">
                    {roleLabel(u.role)}
                    {data.advancesByUser[u.id] ? ' ' + tx("· avans: {v0}", { v0: formatMoney(data.advancesByUser[u.id]) }) : ''}
                  </p>
                  {data.finesByUser?.[u.id] && (
                    <p className="text-xs text-red-600">⏰ {tx("{v0} ta jarima — jami {v1}%", { v0: data.finesByUser[u.id].count, v1: data.finesByUser[u.id].percent })}{data.finesByUser[u.id].task_count ? ' ' + tx("(vazifa: {v0})", { v0: data.finesByUser[u.id].task_count }) : ''}</p>
                  )}
                </div>
                <Button size="sm" variant="outline" className="rounded-lg flex-shrink-0" onClick={() => onCreate(u.id)}>
                  <Plus className="w-4 h-4 mr-1" /> {tx("Belgilash")}
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Dialog open={!!finesOf} onOpenChange={o => !o && setFinesOf(null)}>
        <DialogContent className="rounded-2xl sm:max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>⏰ {tx("Jarimalar (kech qolish va vazifa)")} — {finesOf?.user_name}</DialogTitle>
            <DialogDescription>
              {monthLabel(month)} · {tx("Oklad")}: {formatMoney(finesOf?.base_salary)}
            </DialogDescription>
          </DialogHeader>
          {finesOf && (
            <LateFinesList
              fines={finesOf.late_fines || []}
              canManage={finesOf.status !== 'paid'}
              onChanged={async () => {
                setFinesOf(null)
                onReload()
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

// =====================================================================
// ODDIY XODIM KO'RINISHI — faqat o'z maoshi
// =====================================================================
function StaffView({ data, roleLabel }: { data: StaffData; roleLabel: (k?: string | null) => string }) {
  const current = data.rows.find(r => r.month === data.month)
  const history = data.rows.filter(r => r.month !== data.month)
  const [openMonth, setOpenMonth] = useState<string | null>(null)
  const currentFines = current?.late_fines || data.currentFines || []

  return (
    <>
      <Card className="rounded-3xl overflow-hidden">
        <div className="bg-gradient-to-br from-primary/15 via-primary/5 to-transparent p-6 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm text-muted-foreground">{monthLabel(data.month)} {tx("— qo'lga tegadigan maosh")}</p>
              {current ? (
                <p className="text-4xl sm:text-5xl font-bold tracking-tight tabular-nums mt-2">{formatMoney(current.net)}</p>
              ) : (
                <p className="text-xl font-semibold mt-2 text-muted-foreground">{tx("Hali belgilanmagan")}</p>
              )}
              {current && <p className="text-xs text-muted-foreground mt-1">{roleLabel(current.role)}</p>}
            </div>
            {current && <StatusBadge status={current.status} large />}
          </div>

          {current ? (
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 mt-6">
              <Mini label={tx("Oklad")} value={formatMoney(current.base_salary)} />
              <Mini label={tx("KPI bonus")} value={`+${formatMoney(current.kpi_bonus)}`} cls="text-emerald-600" />
              <Mini label={tx("Bonus")} value={`+${formatMoney(current.bonus)}`} cls="text-emerald-600" />
              <Mini label={tx("Jarima")} value={`−${formatMoney(current.penalty)}`} cls="text-red-500" />
              <Mini label={tx("Jarimalar")} value={`−${formatMoney(current.late_fine_total || 0)}`} cls="text-red-500" />
              <Mini label={tx("Avans (olingan)")} value={`−${formatMoney(current.advance)}`} cls="text-amber-600" />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground mt-4">
              {tx("Direktor yoki CTO maoshingizni belgilaganda sizga bildirishnoma keladi.")}
              {data.currentAdvance > 0 && ' ' + tx("Bu oy olgan avansingiz: {v0} (maoshdan ushlab qolinadi).", { v0: formatMoney(data.currentAdvance) })}
            </p>
          )}
          {current?.note && <p className="text-sm mt-4 rounded-xl bg-background/60 p-3">📝 {current.note}</p>}
          {current?.status === 'paid' && current.paid_at && (
            <p className="text-xs text-muted-foreground mt-3">{tx("To'langan sana:")} {new Date(current.paid_at).toLocaleDateString(uiLocale())}</p>
          )}
        </div>
      </Card>

      {/* KECH QOLISH JARIMALARI — joriy oy */}
      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="text-base flex flex-wrap items-center gap-2">
            ⏰ {tx("Jarimalar (kech qolish va vazifa)")} — {monthLabel(data.month)}
            {data.lateFineSettings && (
              <Badge variant="outline" className={data.lateFineSettings.enabled ? 'border-red-500/30 text-red-600' : 'text-muted-foreground'}>
                {data.lateFineSettings.enabled
                  ? tx("Sizga qo'llanadi: har bir kech qolish — oklad × {v0}%", { v0: data.lateFineSettings.percent })
                  : tx("Kech qolish uchun jarima qo'llanmaydi")}
              </Badge>
            )}
            {data.taskFineSettings && (
              <Badge variant="outline" className={data.taskFineSettings.enabled ? 'border-red-500/30 text-red-600' : 'text-muted-foreground'}>
                {data.taskFineSettings.enabled
                  ? tx("Muddatida bajarilmagan har bir vazifa — oklad × {v0}%", { v0: data.taskFineSettings.percent })
                  : tx("Vazifalar uchun jarima qo'llanmaydi")}
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {currentFines.length === 0 ? (
            <p className="text-sm text-muted-foreground">{tx("Bu oy jarima yo'q 👍")}</p>
          ) : (
            <LateFinesList fines={currentFines} />
          )}
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="text-base">{tx("Maosh tarixi")}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {history.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">{tx("Oldingi oylar bo'yicha ma'lumot yo'q")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">{tx("Oy")}</th>
                    <th className="px-3 py-3 text-right font-medium">{tx("Hisoblangan")}</th>
                    <th className="px-3 py-3 text-right font-medium">{tx("Jarimalar")}</th>
                    <th className="px-3 py-3 text-right font-medium">{tx("Avans")}</th>
                    <th className="px-3 py-3 text-right font-medium">{tx("Qo'lga")}</th>
                    <th className="px-4 py-3 text-center font-medium">{tx("Holat")}</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map(r => (
                    <Fragment key={r.id}>
                      <tr className="border-t">
                        <td className="px-4 py-3 font-medium">{monthLabel(r.month)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{formatMoney(r.gross)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {(r.late_fines?.length || 0) > 0 ? (
                            <button className="text-red-600 hover:underline" onClick={() => setOpenMonth(openMonth === r.month ? null : r.month)}>
                              {r.late_fine_total ? `−${formatMoney(r.late_fine_total)}` : '0'} · {tx("{v0} ta", { v0: r.late_fine_count || 0 })}
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-amber-600">{r.advance ? `−${formatMoney(r.advance)}` : '—'}</td>
                        <td className="px-3 py-3 text-right tabular-nums font-semibold">{formatMoney(r.net)}</td>
                        <td className="px-4 py-3 text-center"><StatusBadge status={r.status} /></td>
                      </tr>
                      {openMonth === r.month && (
                        <tr className="bg-muted/30">
                          <td colSpan={6} className="px-4 py-3">
                            <LateFinesList fines={r.late_fines || []} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  )
}

// =====================================================================
// FORMA
// =====================================================================
function SalaryFormDialog({
  open, onOpenChange, editing, form, setForm, month, data, saving, onSave, roleLabel,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  editing: SalaryRow | null
  form: typeof emptyForm
  setForm: (f: typeof emptyForm) => void
  month: string
  data: AdminData
  saving: boolean
  onSave: () => void
  roleLabel: (k?: string | null) => string
}) {
  const withSalary = new Set(data.rows.map(r => r.user_id))
  const selectable = editing ? data.users : data.users.filter(u => !withSalary.has(u.id))
  const advance = editing ? editing.advance : data.advancesByUser[form.user_id] || 0
  const gross = useMemo(() => salaryGross(form), [form])
  // kech qolish jarimalari: oklad o'zgarsa summa ham o'zgaradi (oklad × foiz)
  const finePercent = editing
    ? (editing.late_fines || []).filter(f => f.status === 'active').reduce((t, f) => t + f.percent, 0)
    : data.finesByUser?.[form.user_id]?.percent || 0
  const fineCount = editing ? editing.late_fine_count || 0 : data.finesByUser?.[form.user_id]?.count || 0
  const lateFines = Math.round(((Number(form.base_salary) || 0) * finePercent) / 100)
  const net = gross - advance - lateFines
  const name = editing?.user_name || data.users.find(u => u.id === form.user_id)?.name

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? tx("Maoshni tahrirlash") : tx("Maosh belgilash")}</DialogTitle>
          <DialogDescription>
            {monthLabel(month)}{name ? ` · ${name}` : ''}. {tx("Saqlanganda xodimga bildirishnoma boradi.")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {!editing && (
            <div className="space-y-1.5">
              <Label>{tx("Xodim")}</Label>
              <Select value={form.user_id} onValueChange={v => setForm({ ...form, user_id: v })}>
                <SelectTrigger className="rounded-xl">
                  <SelectValue placeholder={tx("Xodimni tanlang")} />
                </SelectTrigger>
                <SelectContent>
                  {selectable.length === 0 && (
                    <div className="px-3 py-2 text-sm text-muted-foreground">{tx("Hamma xodimga maosh belgilangan")}</div>
                  )}
                  {selectable.map(u => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name || u.email} — {roleLabel(u.role)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5 col-span-2">
              <Label>{tx("Oklad (asosiy maosh)")}</Label>
              <MoneyInput value={form.base_salary} onChange={v => setForm({ ...form, base_salary: v })} />
            </div>
            <div className="space-y-1.5">
              <Label>{tx("KPI bonus")}</Label>
              <MoneyInput value={form.kpi_bonus} onChange={v => setForm({ ...form, kpi_bonus: v })} />
            </div>
            <div className="space-y-1.5">
              <Label>{tx("Qo'shimcha bonus")}</Label>
              <MoneyInput value={form.bonus} onChange={v => setForm({ ...form, bonus: v })} />
            </div>
            <div className="space-y-1.5 col-span-2">
              <Label>{tx("Jarima")}</Label>
              <MoneyInput value={form.penalty} onChange={v => setForm({ ...form, penalty: v })} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>{tx("Izoh (ixtiyoriy)")}</Label>
            <Textarea
              value={form.note}
              onChange={e => setForm({ ...form, note: e.target.value })}
              placeholder={tx("Masalan: 2 marta kech qolgani uchun jarima")}
              className="rounded-xl min-h-[70px]"
            />
          </div>

          <div className="rounded-xl bg-muted/60 p-4 space-y-1.5 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">{tx("Hisoblangan")}</span><span className="tabular-nums">{formatMoney(gross)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">{tx("Tasdiqlangan avans")}</span><span className="tabular-nums text-amber-600">−{formatMoney(advance)}</span></div>
            {fineCount > 0 && (
              <div className="flex justify-between"><span className="text-muted-foreground">{tx("Jarimalar: kech qolish / vazifa ({v0} ta)", { v0: fineCount })}</span><span className="tabular-nums text-red-600">−{formatMoney(lateFines)}</span></div>
            )}
            <div className="flex justify-between border-t pt-1.5 font-semibold"><span>{tx("Qo'lga")}</span><span className={cn('tabular-nums', net < 0 && 'text-red-600')}>{formatMoney(net)}</span></div>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" className="rounded-xl" onClick={() => onOpenChange(false)}>{tx("Bekor qilish")}</Button>
          <Button className="rounded-xl" onClick={onSave} disabled={saving}>
            {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {tx("Saqlash")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function StatusBadge({ status, large }: { status: string; large?: boolean }) {
  return status === 'paid' ? (
    <Badge className={cn('bg-emerald-500 hover:bg-emerald-500', large && 'text-sm px-3 py-1')}>{tx("To'langan")}</Badge>
  ) : (
    <Badge variant="secondary" className={cn('bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400', large && 'text-sm px-3 py-1')}>
      {tx("To'lanmagan")}
    </Badge>
  )
}

function Mini({ label, value, cls }: { label: string; value: string; cls?: string }) {
  return (
    <div className="rounded-xl bg-background/70 border p-3">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={cn('text-sm font-semibold tabular-nums', cls)}>{value}</p>
    </div>
  )
}
