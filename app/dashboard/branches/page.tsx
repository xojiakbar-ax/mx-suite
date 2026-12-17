'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Building2, Plus, Pencil, Trash2, MapPin, Phone, Clock, Users, UserCheck, AlarmClock, Star } from 'lucide-react'
import { api } from '@/lib/api-client'
import { useAccess } from '@/lib/access-store'
import { AccessDenied } from '@/components/access/access-denied'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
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
import { tx, uiLocale, useLang } from '@/lib/i18n'

interface BranchWithStats {
  id: string
  name: string
  address: string | null
  phone: string | null
  work_start_time: string | null
  late_grace_minutes: number | null
  is_active: boolean
  is_main: boolean
  stats: { employees: number; presentToday: number; lateToday: number }
}

const emptyForm = { id: '', name: '', address: '', phone: '', work_start_time: '08:00', late_grace_minutes: '0' }

export default function BranchesPage() {
  useLang()
  const { isSuperAdmin, reloadMeta, setActiveBranch } = useAccess()
  const [branches, setBranches] = useState<BranchWithStats[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [toDelete, setToDelete] = useState<BranchWithStats | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setBranches(await api<BranchWithStats[]>('/api/branches'))
      setError('')
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (isSuperAdmin) load()
  }, [isSuperAdmin, load])

  if (!isSuperAdmin) return <AccessDenied message={tx("Filiallarni faqat Direktor va CTO boshqaradi.")} />

  const openCreate = () => {
    setForm(emptyForm)
    setDialogOpen(true)
  }

  const openEdit = (b: BranchWithStats) => {
    setForm({
      id: b.id,
      name: b.name,
      address: b.address || '',
      phone: b.phone || '',
      work_start_time: (b.work_start_time || '08:00').slice(0, 5),
      late_grace_minutes: String(b.late_grace_minutes ?? 0),
    })
    setDialogOpen(true)
  }

  const save = async () => {
    if (!form.name.trim()) return toast.error(tx("Filial nomini kiriting"))
    setSaving(true)
    try {
      const body = {
        ...(form.id ? { id: form.id } : {}),
        name: form.name,
        address: form.address,
        phone: form.phone,
        work_start_time: form.work_start_time,
        late_grace_minutes: Number(form.late_grace_minutes || 0),
      }
      await api('/api/branches', { method: form.id ? 'PATCH' : 'POST', body })
      toast.success(form.id ? tx("Filial yangilandi") : tx("Yangi filial qo‘shildi"))
      setDialogOpen(false)
      await Promise.all([load(), reloadMeta()])
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (b: BranchWithStats) => {
    try {
      await api('/api/branches', { method: 'PATCH', body: { id: b.id, is_active: !b.is_active } })
      setBranches(prev => prev.map(x => (x.id === b.id ? { ...x, is_active: !b.is_active } : x)))
      reloadMeta()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const confirmDelete = async () => {
    if (!toDelete) return
    try {
      await api(`/api/branches?id=${toDelete.id}`, { method: 'DELETE' })
      toast.success(tx("Filial o‘chirildi"))
      setToDelete(null)
      await Promise.all([load(), reloadMeta()])
    } catch (e: any) {
      toast.error(e.message)
      setToDelete(null)
    }
  }

  const totals = branches.reduce(
    (acc, b) => ({
      employees: acc.employees + b.stats.employees,
      present: acc.present + b.stats.presentToday,
      late: acc.late + b.stats.lateToday,
    }),
    { employees: 0, present: 0, late: 0 }
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold">{tx("Filiallar")}</h1>
          <p className="text-sm text-muted-foreground">
            {tx("Har bir filialning xodimlari, davomati va sotuvlari alohida yuritiladi")}
          </p>
        </div>
        <Button onClick={openCreate} className="rounded-xl">
          <Plus className="mr-2 h-4 w-4" /> {tx("Yangi filial")}
        </Button>
      </div>

      {error && (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="p-4 text-sm text-destructive">
            {error}. Supabase’da <code>scripts/006_branches_roles_permissions.sql</code> {tx("migratsiyasi ishga tushirilganini tekshiring.")}
          </CardContent>
        </Card>
      )}

      {/* Umumiy statistika */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: tx("Filiallar"), value: branches.length, icon: Building2, color: 'text-primary bg-primary/10' },
          { label: tx("Jami xodimlar"), value: totals.employees, icon: Users, color: 'text-blue-600 bg-blue-500/10' },
          { label: tx("Bugun keldi"), value: totals.present, icon: UserCheck, color: 'text-green-600 bg-green-500/10' },
          { label: tx("Bugun kech qoldi"), value: totals.late, icon: AlarmClock, color: 'text-orange-600 bg-orange-500/10' },
        ].map(s => (
          <Card key={s.label} className="rounded-2xl">
            <CardContent className="flex items-center gap-4 p-5">
              <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${s.color}`}>
                <s.icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{s.label}</p>
                <p className="text-2xl font-bold">{loading ? '—' : s.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filiallar ro'yxati */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {loading &&
          Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-56 rounded-2xl" />)}

        {!loading &&
          branches.map(b => (
            <Card key={b.id} className={`rounded-2xl transition hover:shadow-md ${!b.is_active ? 'opacity-60' : ''}`}>
              <CardContent className="space-y-4 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl bg-primary/10">
                      <Building2 className="h-5 w-5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate font-semibold">{b.name}</h3>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {b.is_main && (
                          <Badge variant="secondary" className="gap-1">
                            <Star className="h-3 w-3" /> {tx("Asosiy")}
                          </Badge>
                        )}
                        <Badge variant={b.is_active ? 'outline' : 'destructive'}>
                          {b.is_active ? tx("Faol") : tx("Nofaol")}
                        </Badge>
                      </div>
                    </div>
                  </div>
                  <Switch checked={b.is_active} onCheckedChange={() => toggleActive(b)} title={tx("Faol / nofaol")} />
                </div>

                <div className="space-y-1.5 text-sm text-muted-foreground">
                  {b.address && (
                    <p className="flex items-center gap-2"><MapPin className="h-4 w-4" /> {b.address}</p>
                  )}
                  {b.phone && (
                    <p className="flex items-center gap-2"><Phone className="h-4 w-4" /> {b.phone}</p>
                  )}
                  <p className="flex items-center gap-2">
                    <Clock className="h-4 w-4" /> {tx("Ish boshlanishi:")} {(b.work_start_time || '08:00').slice(0, 5)}
                    {b.late_grace_minutes ? ' ' + tx("(+{v0} daq.)", { v0: b.late_grace_minutes }) : ''}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/50 p-3 text-center">
                  <div>
                    <p className="text-lg font-bold">{b.stats.employees}</p>
                    <p className="text-xs text-muted-foreground">{tx("Xodim")}</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold text-green-600">{b.stats.presentToday}</p>
                    <p className="text-xs text-muted-foreground">{tx("Keldi")}</p>
                  </div>
                  <div>
                    <p className="text-lg font-bold text-orange-600">{b.stats.lateToday}</p>
                    <p className="text-xs text-muted-foreground">{tx("Kech")}</p>
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button variant="outline" size="sm" className="flex-1 rounded-xl" onClick={() => setActiveBranch(b.id)}>
                    {tx("Tanlash")}
                  </Button>
                  <Button variant="outline" size="sm" className="rounded-xl" onClick={() => openEdit(b)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  {!b.is_main && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-xl text-destructive hover:text-destructive"
                      onClick={() => setToDelete(b)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
      </div>

      {/* Yaratish / tahrirlash */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{form.id ? tx("Filialni tahrirlash") : tx("Yangi filial")}</DialogTitle>
            <DialogDescription>
              {tx("Ish boshlanish vaqtidan keyin kelgan xodim “kech qoldi” deb belgilanadi.")}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4">
            <div className="space-y-1.5">
              <Label>{tx("Filial nomi *")}</Label>
              <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder={tx("Chilonzor filiali")} />
            </div>
            <div className="space-y-1.5">
              <Label>{tx("Manzil")}</Label>
              <Input value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} placeholder={tx("Toshkent, Chilonzor 9-kvartal")} />
            </div>
            <div className="space-y-1.5">
              <Label>{tx("Telefon")}</Label>
              <Input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="+998 90 123 45 67" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>{tx("Ish boshlanishi")}</Label>
                <Input type="time" value={form.work_start_time} onChange={e => setForm({ ...form, work_start_time: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>{tx("Kechikish muhlati (daq.)")}</Label>
                <Input
                  type="number"
                  min={0}
                  max={180}
                  value={form.late_grace_minutes}
                  onChange={e => setForm({ ...form, late_grace_minutes: e.target.value })}
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>{tx("Bekor qilish")}</Button>
            <Button onClick={save} disabled={saving}>{saving ? tx("Saqlanmoqda...") : tx("Saqlash")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toDelete} onOpenChange={o => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>“{toDelete?.name}{tx("” filialini o‘chirasizmi?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tx("Filialda xodim bo‘lsa o‘chirilmaydi. Xodimlarni saqlab qolish uchun filialni “nofaol” qilish tavsiya etiladi.")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tx("Bekor qilish")}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-white hover:bg-destructive/90">
              {tx("O‘chirish")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
