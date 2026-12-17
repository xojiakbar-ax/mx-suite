'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Globe, Palette, Sun, Moon, Monitor, Bell, BellRing, User, LogOut, Check, Info, RotateCcw, ChevronRight,
} from 'lucide-react'
import { useStore } from '@/lib/store'
import { useAccessStore } from '@/lib/access-store'
import { useNotifications } from '@/lib/notifications-client'
import { createClient } from '@/lib/supabase/client'
import { LANGUAGES, useT, translate } from '@/lib/i18n'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'

type Perm = 'granted' | 'denied' | 'default' | 'unsupported'

export default function SettingsPage() {
  const { t } = useT()
  const router = useRouter()
  const language = useStore(s => s.language)
  const setLanguage = useStore(s => s.setLanguage)
  const themeMode = useStore(s => s.themeMode)
  const setThemeMode = useStore(s => s.setThemeMode)
  const notificationsEnabled = useStore(s => s.notificationsEnabled)
  const toggleNotifications = useStore(s => s.toggleNotifications)
  const unread = useNotifications(s => s.unread)
  const markAllRead = useNotifications(s => s.markAllRead)

  const [perm, setPerm] = useState<Perm>('default')
  useEffect(() => {
    setPerm(typeof window !== 'undefined' && 'Notification' in window ? (Notification.permission as Perm) : 'unsupported')
  }, [])

  const saved = (msg?: string) => toast.success(msg || t('settings.saved'), { duration: 1500 })

  const chooseLanguage = (code: (typeof LANGUAGES)[number]['code']) => {
    if (code === language) return
    setLanguage(code)
    // yangi tilda xabar
    toast.success(translate(code, 'settings.saved'), { duration: 1500 })
  }

  const askBrowserPermission = async () => {
    if (perm === 'unsupported') return
    try {
      const res = await Notification.requestPermission()
      setPerm(res as Perm)
      if (res === 'granted') saved()
    } catch {
      setPerm('denied')
    }
  }

  const testNotification = () => {
    toast(t('settings.notif_test_title'), { description: t('settings.notif_test_text') })
    if (perm === 'granted') {
      try {
        new Notification(t('settings.notif_test_title'), { body: t('settings.notif_test_text'), icon: '/logo.png' })
      } catch {
        // ignore
      }
    }
  }

  const logout = async () => {
    await createClient().auth.signOut()
    useAccessStore.getState().reset()
    router.push('/auth/login')
  }

  const reset = () => {
    setLanguage('uz')
    setThemeMode('light')
    if (!useStore.getState().notificationsEnabled) toggleNotifications()
    toast.success(translate('uz', 'settings.reset_done'))
  }

  const themes = [
    { key: 'light' as const, label: t('settings.theme_light'), icon: Sun },
    { key: 'dark' as const, label: t('settings.theme_dark'), icon: Moon },
    { key: 'system' as const, label: t('settings.theme_system'), icon: Monitor },
  ]

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold">{t('settings.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('settings.subtitle')}</p>
      </div>

      {/* TIL */}
      <Card className="rounded-2xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2"><Globe className="w-5 h-5 text-primary" /> {t('settings.language')}</CardTitle>
          <CardDescription>{t('settings.language_desc')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          {LANGUAGES.map(l => {
            const active = l.code === language
            return (
              <button
                key={l.code}
                type="button"
                onClick={() => chooseLanguage(l.code)}
                className={cn(
                  'relative flex items-center gap-3 rounded-xl border p-4 text-left transition hover:border-primary/60',
                  active && 'border-primary bg-primary/5 ring-1 ring-primary'
                )}
              >
                <span className="text-2xl">{l.flag}</span>
                <span className="flex-1">
                  <span className="block font-medium">{l.label}</span>
                  <span className="text-xs text-muted-foreground">{l.short}</span>
                </span>
                {active && <Check className="w-5 h-5 text-primary" />}
              </button>
            )
          })}
        </CardContent>
      </Card>

      {/* MAVZU */}
      <Card className="rounded-2xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2"><Palette className="w-5 h-5 text-primary" /> {t('settings.theme')}</CardTitle>
          <CardDescription>{t('settings.theme_desc')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 grid-cols-3">
          {themes.map(th => {
            const active = themeMode === th.key
            return (
              <button
                key={th.key}
                type="button"
                onClick={() => { setThemeMode(th.key); saved() }}
                className={cn(
                  'flex flex-col items-center gap-2 rounded-xl border p-4 transition hover:border-primary/60',
                  active && 'border-primary bg-primary/5 ring-1 ring-primary'
                )}
              >
                <div className={cn(
                  'w-full h-14 rounded-lg border flex items-center justify-center',
                  th.key === 'light' && 'bg-white text-slate-700',
                  th.key === 'dark' && 'bg-slate-900 text-slate-100 border-slate-700',
                  th.key === 'system' && 'bg-gradient-to-r from-white to-slate-900 text-slate-500'
                )}>
                  <th.icon className="w-5 h-5" />
                </div>
                <span className={cn('text-sm', active && 'font-semibold')}>{th.label}</span>
              </button>
            )
          })}
        </CardContent>
      </Card>

      {/* BILDIRISHNOMALAR */}
      <Card className="rounded-2xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2"><Bell className="w-5 h-5 text-primary" /> {t('settings.notifications')}</CardTitle>
          <CardDescription>{t('settings.notifications_desc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-1">
          <Row title={t('settings.notif_popup')} desc={t('settings.notif_popup_desc')}>
            <Switch checked={notificationsEnabled} onCheckedChange={() => { toggleNotifications(); saved() }} />
          </Row>
          <Row
            title={t('settings.notif_browser')}
            desc={
              perm === 'denied'
                ? t('settings.notif_browser_denied')
                : perm === 'unsupported'
                  ? t('settings.notif_browser_unsupported')
                  : t('settings.notif_browser_desc')
            }
          >
            {perm === 'granted' ? (
              <span className="inline-flex items-center gap-1 text-sm text-emerald-600"><Check className="w-4 h-4" /> {t('settings.notif_browser_on')}</span>
            ) : (
              <Button size="sm" variant="outline" className="rounded-xl" disabled={perm !== 'default'} onClick={askBrowserPermission}>
                {t('settings.notif_browser_off')}
              </Button>
            )}
          </Row>
          <div className="flex flex-wrap items-center gap-2 pt-3">
            <Button size="sm" variant="outline" className="rounded-xl gap-1.5" onClick={testNotification}>
              <BellRing className="w-4 h-4" /> {t('settings.notif_test')}
            </Button>
            <Button size="sm" variant="ghost" className="rounded-xl" disabled={unread === 0} onClick={() => { markAllRead(); saved() }}>
              {t('settings.mark_all_read')}
            </Button>
            <span className="text-xs text-muted-foreground">{t('settings.unread_count', { n: unread })}</span>
          </div>
        </CardContent>
      </Card>

      {/* HISOB */}
      <Card className="rounded-2xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2"><User className="w-5 h-5 text-primary" /> {t('settings.account')}</CardTitle>
          <CardDescription>{t('settings.account_desc')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Link href="/dashboard/profile" className="flex items-center justify-between rounded-xl border p-3 hover:bg-muted transition">
            <span className="flex items-center gap-2 text-sm font-medium"><User className="w-4 h-4" /> {t('settings.open_profile')}</span>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </Link>
          <Link href="/dashboard/about" className="flex items-center justify-between rounded-xl border p-3 hover:bg-muted transition">
            <span className="flex items-center gap-2 text-sm font-medium"><Info className="w-4 h-4" /> {t('settings.about')}</span>
            <span className="text-xs text-muted-foreground">{t('settings.version')} 1.2</span>
          </Link>
          <div className="flex flex-wrap gap-2 pt-2">
            <Button variant="outline" className="rounded-xl gap-1.5" onClick={reset}>
              <RotateCcw className="w-4 h-4" /> {t('settings.reset')}
            </Button>
            <Button variant="outline" className="rounded-xl gap-1.5 text-destructive hover:text-destructive" onClick={logout}>
              <LogOut className="w-4 h-4" /> {t('settings.logout')}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function Row({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl p-3 hover:bg-muted/50">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{desc}</p>
      </div>
      <div className="flex-shrink-0">{children}</div>
    </div>
  )
}
