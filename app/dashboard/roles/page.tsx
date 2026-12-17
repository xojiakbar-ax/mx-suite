'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ShieldCheck, Plus, Trash2, Lock, Users, Save, Crown, Search, Copy, AlertTriangle, ExternalLink, RotateCcw } from 'lucide-react'
import { api } from '@/lib/api-client'
import { useAccess } from '@/lib/access-store'
import { isSuperAdminRole, slugifyRoleKey, DEFAULT_ROLE_LABELS } from '@/lib/permissions'
import { useT, useRoleLabel } from '@/lib/i18n'
import { AccessDenied } from '@/components/access/access-denied'
import { PermissionMatrix } from '@/components/access/permission-matrix'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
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
import { cn } from '@/lib/utils'

interface RoleUser {
  id: string
  name: string
  email: string | null
}

interface Role {
  key: string
  name: string
  description: string | null
  permissions: string[]
  is_system: boolean
  users_count: number
  users?: RoleUser[]
}

const BASE_PERMS = ['dashboard.view', 'about.view']
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
const sameSet = (a: string[], b: string[]) => [...a].sort().join('|') === [...b].sort().join('|')

export default function RolesPage() {
  const { t } = useT()
  const roleLabel = useRoleLabel()
  const { isSuperAdmin, reloadMeta } = useAccess()

  const [roles, setRoles] = useState<Role[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState('')
  const [selectedKey, setSelectedKey] = useState('')
  const [draft, setDraft] = useState<{ name: string; description: string; permissions: string[] }>({ name: '', description: '', permissions: [] })
  const [saving, setSaving] = useState(false)

  const [createOpen, setCreateOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [newRole, setNewRole] = useState<{ name: string; description: string; copyFrom: string; permissions: string[] }>({
    name: '',
    description: '',
    copyFrom: 'none',
    permissions: BASE_PERMS,
  })

  const [toDelete, setToDelete] = useState<Role | null>(null)
  const [deleting, setDeleting] = useState(false)

  /** Tizim rollari uchun tarjima qilingan nom, yangi rollar uchun bazadagi nom */
  const displayName = useCallback(
    (r: Role) => (r.is_system && r.name === (DEFAULT_ROLE_LABELS as Record<string, string>)[r.key] ? roleLabel(r.key) : r.name),
    [roleLabel]
  )

  const load = useCallback(async (keepKey?: string) => {
    setLoading(true)
    setLoadError('')
    try {
      const data = await api<Role[]>('/api/roles')
      const list = Array.isArray(data) ? data : []
      setRoles(list)
      setSelectedKey(prev => {
        const want = keepKey || prev
        if (want && list.some(r => r.key === want)) return want
        return list.find(r => !isSuperAdminRole(r.key))?.key || list[0]?.key || ''
      })
    } catch (e: any) {
      setLoadError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (isSuperAdmin) load()
  }, [isSuperAdmin, load])

  const selected = useMemo(() => roles.find(r => r.key === selectedKey) || null, [roles, selectedKey])

  useEffect(() => {
    if (selected) setDraft({ name: selected.name, description: selected.description || '', permissions: selected.permissions || [] })
  }, [selected])

  const filtered = useMemo(() => {
    const q = norm(query)
    if (!q) return roles
    return roles.filter(r => norm(`${displayName(r)} ${r.name} ${r.key} ${r.description || ''}`).includes(q))
  }, [roles, query, displayName])

  const dirty =
    !!selected &&
    (draft.name.trim() !== selected.name ||
      draft.description.trim() !== (selected.description || '') ||
      !sameSet(draft.permissions, selected.permissions || []))

  // Sahifadan saqlamay chiqib ketishdan ogohlantirish
  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  if (!isSuperAdmin) return <AccessDenied message={t('denied.roles')} />

  const nameTaken = (name: string, exceptKey?: string) => {
    const n = norm(name)
    return roles.some(r => r.key !== exceptKey && (norm(r.name) === n || norm(displayName(r)) === n))
  }

  const selectRole = (key: string) => {
    if (key === selectedKey) return
    if (dirty && !window.confirm(t('roles.unsaved') + '. ' + t('roles.discard_q'))) return
    setSelectedKey(key)
  }

  const save = async () => {
    if (!selected) return
    const name = draft.name.trim()
    if (name.length < 2) return toast.error(t('roles.name_required'))
    if (nameTaken(name, selected.key)) return toast.error(t('roles.name_taken'))
    setSaving(true)
    try {
      await api('/api/roles', {
        method: 'PATCH',
        body: { key: selected.key, name, description: draft.description.trim(), permissions: draft.permissions },
      })
      toast.success(t('roles.saved'))
      await Promise.all([load(selected.key), reloadMeta()])
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  const openCreate = (from?: Role) => {
    setNewRole(
      from
        ? {
            name: `${displayName(from)} ${t('roles.copy_suffix')}`,
            description: from.description || '',
            copyFrom: from.key,
            permissions: isSuperAdminRole(from.key) ? BASE_PERMS : from.permissions || [],
          }
        : { name: '', description: '', copyFrom: 'none', permissions: BASE_PERMS }
    )
    setCreateOpen(true)
  }

  const onCopyFromChange = (key: string) => {
    const src = roles.find(r => r.key === key)
    setNewRole(n => ({ ...n, copyFrom: key, permissions: src && !isSuperAdminRole(src.key) ? src.permissions || [] : BASE_PERMS }))
  }

  const create = async () => {
    const name = newRole.name.trim()
    if (name.length < 2) return toast.error(t('roles.name_required'))
    if (nameTaken(name)) return toast.error(t('roles.name_taken'))
    setCreating(true)
    try {
      const created = await api<Role>('/api/roles', {
        method: 'POST',
        body: { name, description: newRole.description.trim(), permissions: newRole.permissions },
      })
      toast.success(t('roles.created'))
      setCreateOpen(false)
      setQuery('')
      await Promise.all([load(created.key), reloadMeta()])
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setCreating(false)
    }
  }

  const askDelete = (r: Role) => {
    if (r.users_count > 0) return toast.error(t('roles.delete_blocked', { n: r.users_count }))
    setToDelete(r)
  }

  const remove = async () => {
    if (!toDelete) return
    setDeleting(true)
    try {
      await api(`/api/roles?key=${encodeURIComponent(toDelete.key)}`, { method: 'DELETE' })
      toast.success(t('roles.deleted'))
      setToDelete(null)
      setSelectedKey('')
      await Promise.all([load(), reloadMeta()])
    } catch (e: any) {
      toast.error(e.message)
      setToDelete(null)
    } finally {
      setDeleting(false)
    }
  }

  const previewKey = slugifyRoleKey(newRole.name) || 'role_…'
  const selectedIsSuper = !!selected && isSuperAdminRole(selected.key)

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold">{t('roles.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('roles.subtitle')}</p>
        </div>
        <Button onClick={() => openCreate()} className="rounded-xl" disabled={!!loadError}>
          <Plus className="mr-2 h-4 w-4" /> {t('roles.new')}
        </Button>
      </div>

      {loadError && (
        <Card className="rounded-2xl border-destructive/40 bg-destructive/5">
          <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
            <AlertTriangle className="h-6 w-6 flex-shrink-0 text-destructive" />
            <div className="flex-1 text-sm">
              <p className="font-medium">{loadError}</p>
              <p className="mt-1 text-muted-foreground">{t('roles.setup_needed')}</p>
            </div>
            <Button variant="outline" className="rounded-xl" onClick={() => load()}>
              <RotateCcw className="mr-2 h-4 w-4" /> {t('roles.retry')}
            </Button>
          </CardContent>
        </Card>
      )}

      {!loadError && (
        <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
          {/* Rollar ro'yxati */}
          <Card className="h-fit rounded-2xl">
            <CardContent className="space-y-2 p-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={e => setQuery(e.target.value)} placeholder={t('roles.search')} className="rounded-xl pl-9" />
              </div>
              {loading && roles.length === 0 && Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}
              {!loading && filtered.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{t('roles.empty')}</p>}
              <div className="space-y-1.5">
                {filtered.map(r => {
                  const sup = isSuperAdminRole(r.key)
                  const active = selectedKey === r.key
                  return (
                    <button
                      key={r.key}
                      onClick={() => selectRole(r.key)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition',
                        active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'
                      )}
                    >
                      <div
                        className={cn(
                          'flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg',
                          active ? 'bg-white/20' : 'bg-primary/10 text-primary'
                        )}
                      >
                        {sup ? <Crown className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{displayName(r)}</p>
                        <p className={cn('truncate text-xs', active ? 'text-primary-foreground/80' : 'text-muted-foreground')}>
                          {t('roles.users_count', { n: r.users_count })} ·{' '}
                          {sup ? t('roles.full_access') : t('roles.perm_count', { n: r.permissions?.length || 0 })}
                        </p>
                      </div>
                      {r.is_system ? (
                        <Lock className="h-3.5 w-3.5 opacity-60" />
                      ) : (
                        <Badge variant={active ? 'secondary' : 'outline'} className="text-[10px]">
                          {t('roles.custom')}
                        </Badge>
                      )}
                    </button>
                  )
                })}
              </div>
            </CardContent>
          </Card>

          {/* Tanlangan rol */}
          {selected ? (
            <div className="space-y-6">
              <Card className="rounded-2xl">
                <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <CardTitle className="flex flex-wrap items-center gap-2">
                      {displayName(selected)}
                      {selected.is_system ? (
                        <Badge variant="secondary">{t('roles.system')}</Badge>
                      ) : (
                        <Badge variant="outline">{t('roles.custom')}</Badge>
                      )}
                      {dirty && (
                        <Badge className="bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-400">{t('roles.unsaved')}</Badge>
                      )}
                    </CardTitle>
                    <CardDescription className="mt-1 flex flex-wrap items-center gap-2">
                      <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{selected.key}</code>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" /> {t('roles.users_count', { n: selected.users_count })}
                      </span>
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" className="rounded-xl" onClick={() => openCreate(selected)}>
                      <Copy className="mr-1 h-4 w-4" /> {t('roles.duplicate')}
                    </Button>
                    {!selected.is_system && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-xl text-destructive hover:text-destructive"
                        onClick={() => askDelete(selected)}
                      >
                        <Trash2 className="mr-1 h-4 w-4" /> {t('common.delete')}
                      </Button>
                    )}
                  </div>
                </CardHeader>

                <CardContent className="space-y-5">
                  {selectedIsSuper ? (
                    <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
                      <p className="font-medium">{t('roles.super_title')}</p>
                      <p className="mt-1 text-muted-foreground">{t('roles.super_text')}</p>
                    </div>
                  ) : (
                    <>
                      <div className="grid gap-4 md:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label>{t('roles.name')}</Label>
                          <Input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} maxLength={60} />
                        </div>
                        <div className="space-y-1.5">
                          <Label>{t('roles.description')}</Label>
                          <Input
                            value={draft.description}
                            onChange={e => setDraft({ ...draft, description: e.target.value })}
                            placeholder={t('roles.description_ph')}
                            maxLength={200}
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
                            {t('common.cancel')}
                          </Button>
                        )}
                        <Button onClick={save} disabled={!dirty || saving} className="rounded-xl">
                          <Save className="mr-2 h-4 w-4" /> {saving ? t('common.saving') : t('common.save')}
                        </Button>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>

              {/* Shu roldagi xodimlar */}
              <Card className="rounded-2xl">
                <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Users className="h-4 w-4" /> {t('roles.users_in_role')}
                    <Badge variant="secondary">{selected.users_count}</Badge>
                  </CardTitle>
                  <Button asChild variant="outline" size="sm" className="rounded-xl">
                    <Link href="/admin/users">
                      {t('roles.go_users')} <ExternalLink className="ml-1 h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </CardHeader>
                <CardContent>
                  {(selected.users || []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t('roles.no_users')}</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {(selected.users || []).map(u => (
                        <div key={u.id} className="flex items-center gap-2 rounded-xl border px-3 py-1.5">
                          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                            {(u.name || '?').charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium leading-tight">{u.name}</p>
                            {u.email && <p className="truncate text-xs leading-tight text-muted-foreground">{u.email}</p>}
                          </div>
                        </div>
                      ))}
                      {selected.users_count > (selected.users || []).length && (
                        <span className="self-center text-xs text-muted-foreground">+{selected.users_count - (selected.users || []).length}</span>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          ) : (
            !loading && (
              <Card className="rounded-2xl">
                <CardContent className="py-16 text-center text-sm text-muted-foreground">{t('roles.empty')}</CardContent>
              </Card>
            )
          )}
        </div>
      )}

      {/* Yangi rol */}
      <Dialog open={createOpen} onOpenChange={o => !creating && setCreateOpen(o)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('roles.create_title')}</DialogTitle>
            <DialogDescription>{t('roles.create_desc')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{t('roles.name')} *</Label>
                <Input
                  autoFocus
                  value={newRole.name}
                  maxLength={60}
                  onChange={e => setNewRole({ ...newRole, name: e.target.value })}
                  placeholder={t('roles.name_ph')}
                  onKeyDown={e => e.key === 'Enter' && create()}
                />
                <p className="text-xs text-muted-foreground">
                  {t('roles.key')}: <code className="rounded bg-muted px-1">{previewKey}</code>
                </p>
                {newRole.name.trim() && nameTaken(newRole.name) && <p className="text-xs text-destructive">{t('roles.name_taken')}</p>}
              </div>
              <div className="space-y-1.5">
                <Label>{t('roles.copy_from')}</Label>
                <Select value={newRole.copyFrom} onValueChange={onCopyFromChange}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t('roles.copy_none')}</SelectItem>
                    {roles
                      .filter(r => !isSuperAdminRole(r.key))
                      .map(r => (
                        <SelectItem key={r.key} value={r.key}>
                          {displayName(r)}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>{t('roles.description')}</Label>
              <Textarea
                value={newRole.description}
                maxLength={200}
                onChange={e => setNewRole({ ...newRole, description: e.target.value })}
                placeholder={t('roles.description_ph')}
                rows={2}
              />
            </div>
            <PermissionMatrix value={newRole.permissions} onChange={p => setNewRole({ ...newRole, permissions: p })} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>
              {t('common.cancel')}
            </Button>
            <Button onClick={create} disabled={creating || newRole.name.trim().length < 2}>
              <Plus className="mr-1 h-4 w-4" /> {creating ? t('common.saving') : t('common.create')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toDelete} onOpenChange={o => !o && !deleting && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('roles.delete_q', { name: toDelete ? displayName(toDelete) : '' })}</AlertDialogTitle>
            <AlertDialogDescription>{t('roles.delete_desc')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={e => {
                e.preventDefault()
                remove()
              }}
              disabled={deleting}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
