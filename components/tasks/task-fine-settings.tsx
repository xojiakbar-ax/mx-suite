'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Save, Search, Info } from 'lucide-react'
import { api } from '@/lib/api-client'
import { useAccess } from '@/lib/access-store'
import { tx, useLang } from '@/lib/i18n'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Checkbox } from '@/components/ui/checkbox'

export interface TaskFineUser {
  id: string
  name: string
  role: string
  branch_id: string | null
  task_fine_enabled: boolean
  task_fine_percent: number
}

interface Draft {
  fine: boolean
  percent: string
}

const toDraft = (u: TaskFineUser): Draft => ({ fine: u.task_fine_enabled, percent: String(u.task_fine_percent ?? 5) })

/** Direktor/CTO: vazifa muddatida bajarilmasa jarima — kimga va necha foiz */
export function TaskFineSettings({ users, onSaved }: { users: TaskFineUser[]; onSaved?: () => void }) {
  useLang()
  const { roleLabel, branchName } = useAccess()
  const rows = useMemo(() => users.filter(u => u.role !== 'director'), [users])
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [search, setSearch] = useState('')
  const [savingId, setSavingId] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulk, setBulk] = useState<Draft>({ fine: true, percent: '5' })
  const [bulkSaving, setBulkSaving] = useState(false)

  useEffect(() => {
    setDrafts(Object.fromEntries(rows.map(u => [u.id, toDraft(u)])))
    setSelected(new Set())
  }, [rows])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return rows
    return rows.filter(r => [r.name, roleLabel(r.role), branchName(r.branch_id)].some(v => String(v || '').toLowerCase().includes(q)))
  }, [rows, search, roleLabel, branchName])

  const badPercent = (p: string) => {
    const n = Number(p)
    return p === '' || !Number.isFinite(n) || n < 0 || n > 100
  }

  const isDirty = (u: TaskFineUser) => {
    const d = drafts[u.id]
    if (!d) return false
    return d.fine !== u.task_fine_enabled || Number(d.percent) !== Number(u.task_fine_percent)
  }

  const save = async (u: TaskFineUser) => {
    const d = drafts[u.id]
    if (badPercent(d.percent)) return toast.error(tx('Jarima foizi 0–100 oralig‘ida bo‘lishi kerak'))
    setSavingId(u.id)
    try {
      await api('/api/task-fine-settings', {
        method: 'PATCH',
        body: { user_id: u.id, task_fine_enabled: d.fine, task_fine_percent: Number(d.percent) },
      })
      toast.success(tx('{v0}: vazifa jarimasi saqlandi', { v0: u.name }))
      onSaved?.()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSavingId(null)
    }
  }

  const applyBulk = async () => {
    if (selected.size === 0) return
    if (badPercent(bulk.percent)) return toast.error(tx('Jarima foizi 0–100 oralig‘ida bo‘lishi kerak'))
    setBulkSaving(true)
    try {
      const res = await api<{ updated: number }>('/api/task-fine-settings', {
        method: 'PATCH',
        body: { user_ids: Array.from(selected), task_fine_enabled: bulk.fine, task_fine_percent: Number(bulk.percent) },
      })
      toast.success(tx('{v0} ta xodimga qo‘llandi', { v0: res.updated }))
      onSaved?.()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBulkSaving(false)
    }
  }

  const allSelected = filtered.length > 0 && filtered.every(r => selected.has(r.id))

  return (
    <div className="space-y-4">
      <Card className="rounded-2xl">
        <CardContent className="flex gap-3 p-4 text-sm text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <div className="space-y-1">
            <p>{tx('Jarima yoqilgan xodim vazifani muddatida bajarmasa (muddat kuni tugaguncha), har bir shunday vazifa uchun shu oy okladining belgilangan foizi jarima bo‘ladi va Maosh bo‘limida ko‘rinadi.')}</p>
            <p>{tx('Jarima yoqilishidan oldin muddati o‘tgan vazifalar jarimalanmaydi. Jarimani Maosh bo‘limida sabab yozib bekor qilish mumkin.')}</p>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="rounded-xl pl-9" placeholder={tx('Xodim qidirish...')} value={search} onChange={e => setSearch(e.target.value)} />
            </div>
          </div>

          {selected.size > 0 && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm">
              <span className="font-medium">{tx('Tanlangan: {v0} ta', { v0: selected.size })}</span>
              <label className="flex items-center gap-2">
                <Switch checked={bulk.fine} onCheckedChange={v => setBulk(b => ({ ...b, fine: v }))} />
                {bulk.fine ? tx('Yoqilgan') : tx('O‘chirilgan')}
              </label>
              <div className="flex items-center gap-1">
                <Input className="h-9 w-20 rounded-lg" type="number" min={0} max={100} value={bulk.percent} onChange={e => setBulk(b => ({ ...b, percent: e.target.value }))} />
                <span>%</span>
              </div>
              <Button size="sm" className="rounded-lg" disabled={bulkSaving} onClick={applyBulk}>
                {tx('Tanlanganlarga qo‘llash')}
              </Button>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="w-10 px-3 py-2">
                    <Checkbox
                      checked={allSelected}
                      onCheckedChange={v => setSelected(v ? new Set(filtered.map(r => r.id)) : new Set())}
                    />
                  </th>
                  <th className="px-3 py-2 text-left font-medium">{tx('Xodim')}</th>
                  <th className="px-3 py-2 text-left font-medium">{tx('Vazifa jarimasi')}</th>
                  <th className="px-3 py-2 text-left font-medium">{tx('Foiz')}</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">{tx('Xodim topilmadi')}</td>
                  </tr>
                )}
                {filtered.map(u => {
                  const d = drafts[u.id] || toDraft(u)
                  return (
                    <tr key={u.id}>
                      <td className="px-3 py-2">
                        <Checkbox
                          checked={selected.has(u.id)}
                          onCheckedChange={v => {
                            const next = new Set(selected)
                            v ? next.add(u.id) : next.delete(u.id)
                            setSelected(next)
                          }}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <p className="font-medium">{u.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {roleLabel(u.role)}
                          {u.branch_id ? ` · ${branchName(u.branch_id)}` : ''}
                        </p>
                      </td>
                      <td className="px-3 py-2">
                        <label className="flex items-center gap-2">
                          <Switch checked={d.fine} onCheckedChange={v => setDrafts(s => ({ ...s, [u.id]: { ...d, fine: v } }))} />
                          <span className={d.fine ? 'text-red-600' : 'text-muted-foreground'}>{d.fine ? tx('Yoqilgan') : tx('O‘chirilgan')}</span>
                        </label>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1">
                          <Input
                            className="h-9 w-20 rounded-lg"
                            type="number"
                            min={0}
                            max={100}
                            value={d.percent}
                            disabled={!d.fine}
                            onChange={e => setDrafts(s => ({ ...s, [u.id]: { ...d, percent: e.target.value } }))}
                          />
                          <span>%</span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <Button size="sm" className="rounded-lg" disabled={!isDirty(u) || savingId === u.id} onClick={() => save(u)}>
                          <Save className="mr-1 h-3.5 w-3.5" /> {tx('Saqlash')}
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
