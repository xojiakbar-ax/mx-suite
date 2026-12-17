'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  Camera, Trash2, Loader2, Save, Mail, Phone, Briefcase, Building2, CalendarDays, KeyRound, ShieldCheck, Eye, Pencil, Lock,
} from 'lucide-react'
import { api } from '@/lib/api-client'
import { useAccess } from '@/lib/access-store'
import { useStore } from '@/lib/store'
import { MODULES, hasPermission } from '@/lib/permissions'
import { useT, useRoleLabel, localeOf, tx } from '@/lib/i18n'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { cn } from '@/lib/utils'

interface Me {
  id: string
  name: string
  email: string | null
  phone: string
  role: string
  branch_id: string | null
  avatar_url: string | null
  created_at: string | null
  permissions: string[]
  is_super_admin: boolean
}

const PHONE_RE = /^\+?[0-9\s\-()]{7,20}$/

/** Rasmni kvadrat 400x400 ga keltirish */
function squareImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('read'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('image'))
      img.onload = () => {
        const size = 400
        const side = Math.min(img.width, img.height)
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size)
        resolve(canvas.toDataURL('image/jpeg', 0.85))
      }
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

export default function ProfilePage() {
  const { t, lang } = useT()
  const roleName = useRoleLabel()
  const access = useAccess()
  const setStoreUser = useStore(s => s.setUser)

  const [me, setMe] = useState<Me | null>(null)
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ name: '', phone: '' })
  const [saving, setSaving] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [pw, setPw] = useState({ old: '', next: '', confirm: '' })
  const [pwBusy, setPwBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const load = async () => {
    try {
      const data = await api<Me>('/api/profile')
      setMe(data)
      setForm({ name: data.name || '', phone: data.phone || '' })
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  /** header, menyu va boshqa joylarda ham yangilansin */
  const syncEverywhere = async (patch: Partial<Me>) => {
    setMe(m => (m ? { ...m, ...patch } : m))
    await access.load(true)
    const u = useStore.getState().user
    if (u) setStoreUser({ ...u, ...(patch.name ? { name: patch.name } : {}), ...(patch.phone !== undefined ? { phone: patch.phone } : {}), avatar: patch.avatar_url ?? u.avatar })
  }

  const dirty = !!me && (form.name.trim() !== (me.name || '') || form.phone.trim() !== (me.phone || ''))

  const saveInfo = async () => {
    if (form.name.trim().length < 2) return toast.error(t('profile.name_required'))
    if (form.phone.trim() && !PHONE_RE.test(form.phone.trim())) return toast.error(t('profile.phone_invalid'))
    setSaving(true)
    try {
      const res = await api<{ name: string; phone: string }>('/api/profile', {
        method: 'PATCH',
        body: { name: form.name.trim(), phone: form.phone.trim() },
      })
      await syncEverywhere({ name: res.name, phone: res.phone })
      toast.success(t('profile.saved'))
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSaving(false)
    }
  }

  const onPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !file.type.startsWith('image/')) return
    if (file.size > 15 * 1024 * 1024) return toast.error(t('profile.photo_too_big'))
    setPhotoBusy(true)
    try {
      const dataUrl = await squareImage(file)
      const res = await api<{ avatar_url: string }>('/api/profile', { method: 'PATCH', body: { avatar: dataUrl } })
      await syncEverywhere({ avatar_url: res.avatar_url })
      toast.success(t('profile.photo_saved'))
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setPhotoBusy(false)
    }
  }

  const removePhoto = async () => {
    setConfirmRemove(false)
    setPhotoBusy(true)
    try {
      await api('/api/profile', { method: 'PATCH', body: { remove_avatar: true } })
      await syncEverywhere({ avatar_url: null })
      toast.success(t('profile.photo_removed'))
    } catch (err: any) {
      toast.error(err.message)
    } finally {
      setPhotoBusy(false)
    }
  }

  const changePassword = async () => {
    if (pw.next.length < 6) return toast.error(t('profile.password_short'))
    if (pw.next !== pw.confirm) return toast.error(t('profile.password_mismatch'))
    if (pw.next === pw.old) return toast.error(t('profile.password_same'))
    setPwBusy(true)
    try {
      await api('/api/profile', { method: 'PATCH', body: { old_password: pw.old, new_password: pw.next } })
      setPw({ old: '', next: '', confirm: '' })
      toast.success(t('profile.password_changed'))
    } catch (e: any) {
      toast.error(/joriy parol/i.test(e.message) ? t('profile.password_wrong') : e.message)
    } finally {
      setPwBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center gap-2 text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" /> {t('common.loading')}
      </div>
    )
  }
  if (!me) return null

  const initials = (me.name || '?').split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase()
  const modules = MODULES.filter(m => !m.superOnly && !m.hideInNav)

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold">{t('profile.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('profile.subtitle')}</p>
      </div>

      {/* KARTA */}
      <Card className="rounded-3xl overflow-hidden">
        <div className="h-24 bg-gradient-to-r from-primary/30 via-primary/15 to-transparent" />
        <CardContent className="-mt-12 flex flex-col gap-5 sm:flex-row sm:items-end">
          <div className="relative w-28 h-28 flex-shrink-0">
            {me.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={me.avatar_url} alt="" className="w-28 h-28 rounded-full object-cover border-4 border-card shadow-md" />
            ) : (
              <div className="w-28 h-28 rounded-full bg-primary text-primary-foreground border-4 border-card shadow-md flex items-center justify-center text-3xl font-bold">
                {initials}
              </div>
            )}
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={photoBusy}
              title={t('profile.photo_change')}
              className="absolute bottom-1 right-1 w-9 h-9 rounded-full bg-background border shadow flex items-center justify-center hover:bg-muted"
            >
              {photoBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPhoto} />
          </div>
          <div className="flex-1 min-w-0 pb-1">
            <h2 className="text-2xl font-bold truncate">{me.name}</h2>
            <p className="text-muted-foreground">{roleName(me.role)}</p>
          </div>
          {me.avatar_url && (
            <Button variant="ghost" size="sm" className="rounded-xl text-destructive gap-1.5 self-start sm:self-end" disabled={photoBusy} onClick={() => setConfirmRemove(true)}>
              <Trash2 className="w-4 h-4" /> {t('profile.photo_remove')}
            </Button>
          )}
        </CardContent>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 pt-0">
          <Info icon={Mail} label={t('profile.email')} value={me.email || '—'} />
          <Info icon={Briefcase} label={t('profile.role')} value={roleName(me.role)} />
          <Info icon={Building2} label={t('profile.branch')} value={access.branchName(me.branch_id)} />
          <Info
            icon={CalendarDays}
            label={t('profile.since')}
            value={me.created_at ? new Date(me.created_at).toLocaleDateString(localeOf(lang), { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}
          />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* SHAXSIY MA'LUMOTLAR */}
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base">{t('profile.personal')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label>{t('profile.name')}</Label>
              <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="rounded-xl" maxLength={80} />
            </div>
            <div className="space-y-1.5">
              <Label>{t('profile.phone')}</Label>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  value={form.phone}
                  onChange={e => setForm({ ...form, phone: e.target.value })}
                  placeholder="+998 90 123 45 67"
                  className="rounded-xl pl-9"
                  inputMode="tel"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>{t('profile.email')}</Label>
              <Input value={me.email || ''} disabled className="rounded-xl" />
              <p className="text-xs text-muted-foreground">{t('profile.email_hint')}</p>
            </div>
            <div className="flex justify-end gap-2">
              {dirty && (
                <Button variant="ghost" className="rounded-xl" onClick={() => setForm({ name: me.name || '', phone: me.phone || '' })}>
                  {t('common.cancel')}
                </Button>
              )}
              <Button className="rounded-xl gap-1.5" disabled={!dirty || saving} onClick={saveInfo}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {saving ? t('common.saving') : t('common.save')}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* XAVFSIZLIK */}
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><KeyRound className="w-4 h-4 text-primary" /> {t('profile.security')}</CardTitle>
            <CardDescription>{t('profile.security_desc')}</CardDescription>
          </CardHeader>
          {!access.isSuperAdmin ? (
          <CardContent className="space-y-3 text-sm">
            <div className="flex gap-3 rounded-xl border border-amber-300/60 bg-amber-50 p-4 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-medium">{tx('Parolni faqat Direktor yoki CTO o‘zgartira oladi')}</p>
                <p>{tx('Parolingizni unutgan bo‘lsangiz — login sahifasidagi «Parolni unutdingizmi?» orqali so‘rov yuboring. Direktor yoki CTO tasdiqlagach, sizga yangi parol beriladi.')}</p>
              </div>
            </div>
          </CardContent>
          ) : (
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label>{t('profile.old_password')}</Label>
              <Input type="password" autoComplete="current-password" value={pw.old} onChange={e => setPw({ ...pw, old: e.target.value })} className="rounded-xl" />
            </div>
            <div className="space-y-1.5">
              <Label>{t('profile.new_password')}</Label>
              <Input type="password" autoComplete="new-password" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} className="rounded-xl" />
              {pw.next && pw.next.length < 6 && <p className="text-xs text-red-500">{t('profile.password_short')}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>{t('profile.confirm_password')}</Label>
              <Input type="password" autoComplete="new-password" value={pw.confirm} onChange={e => setPw({ ...pw, confirm: e.target.value })} className="rounded-xl" />
              {pw.confirm && pw.confirm !== pw.next && <p className="text-xs text-red-500">{t('profile.password_mismatch')}</p>}
            </div>
            <div className="flex justify-end">
              <Button className="rounded-xl gap-1.5" disabled={pwBusy || !pw.old || pw.next.length < 6 || pw.next !== pw.confirm} onClick={changePassword}>
                {pwBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                {t('profile.change_password')}
              </Button>
            </div>
          </CardContent>
          )}
        </Card>
      </div>

      {/* RUXSATLAR */}
      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-primary" /> {t('profile.permissions')}</CardTitle>
          <CardDescription>{me.is_super_admin ? t('profile.full_access') : t('profile.permissions_desc')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map(m => {
            const view = hasPermission(me.permissions, m.key, 'view')
            const manage = hasPermission(me.permissions, m.key, 'manage')
            return (
              <div key={m.key} className={cn('flex items-center justify-between gap-2 rounded-xl border p-3', !view && 'opacity-45')}>
                <span className="text-sm font-medium truncate">{t(`nav.${m.key}`)}</span>
                <span className="flex gap-1 flex-shrink-0">
                  {view && <span className="inline-flex items-center gap-1 rounded-lg bg-blue-500/10 text-blue-600 px-2 py-0.5 text-xs"><Eye className="w-3 h-3" />{t('profile.can_view')}</span>}
                  {manage && <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/10 text-emerald-600 px-2 py-0.5 text-xs"><Pencil className="w-3 h-3" />{t('profile.can_manage')}</span>}
                  {!view && <Lock className="w-3.5 h-3.5 text-muted-foreground" />}
                </span>
              </div>
            )
          })}
        </CardContent>
      </Card>

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('profile.photo_remove_confirm')}</AlertDialogTitle>
            <AlertDialogDescription />
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={removePhoto} className="bg-destructive text-white hover:bg-destructive/90">
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function Info({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/50 p-3 min-w-0">
      <p className="text-xs text-muted-foreground flex items-center gap-1.5"><Icon className="w-3.5 h-3.5" /> {label}</p>
      <p className="text-sm font-medium truncate" title={value}>{value}</p>
    </div>
  )
}
