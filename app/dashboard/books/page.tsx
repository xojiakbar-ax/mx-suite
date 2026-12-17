'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useAccess } from '@/lib/access-store'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { toast } from 'sonner'
import * as XLSX from 'xlsx'
import { saveAs } from 'file-saver'
import {
  Search, X, Download, Pencil, Trash2, ChevronLeft, ChevronRight, Users, ArrowUpDown, Building2, RefreshCw,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { tx, uiLocale, useLang } from '@/lib/i18n'

type Sale = {
  id: string
  student_name: string
  student_surname: string
  group_name: string
  item_name: string
  amount: number
  comment: string
  created_at: string
  created_by?: string
  branch_id?: string | null
}

type Period = '' | 'today' | 'week' | 'month' | 'custom'
type SortKey = 'new' | 'old' | 'amount_desc' | 'amount_asc' | 'name'

const ITEM_OPTIONS = [
  { value: 'Kitob', get label() { return tx("📚 Kitob") } },
  { value: 'Ruchka', get label() { return tx("🖊 Ruchka") } },
  { value: 'Daftar', get label() { return tx("📓 Daftar") } },
]
const PAGE_SIZE = 20
const emptyForm = { name: '', surname: '', group: '', item: '', customItem: '', amount: '', comment: '', branch_id: '' }

const money = (n: number) => `${Math.round(Number(n) || 0).toLocaleString('en-US').replace(/,/g, ' ')} so'm`
const fullName = (s: Sale) => `${s.student_name || ''} ${s.student_surname || ''}`.trim()
const norm = (v: string) => v.toLowerCase().replace(/[ʻʼ'`‘’]/g, '').trim()

export default function BooksPage() {
  useLang()
  const { profile, can, isSuperAdmin, branchFilter, branches, branchName } = useAccess()
  const canManage = can('books', 'manage')

  const [data, setData] = useState<Sale[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [toDelete, setToDelete] = useState<Sale | null>(null)
  const formRef = useRef<HTMLDivElement>(null)

  // 🔎 filtrlar
  const [search, setSearch] = useState('')
  const [itemFilter, setItemFilter] = useState('')
  const [groupFilter, setGroupFilter] = useState('')
  const [period, setPeriod] = useState<Period>('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sort, setSort] = useState<SortKey>('new')
  const [page, setPage] = useState(1)

  const [form, setForm] = useState(emptyForm)

  // 🔄 FETCH (filial va sana bo'yicha serverda, qidiruv — klientda tez)
  const fetchData = useCallback(async () => {
    setLoading(true)
    const supabase = createClient()

    let since: string | null = null
    let until: string | null = null
    const now = new Date()
    if (period === 'today') {
      const d = new Date(); d.setHours(0, 0, 0, 0); since = d.toISOString()
    } else if (period === 'week') {
      const d = new Date(); d.setDate(now.getDate() - 7); since = d.toISOString()
    } else if (period === 'month') {
      const d = new Date(); d.setMonth(now.getMonth() - 1); since = d.toISOString()
    } else if (period === 'custom') {
      if (dateFrom) since = new Date(dateFrom + 'T00:00:00').toISOString()
      if (dateTo) until = new Date(dateTo + 'T23:59:59.999').toISOString()
    }

    const rows: Sale[] = []
    const PAGE = 1000
    for (let offset = 0; offset < 20000; offset += PAGE) {
      let query = supabase
        .from('student_shop_sales')
        .select('*')
        .order('created_at', { ascending: false })
        .range(offset, offset + PAGE - 1)
      if (branchFilter) query = query.eq('branch_id', branchFilter)
      if (since) query = query.gte('created_at', since)
      if (until) query = query.lte('created_at', until)

      const { data: chunk, error } = await query
      if (error) {
        toast.error(tx("Ma’lumotlarni yuklab bo‘lmadi:") + ' ' + error.message)
        break
      }
      rows.push(...((chunk || []) as Sale[]))
      if (!chunk || chunk.length < PAGE) break
    }

    setData(rows)
    setLoading(false)
  }, [branchFilter, period, dateFrom, dateTo])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  useEffect(() => {
    setPage(1)
  }, [search, itemFilter, groupFilter, period, dateFrom, dateTo, sort, branchFilter])

  // 📋 dinamik ro'yxatlar
  const itemOptions = useMemo(() => {
    const set = new Set(ITEM_OPTIONS.map(i => i.value))
    data.forEach(d => d.item_name && set.add(d.item_name))
    return Array.from(set)
  }, [data])
  const groupOptions = useMemo(
    () => Array.from(new Set(data.map(d => d.group_name).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [data]
  )

  // 🔎 filtrlangan
  const filtered = useMemo(() => {
    const q = norm(search)
    const words = q.split(/\s+/).filter(Boolean)
    const list = data.filter(s => {
      if (itemFilter && s.item_name !== itemFilter) return false
      if (groupFilter && s.group_name !== groupFilter) return false
      if (!words.length) return true
      const hay = norm(`${fullName(s)} ${s.student_surname} ${s.student_name} ${s.group_name} ${s.item_name} ${s.comment || ''}`)
      return words.every(w => hay.includes(w))
    })
    const sorted = [...list]
    switch (sort) {
      case 'old': sorted.sort((a, b) => a.created_at.localeCompare(b.created_at)); break
      case 'amount_desc': sorted.sort((a, b) => Number(b.amount) - Number(a.amount)); break
      case 'amount_asc': sorted.sort((a, b) => Number(a.amount) - Number(b.amount)); break
      case 'name': sorted.sort((a, b) => fullName(a).localeCompare(fullName(b))); break
      default: sorted.sort((a, b) => b.created_at.localeCompare(a.created_at))
    }
    return sorted
  }, [data, search, itemFilter, groupFilter, sort])

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  // 👨‍🎓 o'quvchilar bo'yicha
  const students = useMemo(() => {
    const map = new Map<string, { key: string; name: string; group: string; count: number; total: number; last: string; items: Record<string, number> }>()
    for (const s of filtered) {
      const key = `${norm(fullName(s))}|${norm(s.group_name || '')}`
      const cur = map.get(key) || { key, name: fullName(s), group: s.group_name, count: 0, total: 0, last: s.created_at, items: {} }
      cur.count++
      cur.total += Number(s.amount) || 0
      if (s.created_at > cur.last) cur.last = s.created_at
      cur.items[s.item_name] = (cur.items[s.item_name] || 0) + 1
      map.set(key, cur)
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total)
  }, [filtered])

  // 📊 STATS (filtrga mos)
  const totalSum = filtered.reduce((acc, i) => acc + Number(i.amount || 0), 0)
  const totalCount = filtered.length
  const todayRows = filtered.filter(i => new Date(i.created_at).toDateString() === new Date().toDateString())
  const topItem = Object.entries(
    filtered.reduce((acc: Record<string, number>, i) => {
      acc[i.item_name] = (acc[i.item_name] || 0) + 1
      return acc
    }, {})
  ).sort((a, b) => b[1] - a[1])[0]

  const hasFilters = !!(search || itemFilter || groupFilter || period || sort !== 'new')
  const resetFilters = () => {
    setSearch(''); setItemFilter(''); setGroupFilter(''); setPeriod(''); setDateFrom(''); setDateTo(''); setSort('new')
  }

  // 📥 EXPORT (filtrlangan ro'yxat)
  const handleExport = () => {
    const formattedData = filtered.map(item => ({
      Ism: fullName(item),
      Guruh: item.group_name,
      Narsa: item.item_name,
      Summa: Number(item.amount),
      Izoh: item.comment,
      ...(isSuperAdmin && !branchFilter ? { Filial: branchName(item.branch_id) } : {}),
      Sana: new Date(item.created_at).toLocaleString(),
    }))
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(formattedData), 'Sotuvlar')
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(students.map(s => ({ "O'quvchi": s.name, Guruh: s.group, Xaridlar: s.count, Jami: s.total }))),
      "O'quvchilar"
    )
    const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' })
    saveAs(new Blob([excelBuffer], { type: 'application/octet-stream' }), 'sotuvlar.xlsx')
  }

  // ✍️ FORM
  const resetForm = () => {
    setEditingId(null)
    setForm(emptyForm)
  }

  const validate = () => {
    const item = form.item === '__other' ? form.customItem.trim() : form.item
    if (!form.name.trim()) return toast.error(tx("O‘quvchi ismini kiriting")), null
    if (!item) return toast.error(tx("Mahsulotni tanlang")), null
    const amount = Number(form.amount)
    if (!Number.isFinite(amount) || amount <= 0) return toast.error(tx("Summa noto‘g‘ri")), null
    return {
      student_name: form.name.trim(),
      student_surname: form.surname.trim(),
      group_name: form.group.trim(),
      item_name: item,
      amount,
      comment: form.comment.trim(),
    }
  }

  const targetBranch = () => {
    if (!isSuperAdmin) return profile?.branch_id || null
    return branchFilter || form.branch_id || branches.find(b => b.is_main)?.id || null
  }

  // ➕ INSERT
  const handleSubmit = async () => {
    if (editingId || !profile) return
    const payload = validate()
    if (!payload) return
    setSaving(true)
    const supabase = createClient()
    const row: Record<string, unknown> = {
      ...payload,
      created_by: profile.id,
      created_by_role: profile.role,
    }
    const branchId = targetBranch()
    if (branchId) row.branch_id = branchId

    let { error } = await supabase.from('student_shop_sales').insert([row])
    if (error && /branch_id/.test(error.message)) {
      delete row.branch_id
      ;({ error } = await supabase.from('student_shop_sales').insert([row]))
    }
    setSaving(false)
    if (error) return toast.error(tx("Saqlanmadi:") + ' ' + error.message)

    toast.success(tx("Sotuv qo‘shildi"))
    setForm({ ...emptyForm, group: form.group, branch_id: form.branch_id }) // guruh keyingi yozuv uchun qoladi
    fetchData()
  }

  const handleEdit = (item: Sale) => {
    const known = ITEM_OPTIONS.some(o => o.value === item.item_name)
    setForm({
      name: item.student_name || '',
      surname: item.student_surname || '',
      group: item.group_name || '',
      item: known ? item.item_name : '__other',
      customItem: known ? '' : item.item_name,
      amount: String(item.amount ?? ''),
      comment: item.comment || '',
      branch_id: item.branch_id != null ? String(item.branch_id) : '',
    })
    setEditingId(item.id)
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleUpdate = async () => {
    if (!editingId) return
    const payload = validate()
    if (!payload) return
    setSaving(true)
    const supabase = createClient()
    const { error } = await supabase.from('student_shop_sales').update(payload).eq('id', editingId)
    setSaving(false)
    if (error) {
      console.log('UPDATE ERROR:', error)
      return toast.error(tx("Update ishlamadi"))
    }
    toast.success(tx("Yangilandi"))
    resetForm()
    fetchData()
  }

  const handleDelete = async () => {
    if (!toDelete) return
    const supabase = createClient()
    const { error } = await supabase.from('student_shop_sales').delete().eq('id', toDelete.id)
    setToDelete(null)
    if (error) {
      console.log('DELETE ERROR:', error)
      return toast.error(tx("Delete ishlamadi"))
    }
    toast.success(tx("O‘chirildi"))
    if (editingId === toDelete.id) resetForm()
    fetchData()
  }

  const selectCls = 'border rounded-xl px-3 py-2 w-full bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary'

  return (
    <div className="space-y-6">

      {/* 🔥 HEADER */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{tx("📚 O‘quv jihozlari")}</h1>
          <p className="text-sm text-muted-foreground flex items-center gap-1.5">
            {isSuperAdmin && <><Building2 className="h-4 w-4" /> {branchFilter ? branchName(branchFilter) : tx("Barcha filiallar")} · </>}
            {tx("Barcha sotuvlar va statistika")}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="rounded-xl" onClick={fetchData} disabled={loading}>
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
          </Button>
          <Button variant="outline" className="rounded-xl" onClick={handleExport} disabled={!filtered.length}>
            <Download className="mr-2 h-4 w-4" /> Excel
          </Button>
        </div>
      </div>

      {/* 🔥 STATS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow">
          <p className="text-sm opacity-80">{tx("Jami savdo")}</p>
          <h2 className="text-2xl font-bold">{loading ? '…' : totalCount}</h2>
          <p className="text-xs opacity-80 mt-1">{students.length} {tx("ta o‘quvchi")}</p>
        </div>
        <div className="p-5 rounded-2xl bg-gradient-to-br from-green-500 to-green-600 text-white shadow">
          <p className="text-sm opacity-80">{tx("Jami summa")}</p>
          <h2 className="text-2xl font-bold">{loading ? '…' : money(totalSum)}</h2>
          <p className="text-xs opacity-80 mt-1">{tx("o‘rtacha")} {money(totalCount ? totalSum / totalCount : 0)}</p>
        </div>
        <div className="p-5 rounded-2xl bg-gradient-to-br from-purple-500 to-purple-600 text-white shadow">
          <p className="text-sm opacity-80">{tx("Top mahsulot")}</p>
          <h2 className="text-lg font-bold">{topItem?.[0] || '-'}</h2>
          {topItem && <p className="text-xs opacity-80 mt-1">{topItem[1]} {tx("marta sotilgan")}</p>}
        </div>
        <div className="p-5 rounded-2xl bg-gradient-to-br from-orange-500 to-orange-600 text-white shadow">
          <p className="text-sm opacity-80">{tx("Bugungi savdo")}</p>
          <h2 className="text-2xl font-bold">{todayRows.length}</h2>
          <p className="text-xs opacity-80 mt-1">{money(todayRows.reduce((a, i) => a + Number(i.amount || 0), 0))}</p>
        </div>
      </div>

      {/* 🔥 SEARCH + FILTER */}
      <div className="p-4 bg-card rounded-2xl shadow-sm border space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={tx("O‘quvchi ismi, familiyasi, guruh, mahsulot yoki izoh bo‘yicha qidirish...")}
            className="pl-9 pr-9 rounded-xl"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <select className={selectCls} value={itemFilter} onChange={e => setItemFilter(e.target.value)}>
            <option value="">{tx("Barcha mahsulotlar")}</option>
            {itemOptions.map(i => <option key={i} value={i}>{i}</option>)}
          </select>
          <select className={selectCls} value={groupFilter} onChange={e => setGroupFilter(e.target.value)}>
            <option value="">{tx("Barcha guruhlar")}</option>
            {groupOptions.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
          <select className={selectCls} value={period} onChange={e => setPeriod(e.target.value as Period)}>
            <option value="">{tx("Hammasi")}</option>
            <option value="today">{tx("Bugun")}</option>
            <option value="week">{tx("Hafta")}</option>
            <option value="month">{tx("Oy")}</option>
            <option value="custom">{tx("Sana oralig‘i")}</option>
          </select>
          <div className="relative">
            <ArrowUpDown className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <select className={cn(selectCls, 'pl-9')} value={sort} onChange={e => setSort(e.target.value as SortKey)}>
              <option value="new">{tx("Avval yangilari")}</option>
              <option value="old">{tx("Avval eskilari")}</option>
              <option value="amount_desc">{tx("Summa: kattadan")}</option>
              <option value="amount_asc">{tx("Summa: kichikdan")}</option>
              <option value="name">{tx("Ism bo‘yicha (A-Z)")}</option>
            </select>
          </div>
        </div>

        {period === 'custom' && (
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground w-10">{tx("dan")}</span>
              <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="rounded-xl" />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground w-10">{tx("gacha")}</span>
              <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="rounded-xl" />
            </div>
          </div>
        )}

        {hasFilters && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">{filtered.length} {tx("ta natija")}</span>
            <Button size="sm" variant="ghost" onClick={resetFilters} className="h-7 rounded-lg">
              <X className="h-3.5 w-3.5 mr-1" /> {tx("Filtrlarni tozalash")}
            </Button>
          </div>
        )}
      </div>

      {/* 🔥 FORM */}
      {canManage && (
        <div ref={formRef} className="p-6 bg-card rounded-2xl shadow border space-y-6 scroll-mt-20">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-lg">
              {editingId ? tx("✏️ Sotuvni tahrirlash") : tx("➕ Yangi sotuv qo‘shish")}
            </h2>
            {editingId && <span className="text-sm text-blue-600">{tx("✏️ Tahrirlanmoqda")}</span>}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-sm text-muted-foreground">{tx("Ism *")}</label>
              <Input placeholder={tx("Ali")} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="space-y-1">
              <label className="text-sm text-muted-foreground">{tx("Familya")}</label>
              <Input placeholder={tx("Valiyev")} value={form.surname} onChange={e => setForm({ ...form, surname: e.target.value })} />
            </div>
            <div className="space-y-1">
              <label className="text-sm text-muted-foreground">{tx("Guruh")}</label>
              <Input placeholder={tx("Frontend N12")} list="mx-groups" value={form.group} onChange={e => setForm({ ...form, group: e.target.value })} />
              <datalist id="mx-groups">{groupOptions.map(g => <option key={g} value={g} />)}</datalist>
            </div>
            <div className="space-y-1">
              <label className="text-sm text-muted-foreground">{tx("Mahsulot *")}</label>
              <select className={selectCls} value={form.item} onChange={e => setForm({ ...form, item: e.target.value })}>
                <option value="">{tx("Tanlang")}</option>
                {ITEM_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                <option value="__other">{tx("➕ Boshqa...")}</option>
              </select>
              {form.item === '__other' && (
                <Input className="mt-2" placeholder={tx("Mahsulot nomi")} value={form.customItem} onChange={e => setForm({ ...form, customItem: e.target.value })} />
              )}
            </div>
            <div className="space-y-1">
              <label className="text-sm text-muted-foreground">{tx("Summa *")}</label>
              <Input type="number" min={0} placeholder="50000" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} />
            </div>
            {isSuperAdmin && !branchFilter && !editingId && branches.length > 0 ? (
              <div className="space-y-1">
                <label className="text-sm text-muted-foreground">{tx("Filial")}</label>
                <select className={selectCls} value={form.branch_id} onChange={e => setForm({ ...form, branch_id: e.target.value })}>
                  <option value="">{branches.find(b => b.is_main)?.name || tx("Asosiy filial")}</option>
                  {branches.filter(b => !b.is_main).map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
            ) : (
              <div className="hidden md:block" />
            )}
            <div className="space-y-1 md:col-span-2">
              <label className="text-sm text-muted-foreground">{tx("Izoh")}</label>
              <Input placeholder={tx("Qo‘shimcha ma’lumot...")} value={form.comment} onChange={e => setForm({ ...form, comment: e.target.value })} />
            </div>
          </div>

          <div className="flex flex-col md:flex-row gap-3">
            <Button className="w-full md:w-auto" disabled={saving} onClick={editingId ? handleUpdate : handleSubmit}>
              {saving ? tx("Saqlanmoqda...") : editingId ? tx("Update") : tx("Saqlash")}
            </Button>
            {editingId && (
              <Button variant="outline" onClick={resetForm}>{tx("Bekor qilish")}</Button>
            )}
          </div>
        </div>
      )}

      <Tabs defaultValue="sales">
        <TabsList className="rounded-xl">
          <TabsTrigger value="sales">{tx("📊 Sotuvlar (")}{filtered.length})</TabsTrigger>
          <TabsTrigger value="students"><Users className="h-4 w-4 mr-1" /> {tx("O‘quvchilar (")}{students.length})</TabsTrigger>
        </TabsList>

        {/* ---------------- SOTUVLAR ---------------- */}
        <TabsContent value="sales" className="mt-4">
          <div className="bg-card rounded-2xl shadow border overflow-hidden">
            {/* 💻 DESKTOP */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left">
                  <tr>
                    <th className="p-3">{tx("Ism")}</th>
                    <th className="p-3">{tx("Guruh")}</th>
                    <th className="p-3">{tx("Narsa")}</th>
                    <th className="p-3">{tx("Summa")}</th>
                    <th className="p-3">{tx("Izoh")}</th>
                    {isSuperAdmin && !branchFilter && <th className="p-3">{tx("Filial")}</th>}
                    <th className="p-3">{tx("Sana")}</th>
                    {canManage && <th className="p-3 text-right">{tx("Action")}</th>}
                  </tr>
                </thead>
                <tbody>
                  {loading &&
                    Array.from({ length: 6 }).map((_, i) => (
                      <tr key={i} className="border-t"><td colSpan={8} className="p-3"><Skeleton className="h-6" /></td></tr>
                    ))}
                  {!loading && pageRows.length === 0 && (
                    <tr><td colSpan={8} className="p-10 text-center text-muted-foreground">{tx("Hech narsa topilmadi")}</td></tr>
                  )}
                  {!loading &&
                    pageRows.map(item => (
                      <tr key={item.id} className={cn('border-t hover:bg-muted/30', editingId === item.id && 'bg-blue-500/5')}>
                        <td className="p-3 font-medium">
                          <button className="hover:underline text-left" onClick={() => setSearch(fullName(item))} title={tx("Shu o‘quvchi xaridlari")}>
                            {fullName(item)}
                          </button>
                        </td>
                        <td className="p-3">
                          {item.group_name ? (
                            <button onClick={() => setGroupFilter(item.group_name)} title={tx("Guruh bo‘yicha filtr")}>
                              <Badge variant="outline">{item.group_name}</Badge>
                            </button>
                          ) : '—'}
                        </td>
                        <td className="p-3">{item.item_name}</td>
                        <td className="p-3 text-green-600 font-medium whitespace-nowrap">{money(item.amount)}</td>
                        <td className="p-3 max-w-56 truncate" title={item.comment}>{item.comment || '—'}</td>
                        {isSuperAdmin && !branchFilter && <td className="p-3 text-xs">{branchName(item.branch_id)}</td>}
                        <td className="p-3 text-xs whitespace-nowrap">{new Date(item.created_at).toLocaleString()}</td>
                        {canManage && (
                          <td className="p-3">
                            <div className="flex justify-end gap-1">
                              <Button size="icon" variant="ghost" onClick={() => handleEdit(item)} title={tx("Tahrirlash")}>
                                <Pencil className="h-4 w-4 text-blue-600" />
                              </Button>
                              <Button size="icon" variant="ghost" onClick={() => setToDelete(item)} title={tx("O‘chirish")}>
                                <Trash2 className="h-4 w-4 text-red-600" />
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            {/* 📱 MOBILE */}
            <div className="md:hidden space-y-3 p-3">
              {!loading && pageRows.length === 0 && <p className="py-8 text-center text-muted-foreground">{tx("Hech narsa topilmadi")}</p>}
              {pageRows.map(item => (
                <div key={item.id} className="border rounded-xl p-3 shadow-sm">
                  <div className="flex justify-between gap-2">
                    <p className="font-semibold">{fullName(item)}</p>
                    <p className="text-green-600 font-semibold whitespace-nowrap">{money(item.amount)}</p>
                  </div>
                  <p className="text-sm text-muted-foreground">{item.group_name} · {item.item_name}</p>
                  {item.comment && <p className="text-xs text-muted-foreground mt-1">💬 {item.comment}</p>}
                  <p className="text-xs text-muted-foreground mt-1">{new Date(item.created_at).toLocaleString()}</p>
                  {canManage && (
                    <div className="flex gap-2 mt-2">
                      <Button size="sm" variant="outline" onClick={() => handleEdit(item)}>{tx("Edit")}</Button>
                      <Button size="sm" variant="outline" className="text-red-600" onClick={() => setToDelete(item)}>{tx("Delete")}</Button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* PAGINATION */}
            {filtered.length > PAGE_SIZE && (
              <div className="flex items-center justify-between border-t p-3 text-sm">
                <span className="text-muted-foreground">
                  {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} / {filtered.length}
                </span>
                <div className="flex items-center gap-2">
                  <Button size="icon" variant="outline" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span>{page} / {pageCount}</span>
                  <Button size="icon" variant="outline" disabled={page >= pageCount} onClick={() => setPage(p => p + 1)}>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </TabsContent>

        {/* ---------------- O'QUVCHILAR ---------------- */}
        <TabsContent value="students" className="mt-4">
          <div className="bg-card rounded-2xl shadow border overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left">
                  <tr>
                    <th className="p-3">{tx("O‘quvchi")}</th>
                    <th className="p-3">{tx("Guruh")}</th>
                    <th className="p-3">{tx("Xaridlar")}</th>
                    <th className="p-3">{tx("Mahsulotlar")}</th>
                    <th className="p-3">{tx("Jami summa")}</th>
                    <th className="p-3">{tx("Oxirgi xarid")}</th>
                  </tr>
                </thead>
                <tbody>
                  {!loading && students.length === 0 && (
                    <tr><td colSpan={6} className="p-10 text-center text-muted-foreground">{tx("O‘quvchi topilmadi")}</td></tr>
                  )}
                  {students.slice(0, 200).map(s => (
                    <tr
                      key={s.key}
                      className="border-t hover:bg-muted/30 cursor-pointer"
                      onClick={() => setSearch(s.name)}
                      title={tx("Shu o‘quvchi sotuvlarini ko‘rish")}
                    >
                      <td className="p-3 font-medium">{s.name || '—'}</td>
                      <td className="p-3">{s.group ? <Badge variant="outline">{s.group}</Badge> : '—'}</td>
                      <td className="p-3">{s.count}</td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-1">
                          {Object.entries(s.items).map(([k, v]) => (
                            <Badge key={k} variant="secondary">{k} × {v}</Badge>
                          ))}
                        </div>
                      </td>
                      <td className="p-3 text-green-600 font-medium whitespace-nowrap">{money(s.total)}</td>
                      <td className="p-3 text-xs whitespace-nowrap">{new Date(s.last).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {students.length > 200 && (
              <p className="border-t p-3 text-center text-xs text-muted-foreground">{tx("Birinchi 200 ta ko‘rsatildi — qidiruvdan foydalaning")}</p>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <AlertDialog open={!!toDelete} onOpenChange={o => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tx("Sotuvni o‘chirasizmi?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {toDelete && `${fullName(toDelete)} — ${toDelete.item_name}, ${money(toDelete.amount)}`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tx("Bekor qilish")}</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-white hover:bg-destructive/90">
              {tx("O‘chirish")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
