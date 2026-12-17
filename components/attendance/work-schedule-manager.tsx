'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Save, Search, RotateCcw, AlertTriangle, CalendarClock, Info } from 'lucide-react'
import { api } from '@/lib/api-client'
import { useAccess } from '@/lib/access-store'
import { tx, useLang } from '@/lib/i18n'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/utils'

interface Row {
  id: string
  name: string
  role: string
  branch_id: string | null
  work_start_time: string | null
  work_end_time: string | null
  late_fine_enabled: boolean
  late_fine_percent: number
  effective_start: string
  effective_end: string
  default_start: string
  default_end: string
  grace: number
}
interface Draft {
  start: string
  end: string
  fine: boolean
  percent: string
}

const toDraft = (r: Row): Draft => ({
  start: r.work_start_time || '',
  end: r.work_end_time || '',
  fine: r.late_fine_enabled,
  percent: String(r.late_fine_percent ?? 10),
})

/** Direktor/CTO: har bir xodimning ish vaqti va kech qolish jarimasi */
export function WorkScheduleManager({ onSaved }: { onSaved?: () => void }) {
  useLang()
  const { branchFilter, roleLabel, branchName } = useAccess()
  const [rows, setRows] = useState<Row[]>([])
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [savingId, setSavingId] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulk, setBulk] = useState<Draft>({ start: '', end: '', fine: true, percent: '10' })
  const [bulkSaving, setBulkSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (branchFilter) params.set('branch', branchFilter)
      const res = await api<{ ready: boolean; setupHint: string | null; users: Row[] }>(`/api/work-schedules?${params}`)
      if (!res.ready) throw new Error(res.setupHint || 'scripts/010')
      setRows(res.users)
      setDrafts(Object.fromEntries(res.users.map(r => [r.id, toDraft(r)])))
      setSelected(new Set())
      setError('')
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [branchFilter])

  useEffect(() => {
    load()
  }, [load])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return rows
    return rows.filter(r => [r.name, roleLabel(r.role), branchName(r.branch_id)].some(v => String(v || '').toLowerCase().includes(q)))
  }, [rows, search, roleLabel, branchName])

  const isDirty = (r: Row) => {
    const d = drafts[r.id]
    if (!d) return false
    const o = toDraft(r)
    return d.start !== o.start || d.end !== o.end || d.fine !== o.fine || Number(d.percent) !== Number(o.percent)
  }

  const validate = (d: Draft, r?: Row) => {
    const p = Number(d.percent)
    if (!Number.isFinite(p) || p < 0 || p > 100) return tx('Jarima foizi 0–100 oralig‘ida bo‘lishi kerak')
    const s = d.start || r?.default_start
    const e = d.end || r?.default_end
    if (s && e && s === e) return tx('Ish boshlanishi va tugashi bir xil bo‘lishi mumkin emas')
    return null
  }

  const save = async (r: Row) => {
    const d = drafts[r.id]
    const err = validate(d, r)
    if (err) return toast.error(err)
    setSavingId(r.id)
    try {
      await api('/api/work-schedules', {
        method: 'PATCH',
        body: {
          user_id: r.id,
          work_start_time: d.start || null,
          work_end_time: d.end || null,
          late_fine_enabled: d.fine,
          late_fine_percent: Number(d.percent),
        },
      })
      toast.success(tx('{v0}: ish vaqti saqlandi', { v0: r.name }))
      await load()
      onSaved?.()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSavingId(null)
    }
  }

  const applyBulk = async () => {
    if (selected.size === 0) return
    const err = validate(bulk)
    if (err) return toast.error(err)
    setBulkSaving(true)
    try {
      const body: Record<string, unknown> = {
        user_ids: Array.from(selected),
        late_fine_enabled: bulk.fine,
        late_fine_percent: Number(bulk.percent),
      }
      if (bulk.start) body.work_start_time = bulk.start
      if (bulk.end) body.work_end_time = bulk.end
      const res = await api<{ updated: number }>('/api/work-schedules', { method: 'PATCH', body })
      toast.success(tx('{v0} ta xodimga qo‘llandi', { v0: res.updated }))
      await load()
      onSaved?.()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBulkSaving(false)
    }
  }

  const setD = (id: string, patch: Partial<Draft>) => setDrafts(prev => ({ ...prev, [id]: { ...prev[id], ...patch } }))
  const allChecked = filtered.length > 0 && filtered.every(r => selected.has(r.id))

  if (error) {
    return (
      <Card className="rounded-2xl border-destructive/40 bg-destructive/5">
        <CardContent className="flex items-start gap-3 p-5 text-sm">
          <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-destructive" />
          <div className="flex-1">
            <p className="font-medium">{error}</p>
          </div>
          <Button variant="outline" size="sm" onClick={load}>{tx('Qayta urinish')}</Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <Card className="rounded-2xl">
        <CardContent className="flex gap-3 p-4 text-sm text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
          <div className="space-y-1">
            <p>{tx('Har bir xodimning ish boshlanishi va tugashini belgilang. Bo‘sh qoldirilsa — filialning ish vaqti (yoki 08:00–18:00) ishlatiladi.')}</p>
            <p>{tx('Jarima yoqilgan xodim ish boshlanishidan kech kelsa, har bir kech qolish uchun shu oy okladining belgilangan foizi (standart 10%) avtomatik jarima bo‘ladi va Maosh bo‘limida ko‘rinadi.')}</p>
          </div>
        </CardContent>
      </Card>

      {/* Tanlanganlarga birdaniga qo'llash */}
      {selected.size > 0 && (
        <Card className="rounded-2xl border-primary/40 bg-primary/5">
          <CardContent className="flex flex-wrap items-end gap-3 p-4">
            <p className="w-full text-sm font-medium">{tx('Tanlangan xodimlar: {v0}', { v0: selected.size })}</p>
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">{tx('Ish boshlanishi')}</p>
              <Input type="time" className="w-32" value={bulk.start} onChange={e => setBulk({ ...bulk, start: e.target.value })} />
            </div>
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">{tx('Ish tugashi')}</p>
              <Input type="time" className="w-32" value={bulk.end} onChange={e => setBulk({ ...bulk, end: e.target.value })} />
            </div>
            <label className="flex h-9 items-center gap-2 text-sm">
              <Switch checked={bulk.fine} onCheckedChange={v => setBulk({ ...bulk, fine: v })} /> {tx('Kech qolsa jarima')}
            </label>
            <div className="flex items-center gap-1">
              <Input type="number" min={0} max={100} className="w-20" value={bulk.percent} onChange={e => setBulk({ ...bulk, percent: e.target.value })} />
              <span className="text-sm">%</span>
            </div>
            <Button onClick={applyBulk} disabled={bulkSaving} className="rounded-xl">
              <Save className="mr-1 h-4 w-4" /> {tx('Tanlanganlarga qo‘llash')}
            </Button>
            <Button variant="ghost" onClick={() => setSelected(new Set())}>{tx('Bekor qilish')}</Button>
          </CardContent>
        </Card>
      )}

      <Card className="overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
          <CalendarClock className="h-4 w-4 text-primary" />
          <p className="font-semibold">{tx('Xodimlarning ish vaqti va jarimalar')}</p>
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder={tx('Xodim qidirish...')} className="pl-9" />
          </div>
        </div>

        {loading ? (
          <div className="space-y-2 p-4">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : filtered.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">{tx('Xodim topilmadi')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left">
                <tr>
                  <th className="w-10 px-4 py-3">
                    <Checkbox
                      checked={allChecked}
                      onCheckedChange={c => setSelected(c ? new Set(filtered.map(r => r.id)) : new Set())}
                    />
                  </th>
                  <th className="px-3 py-3 font-medium">{tx('Xodim')}</th>
                  <th className="px-3 py-3 font-medium">{tx('Ish boshlanishi')}</th>
                  <th className="px-3 py-3 font-medium">{tx('Ish tugashi')}</th>
                  <th className="px-3 py-3 font-medium">{tx('Kech qolsa jarima')}</th>
                  <th className="px-3 py-3 font-medium">{tx('Foiz')}</th>
                  <th className="px-3 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map(r => {
                  const d = drafts[r.id] || toDraft(r)
                  const dirty = isDirty(r)
                  return (
                    <tr key={r.id} className={cn('align-top', dirty && 'bg-amber-500/5')}>
                      <td className="px-4 py-3">
                        <Checkbox
                          checked={selected.has(r.id)}
                          onCheckedChange={c =>
                            setSelected(prev => {
                              const next = new Set(prev)
                              c ? next.add(r.id) : next.delete(r.id)
                              return next
                            })
                          }
                        />
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium">{r.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {roleLabel(r.role)}{!branchFilter && ` · ${branchName(r.branch_id)}`}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {tx('Amalda:')} <b>{(d.start || r.default_start)}–{(d.end || r.default_end)}</b>
                          {r.grace ? ' ' + tx('(+{v0} daq. muhlat)', { v0: r.grace }) : ''}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <Input type="time" className="w-32" value={d.start} onChange={e => setD(r.id, { start: e.target.value })} />
                        {!d.start && <p className="mt-1 text-[11px] text-muted-foreground">{tx('filial: {v0}', { v0: r.default_start })}</p>}
                      </td>
                      <td className="px-3 py-3">
                        <Input type="time" className="w-32" value={d.end} onChange={e => setD(r.id, { end: e.target.value })} />
                        {!d.end && <p className="mt-1 text-[11px] text-muted-foreground">{tx('standart: {v0}', { v0: r.default_end })}</p>}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex h-9 items-center gap-2">
                          <Switch checked={d.fine} onCheckedChange={v => setD(r.id, { fine: v })} />
                          <span className={cn('text-xs', d.fine ? 'font-medium text-red-600' : 'text-muted-foreground')}>
                            {d.fine ? tx('Yoqilgan') : tx('O‘chirilgan')}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1">
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            step={1}
                            disabled={!d.fine}
                            className="w-20"
                            value={d.percent}
                            onChange={e => setD(r.id, { percent: e.target.value })}
                          />
                          <span>%</span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex gap-1">
                          {(d.start || d.end) && (
                            <Button
                              size="icon"
                              variant="ghost"
                              title={tx('Filial vaqtiga qaytarish')}
                              onClick={() => setD(r.id, { start: '', end: '' })}
                            >
                              <RotateCcw className="h-4 w-4" />
                            </Button>
                          )}
                          <Button size="sm" className="rounded-xl" disabled={!dirty || savingId === r.id} onClick={() => save(r)}>
                            <Save className="mr-1 h-4 w-4" /> {savingId === r.id ? tx('Saqlanmoqda...') : tx('Saqlash')}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
