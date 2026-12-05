'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ShieldCheck, Plus, Trash2, Lock, Users, Save, Crown } from 'lucide-react'
import { api } from '@/lib/api-client'
import { useAccess } from '@/lib/access-store'
import { isSuperAdminRole, slugifyRoleKey } from '@/lib/permissions'
import { AccessDenied } from '@/components/access/access-denied'
import { PermissionMatrix } from '@/components/access/permission-matrix'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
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
import { cn } from '@/lib/utils'

interface Role {
  key: string
  name: string
  description: string | null
  permissions: string[]
  is_system: boolean
  users_count: number
}

export default function RolesPage() {
  const { isSuperAdmin, reloadMeta } = useAccess()
  const [roles, setRoles] = useState<Role[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedKey, setSelectedKey] = useState<string>('')
  const [draft, setDraft] = useState<{ name: string; description: string; permissions: string[] }>({ name: '', description: '', permissions: [] })
  const [saving, setSaving] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [newRole, setNewRole] = useState({ name: '', key: '', description: '' })
  const [toDelete, setToDelete] = useState<Role | null>(null)

  const load = useCallback(async (keepKey?: string) => {
    setLoading(true)
    try {
      const data = await api<Role[]>('/api/roles')
      setRoles(data)
      const pick = keepKey && data.find(r => r.key === keepKey) ? keepKey : data.find(r => !isSuperAdminRole(r.key))?.key || data[0]?.key || ''
      setSelectedKey(pick)
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (isSuperAdmin) load()
  }, [isSuperAdmin, load])

  const selected = useMemo(() => roles.find(r => r.key === selectedKey) || null, [roles, selectedKey])

  useEffect(() => {
    if (selected) {
      setDraft({ name: selected.name, description: selected.description || '', permissions: selected.permissions || [] })
    }
  }, [selected])

  if (!isSuperAdmin) return <AccessDenied message="Rollar va ruxsatlarni faqat Direktor va CTO boshqaradi." />

  const dirty =
    !!selected &&
    (draft.name !== selected.name ||
      draft.description !== (selected.description || '') ||
      [...draft.permissions].sort().join() !== [...(selected.permissions || [])].sort().join())

  const save = async () => {
    if (!selected) return
    setSaving(true)
    try {
      await api('/api/roles', { method: 'PATCH', body: { key: selected.key, ...draft } })
      toast.success('Rol saqlandi. Foydalanuvchilar sahifani yangilaganda kuchga kiradi.')
      await Promise.all([load(selected.key), reloadMeta()])
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  const create = async () => {
    if (!newRole.name.trim()) return toast.error('Rol nomini kiriting')
    try {
      const created = await api<Role>('/api/roles', {
        method: 'POST',
        body: {
          name: newRole.name,
          key: newRole.key || slugifyRoleKey(newRole.name),
          description: newRole.description,
          permissions: ['dashboard.view', 'about.view'],
        },
      })
      toast.success('Yangi rol yaratildi — endi ruxsatlarini belgilang')
      setCreateOpen(false)
      setNewRole({ name: '', key: '', description: '' })
      await Promise.all([load(created.key), reloadMeta()])
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const remove = async () => {
    if (!toDelete) return
    try {
      await api(`/api/roles?key=${encodeURIComponent(toDelete.key)}`, { method: 'DELETE' })
      toast.success('Rol o‘chirildi')
      setToDelete(null)
      await Promise.all([load(), reloadMeta()])
    } catch (e: any) {
      toast.error(e.message)
      setToDelete(null)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Rollar va ruxsatlar</h1>
          <p className="text-sm text-muted-foreground">
            Qaysi rol qaysi bo‘limlarni ko‘ra oladi va ishlata oladi — shu yerda belgilanadi
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)} className="rounded-xl">
          <Plus className="mr-2 h-4 w-4" /> Yangi rol
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        {/* Rollar ro'yxati */}
        <Card className="rounded-2xl h-fit">
          <CardContent className="space-y-1.5 p-3">
            {loading && Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}
            {!loading &&
              roles.map(r => {
                const sup = isSuperAdminRole(r.key)
                return (
                  <button
                    key={r.key}
                    onClick={() => setSelectedKey(r.key)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition',
                      selectedKey === r.key ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'
                    )}
                  >
                    <div
                      className={cn(
                        'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg',
                        selectedKey === r.key ? 'bg-white/20' : 'bg-primary/10 text-primary'
                      )}
                    >
                      {sup ? <Crown className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{r.name}</p>
                      <p className={cn('text-xs', selectedKey === r.key ? 'text-primary-foreground/80' : 'text-muted-foreground')}>
                        {r.users_count} ta foydalanuvchi · {sup ? 'to‘liq ruxsat' : `${r.permissions?.length || 0} ruxsat`}
                      </p>
                    </div>
                    {r.is_system && <Lock className="h-3.5 w-3.5 opacity-60" />}
                  </button>
                )
              })}
          </CardContent>
        </Card>

        {/* Tanlangan rol */}
        {selected && (
          <Card className="rounded-2xl">
            <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
              <div>
                <CardTitle className="flex items-center gap-2">
                  {selected.name}
                  {selected.is_system && <Badge variant="secondary">Tizim roli</Badge>}
                </CardTitle>
                <CardDescription className="mt-1 flex items-center gap-2">
                  <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{selected.key}</code>
                  <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> {selected.users_count}</span>
                </CardDescription>
              </div>
              {!selected.is_system && (
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-xl text-destructive hover:text-destructive"
                  onClick={() => setToDelete(selected)}
                >
                  <Trash2 className="mr-1 h-4 w-4" /> O‘chirish
                </Button>
              )}
            </CardHeader>

            <CardContent className="space-y-5">
              {isSuperAdminRole(selected.key) ? (
                <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
                  <p className="font-medium">Direktor va CTO — super admin</p>
                  <p className="mt-1 text-muted-foreground">
                    Ular har doim barcha filiallar va barcha bo‘limlarga to‘liq ruxsatga ega. Bu cheklanmaydi — aks holda tizimni boshqaradigan odam qolmasligi mumkin.
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Rol nomi</Label>
                      <Input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Izoh</Label>
                      <Input
                        value={draft.description}
                        onChange={e => setDraft({ ...draft, description: e.target.value })}
                        placeholder="Masalan: qabul bo‘limi xodimi"
                      />
                    </div>
                  </div>

                  <PermissionMatrix value={draft.permissions} onChange={p => setDraft({ ...draft, permissions: p })} />

                  <div className="flex justify-end gap-2">
                    {dirty && (
                      <Button
                        variant="ghost"
                        onClick={() =>
                          setDraft({ name: selected.name, description: selected.description || '', permissions: selected.permissions || [] })
                        }
                      >
                        Bekor qilish
                      </Button>
                    )}
                    <Button onClick={save} disabled={!dirty || saving} className="rounded-xl">
                      <Save className="mr-2 h-4 w-4" /> {saving ? 'Saqlanmoqda...' : 'Saqlash'}
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Yangi rol */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Yangi rol yaratish</DialogTitle>
            <DialogDescription>Yaratilgandan keyin ruxsatlarini belgilaysiz.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="space-y-1.5">
              <Label>Rol nomi *</Label>
              <Input
                value={newRole.name}
                onChange={e => setNewRole({ ...newRole, name: e.target.value })}
                placeholder="Masalan: Qabul menejeri"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Kalit (ixtiyoriy)</Label>
              <Input
                value={newRole.key}
                onChange={e => setNewRole({ ...newRole, key: slugifyRoleKey(e.target.value) })}
                placeholder={slugifyRoleKey(newRole.name) || 'qabul_menejeri'}
              />
              <p className="text-xs text-muted-foreground">Faqat lotin harflari, raqam va “_”. Keyin o‘zgarmaydi.</p>
            </div>
            <div className="space-y-1.5">
              <Label>Izoh</Label>
              <Textarea value={newRole.description} onChange={e => setNewRole({ ...newRole, description: e.target.value })} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Bekor qilish</Button>
            <Button onClick={create}>Yaratish</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toDelete} onOpenChange={o => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>“{toDelete?.name}” rolini o‘chirasizmi?</AlertDialogTitle>
            <AlertDialogDescription>
              Bu rolda foydalanuvchi bo‘lsa, avval ularning rolini o‘zgartirish kerak.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Bekor qilish</AlertDialogCancel>
            <AlertDialogAction onClick={remove} className="bg-destructive text-white hover:bg-destructive/90">
              O‘chirish
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
