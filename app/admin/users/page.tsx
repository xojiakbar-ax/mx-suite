'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Plus, Pencil, Trash2, Search, ShieldCheck, UserCog, Building2, Ban, CheckCircle2, KeyRound } from 'lucide-react'
import { api } from '@/lib/api-client'
import { useAccess } from '@/lib/access-store'
import { PasswordResetRequests } from '@/components/access/password-reset-requests'
import { isSuperAdminRole, resolvePermissions } from '@/lib/permissions'
import { PermissionMatrix } from '@/components/access/permission-matrix'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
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

type User = {
  id: string
  name: string
  email: string
  role: string
  phone?: string | null
  branch_id?: string | null
  is_active?: boolean | null
  custom_permissions?: string[] | null
  created_at?: string
}

const emptyCreate = { name: '', email: '', phone: '', password: '', role: 'administrator', branch_id: '' }

export default function AdminUsersPage() {
  useLang()
  const access = useAccess()
  const { isSuperAdmin, roles, branches, branchFilter, roleLabel, branchName, can, profile } = access
  const canManage = can('users', 'manage')

  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')

  const [createOpen, setCreateOpen] = useState(false)
  const [createForm, setCreateForm] = useState(emptyCreate)
  const [editing, setEditing] = useState<User | null>(null)
  const [editForm, setEditForm] = useState({ name: '', phone: '', role: '', branch_id: '', password: '', is_active: true })
  const [permUser, setPermUser] = useState<User | null>(null)
  const [permCustom, setPermCustom] = useState(false)
  const [permValue, setPermValue] = useState<string[]>([])
  const [toDelete, setToDelete] = useState<User | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setUsers(await api<User[]>(`/api/users${branchFilter ? `?branch=${branchFilter}` : ''}`))
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setLoading(false)
    }
  }, [branchFilter])

  useEffect(() => {
    load()
  }, [load])

  const assignableRoles = useMemo(
    () => roles.filter(r => isSuperAdmin || !isSuperAdminRole(r.key)),
    [roles, isSuperAdmin]
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return users.filter(u => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false
      if (statusFilter === 'active' && u.is_active === false) return false
      if (statusFilter === 'blocked' && u.is_active !== false) return false
      if (!q) return true
      return [u.name, u.email, u.phone, roleLabel(u.role), branchName(u.branch_id)]
        .filter(Boolean)
        .some(v => String(v).toLowerCase().includes(q))
    })
  }, [users, search, roleFilter, statusFilter, roleLabel, branchName])

  const stats = useMemo(
    () => ({
      total: users.length,
      active: users.filter(u => u.is_active !== false).length,
      blocked: users.filter(u => u.is_active === false).length,
      custom: users.filter(u => Array.isArray(u.custom_permissions)).length,
    }),
    [users]
  )

  // ---------- CREATE ----------
  const openCreate = () => {
    setCreateForm({
      ...emptyCreate,
      branch_id: branchFilter || profile?.branch_id || branches.find(b => b.is_main)?.id || '',
    })
    setCreateOpen(true)
  }

  const handleCreate = async () => {
    setBusy(true)
    try {
      await api('/api/create-user', { method: 'POST', body: { ...createForm, branch_id: createForm.branch_id || null } })
      toast.success(tx("Foydalanuvchi yaratildi"))
      setCreateOpen(false)
      load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  // ---------- UPDATE ----------
  const openEdit = (u: User) => {
    setEditing(u)
    setEditForm({
      name: u.name || '',
      phone: u.phone || '',
      role: u.role,
      branch_id: u.branch_id != null ? String(u.branch_id) : '',
      password: '',
      is_active: u.is_active !== false,
    })
  }

  const handleUpdate = async () => {
    if (!editing) return
    setBusy(true)
    try {
      const body: Record<string, unknown> = {
        userId: editing.id,
        name: editForm.name,
        phone: editForm.phone,
        role: editForm.role,
      }
      if (editForm.password) body.password = editForm.password
      if (isSuperAdmin) body.branch_id = editForm.branch_id || null
      if ((editing.is_active !== false) !== editForm.is_active) body.is_active = editForm.is_active
      await api('/api/update-user', { method: 'POST', body })
      toast.success(tx("Saqlandi"))
      setEditing(null)
      load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  const toggleActive = async (u: User) => {
    try {
      await api('/api/update-user', { method: 'POST', body: { userId: u.id, is_active: u.is_active === false } })
      setUsers(prev => prev.map(x => (x.id === u.id ? { ...x, is_active: u.is_active === false } : x)))
      toast.success(u.is_active === false ? tx("Akkaunt faollashtirildi") : tx("Akkaunt bloklandi"))
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  // ---------- PERMISSIONS ----------
  const openPerms = (u: User) => {
    const rolePerms = roles.find(r => r.key === u.role)?.permissions || []
    const custom = Array.isArray(u.custom_permissions)
    setPermUser(u)
    setPermCustom(custom)
    setPermValue(resolvePermissions(u.role, rolePerms, custom ? u.custom_permissions : null))
  }

  const savePerms = async () => {
    if (!permUser) return
    setBusy(true)
    try {
      await api('/api/users/permissions', {
        method: 'POST',
        body: { userId: permUser.id, permissions: permCustom ? permValue : null },
      })
      toast.success(tx("Ruxsatlar saqlandi"))
      setPermUser(null)
      load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  // ---------- DELETE ----------
  const handleDelete = async () => {
    if (!toDelete) return
    try {
      await api('/api/delete-user', { method: 'POST', body: { userId: toDelete.id } })
      setUsers(prev => prev.filter(u => u.id !== toDelete.id))
      toast.success(tx("Foydalanuvchi o‘chirildi"))
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setToDelete(null)
    }
  }

  const initials = (name?: string) => (name || '?').trim().charAt(0).toUpperCase()

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold">{tx("Foydalanuvchilar")}</h1>
          <p className="text-sm text-muted-foreground">
            {branchFilter ? `${branchName(branchFilter)} xodimlari` : tx("Barcha filiallar xodimlari")} {tx("— akkaunt, rol va ruxsatlar")}
          </p>
        </div>
        {canManage && (
          <Button onClick={openCreate} className="rounded-xl">
            <Plus className="mr-2 h-4 w-4" /> {tx("Yangi foydalanuvchi")}
          </Button>
        )}
      </div>

      {/* 🔑 Parolni unutganlar — faqat Direktor/CTO */}
      {isSuperAdmin && <PasswordResetRequests />}

      {/* Statistika */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: tx("Jami"), value: stats.total, icon: UserCog, color: 'text-primary bg-primary/10' },
          { label: tx("Faol"), value: stats.active, icon: CheckCircle2, color: 'text-green-600 bg-green-500/10' },
          { label: tx("Bloklangan"), value: stats.blocked, icon: Ban, color: 'text-red-600 bg-red-500/10' },
          { label: tx("Shaxsiy ruxsatli"), value: stats.custom, icon: KeyRound, color: 'text-purple-600 bg-purple-500/10' },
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

      {/* Filtrlar */}
      <Card className="rounded-2xl">
        <CardContent className="flex flex-col gap-3 p-4 md:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={tx("Ism, email, telefon yoki rol bo‘yicha qidirish...")}
              className="pl-9 rounded-xl"
            />
          </div>
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger className="md:w-52 rounded-xl"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tx("Barcha rollar")}</SelectItem>
              {roles.map(r => <SelectItem key={r.key} value={r.key}>{r.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="md:w-40 rounded-xl"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tx("Hammasi")}</SelectItem>
              <SelectItem value="active">{tx("Faol")}</SelectItem>
              <SelectItem value="blocked">{tx("Bloklangan")}</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Ro'yxat */}
      <Card className="rounded-2xl overflow-hidden">
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left">
              <tr>
                <th className="px-4 py-3 font-medium">{tx("Foydalanuvchi")}</th>
                <th className="px-4 py-3 font-medium">{tx("Rol")}</th>
                <th className="px-4 py-3 font-medium">{tx("Filial")}</th>
                <th className="px-4 py-3 font-medium">{tx("Holat")}</th>
                <th className="px-4 py-3 text-right font-medium">{tx("Amallar")}</th>
              </tr>
            </thead>
            <tbody>
              {loading &&
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="border-t">
                    <td colSpan={5} className="px-4 py-3"><Skeleton className="h-10" /></td>
                  </tr>
                ))}
              {!loading && filtered.length === 0 && (
                <tr><td colSpan={5} className="py-12 text-center text-muted-foreground">{tx("Foydalanuvchi topilmadi")}</td></tr>
              )}
              {!loading &&
                filtered.map(u => {
                  const sup = isSuperAdminRole(u.role)
                  const editable = canManage && (isSuperAdmin || !sup)
                  return (
                    <tr key={u.id} className="border-t hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">
                            {initials(u.name)}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium">{u.name}{u.id === profile?.id && <span className="ml-1 text-xs text-muted-foreground">{tx("(siz)")}</span>}</p>
                            <p className="text-xs text-muted-foreground">{u.email}{u.phone ? ` · ${u.phone}` : ''}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge variant={sup ? 'default' : 'secondary'}>{roleLabel(u.role)}</Badge>
                          {Array.isArray(u.custom_permissions) && <Badge variant="outline" className="text-purple-600">{tx("shaxsiy ruxsat")}</Badge>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                          <Building2 className="h-3.5 w-3.5" /> {branchName(u.branch_id)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {u.is_active === false ? <Badge variant="destructive">{tx("Bloklangan")}</Badge> : <Badge variant="outline" className="text-green-600">{tx("Faol")}</Badge>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1">
                          {isSuperAdmin && !sup && (
                            <Button size="icon" variant="ghost" title={tx("Ruxsatlar")} onClick={() => openPerms(u)}>
                              <ShieldCheck className="h-4 w-4" />
                            </Button>
                          )}
                          {editable && (
                            <>
                              <Button size="icon" variant="ghost" title={tx("Tahrirlash")} onClick={() => openEdit(u)}>
                                <Pencil className="h-4 w-4" />
                              </Button>
                              {u.id !== profile?.id && (
                                <>
                                  <Button size="icon" variant="ghost" title={u.is_active === false ? tx("Faollashtirish") : tx("Bloklash")} onClick={() => toggleActive(u)}>
                                    {u.is_active === false ? <CheckCircle2 className="h-4 w-4 text-green-600" /> : <Ban className="h-4 w-4 text-orange-600" />}
                                  </Button>
                                  <Button size="icon" variant="ghost" title={tx("O‘chirish")} onClick={() => setToDelete(u)}>
                                    <Trash2 className="h-4 w-4 text-destructive" />
                                  </Button>
                                </>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
            </tbody>
          </table>
        </div>

        {/* Mobil */}
        <div className="space-y-3 p-3 md:hidden">
          {!loading && filtered.length === 0 && <p className="py-8 text-center text-muted-foreground">{tx("Foydalanuvchi topilmadi")}</p>}
          {filtered.map(u => {
            const sup = isSuperAdminRole(u.role)
            const editable = canManage && (isSuperAdmin || !sup)
            return (
              <div key={u.id} className="rounded-xl border p-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">{initials(u.name)}</div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{u.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                  </div>
                  {u.is_active === false && <Badge variant="destructive">{tx("Blok")}</Badge>}
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  <Badge variant="secondary">{roleLabel(u.role)}</Badge>
                  <Badge variant="outline">{branchName(u.branch_id)}</Badge>
                </div>
                <div className="mt-3 flex gap-2">
                  {isSuperAdmin && !sup && <Button size="sm" variant="outline" onClick={() => openPerms(u)}>{tx("Ruxsatlar")}</Button>}
                  {editable && <Button size="sm" variant="outline" onClick={() => openEdit(u)}>{tx("Tahrirlash")}</Button>}
                  {editable && u.id !== profile?.id && (
                    <Button size="sm" variant="outline" className="text-destructive" onClick={() => setToDelete(u)}>{tx("O‘chirish")}</Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </Card>

      {/* CREATE */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{tx("Yangi foydalanuvchi")}</DialogTitle>
            <DialogDescription>{tx("Akkaunt yaratiladi va xodim tanlangan filialga biriktiriladi.")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5 md:col-span-2">
              <Label>{tx("Ism familiya *")}</Label>
              <Input value={createForm.name} onChange={e => setCreateForm({ ...createForm, name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>{tx("Email *")}</Label>
              <Input type="email" value={createForm.email} onChange={e => setCreateForm({ ...createForm, email: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>{tx("Telefon")}</Label>
              <Input value={createForm.phone} onChange={e => setCreateForm({ ...createForm, phone: e.target.value })} placeholder="+998" />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label>{tx("Parol * (kamida 6 belgi)")}</Label>
              <Input type="password" value={createForm.password} onChange={e => setCreateForm({ ...createForm, password: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>{tx("Rol")}</Label>
              <Select value={createForm.role} onValueChange={v => setCreateForm({ ...createForm, role: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {assignableRoles.map(r => <SelectItem key={r.key} value={r.key}>{r.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{tx("Filial")}</Label>
              {isSuperAdmin && branches.length > 0 ? (
                <Select value={createForm.branch_id} onValueChange={v => setCreateForm({ ...createForm, branch_id: v })}>
                  <SelectTrigger><SelectValue placeholder={tx("Tanlang")} /></SelectTrigger>
                  <SelectContent>
                    {branches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              ) : (
                <Input disabled value={branchName(profile?.branch_id)} />
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>{tx("Bekor qilish")}</Button>
            <Button onClick={handleCreate} disabled={busy}>{busy ? tx("Yaratilmoqda...") : tx("Yaratish")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* EDIT */}
      <Dialog open={!!editing} onOpenChange={o => !o && setEditing(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{tx("Tahrirlash")}</DialogTitle>
            <DialogDescription>{editing?.email}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5 md:col-span-2">
              <Label>{tx("Ism familiya")}</Label>
              <Input value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>{tx("Telefon")}</Label>
              <Input value={editForm.phone} onChange={e => setEditForm({ ...editForm, phone: e.target.value })} />
            </div>
            {/* parolni faqat Direktor/CTO o'zgartiradi */}
            {isSuperAdmin && (
            <div className="space-y-1.5">
              <Label>{tx("Yangi parol")}</Label>
              <Input type="password" placeholder={tx("o‘zgartirmaslik uchun bo‘sh")} value={editForm.password} onChange={e => setEditForm({ ...editForm, password: e.target.value })} />
            </div>
            )}
            <div className="space-y-1.5">
              <Label>{tx("Rol")}</Label>
              <Select value={editForm.role} onValueChange={v => setEditForm({ ...editForm, role: v })} disabled={editing?.id === profile?.id}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {assignableRoles.map(r => <SelectItem key={r.key} value={r.key}>{r.name}</SelectItem>)}
                  {editing && !assignableRoles.some(r => r.key === editing.role) && (
                    <SelectItem value={editing.role}>{roleLabel(editing.role)}</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{tx("Filial")}</Label>
              {isSuperAdmin && branches.length > 0 ? (
                <Select value={editForm.branch_id} onValueChange={v => setEditForm({ ...editForm, branch_id: v })}>
                  <SelectTrigger><SelectValue placeholder={tx("Tanlang")} /></SelectTrigger>
                  <SelectContent>
                    {branches.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              ) : (
                <Input disabled value={branchName(editing?.branch_id)} />
              )}
            </div>
            {editing?.id !== profile?.id && (
              <div className="flex items-center justify-between rounded-xl border p-3 md:col-span-2">
                <div>
                  <p className="text-sm font-medium">{tx("Akkaunt faol")}</p>
                  <p className="text-xs text-muted-foreground">{tx("O‘chirilsa tizimga kira olmaydi, lekin davomat tarixi saqlanadi")}</p>
                </div>
                <Switch checked={editForm.is_active} onCheckedChange={v => setEditForm({ ...editForm, is_active: v })} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>{tx("Bekor qilish")}</Button>
            <Button onClick={handleUpdate} disabled={busy}>{busy ? tx("Saqlanmoqda...") : tx("Saqlash")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PERMISSIONS */}
      <Dialog open={!!permUser} onOpenChange={o => !o && setPermUser(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{permUser?.name} {tx("— ruxsatlar")}</DialogTitle>
            <DialogDescription>
              {tx("Standart holatda “")}{roleLabel(permUser?.role)}{tx("” roli ruxsatlari ishlaydi. Shaxsiy ruxsat yoqilsa, faqat shu foydalanuvchi uchun alohida belgilanadi.")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-between rounded-xl border p-3">
            <div>
              <p className="text-sm font-medium">{tx("Shaxsiy ruxsatlar")}</p>
              <p className="text-xs text-muted-foreground">{tx("O‘chirilsa — rol ruxsatlariga qaytadi")}</p>
            </div>
            <Switch
              checked={permCustom}
              onCheckedChange={v => {
                setPermCustom(v)
                if (!v && permUser) {
                  setPermValue(resolvePermissions(permUser.role, roles.find(r => r.key === permUser.role)?.permissions || [], null))
                }
              }}
            />
          </div>
          <PermissionMatrix value={permValue} onChange={setPermValue} disabled={!permCustom} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPermUser(null)}>{tx("Bekor qilish")}</Button>
            <Button onClick={savePerms} disabled={busy}>{tx("Saqlash")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* DELETE */}
      <AlertDialog open={!!toDelete} onOpenChange={o => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{toDelete?.name} {tx("ni o‘chirasizmi?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {tx("Akkaunt butunlay o‘chiriladi va unga bog‘liq davomat tarixi ham o‘chishi mumkin. Tarixni saqlab qolish uchun o‘rniga “Bloklash” tugmasidan foydalaning.")}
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
