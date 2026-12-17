'use client'

import { clearTabAuth } from '@/lib/tab-session'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useUserProfile } from '@/hooks/use-user-profile'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Sun, Moon, Globe, Menu, LogOut, User, Settings, Check } from 'lucide-react'
import { useEffect } from 'react'
import Link from 'next/link'
import { useAccess, useAccessStore } from '@/lib/access-store'
import { BranchSwitcher } from '@/components/access/branch-switcher'
import { NotificationBell } from '@/components/dashboard/notification-bell'
import { useStore } from '@/lib/store'
import { LANGUAGES, useRoleLabel, useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'

interface HeaderProps {
  onMenuClick: () => void
}

/** Til va mavzuni sahifaga qo'llash (html lang, "Qurilma bo'yicha" mavzu) */
function usePreferencesSync() {
  const language = useStore(s => s.language)
  const themeMode = useStore(s => s.themeMode)
  const darkMode = useStore(s => s.darkMode)

  useEffect(() => {
    document.documentElement.lang = language || 'uz'
  }, [language])

  useEffect(() => {
    if (themeMode === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)')
      const apply = () => useStore.getState().setThemeMode('system')
      apply()
      mq.addEventListener?.('change', apply)
      return () => mq.removeEventListener?.('change', apply)
    }
    document.documentElement.classList.toggle('dark', !!darkMode)
  }, [themeMode, darkMode])
}

export function Header({ onMenuClick }: HeaderProps) {
  usePreferencesSync()
  const router = useRouter()
  const supabase = createClient()
  const { profile: fallbackProfile, loading } = useUserProfile()
  const { profile: accessProfile } = useAccess()
  const roleName = useRoleLabel()
  const { t } = useT()

  const language = useStore(s => s.language)
  const setLanguage = useStore(s => s.setLanguage)
  const darkMode = useStore(s => s.darkMode)
  const setThemeMode = useStore(s => s.setThemeMode)

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut()
      clearTabAuth()
      useAccessStore.getState().reset()
      router.push('/auth/login')
    } catch (err) {
      console.error('[v0] Logout error:', err)
    }
  }

  if (loading && !accessProfile) {
    return (
      <header className="h-16 bg-card border-b border-border flex items-center justify-between px-4 lg:px-6">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={onMenuClick} className="lg:hidden rounded-xl">
            <Menu className="w-5 h-5" />
          </Button>
        </div>
      </header>
    )
  }

  // profil sahifasida o'zgarsa darhol yangilanishi uchun access-store birinchi
  const userName = accessProfile?.name || fallbackProfile?.name || 'User'
  const userRole = accessProfile?.role || fallbackProfile?.role || 'administrator'
  const email = accessProfile?.email || fallbackProfile?.email
  const avatar = accessProfile?.avatar_url || fallbackProfile?.avatar_url
  const current = LANGUAGES.find(l => l.code === language) || LANGUAGES[0]

  return (
    <header className="h-16 bg-card border-b border-border flex items-center justify-between px-4 lg:px-6">
      {/* Left side */}
      <div className="flex items-center gap-4 min-w-0">
        <Button variant="ghost" size="icon" onClick={onMenuClick} className="lg:hidden rounded-xl">
          <Menu className="w-5 h-5" />
        </Button>
        <div className="hidden sm:block min-w-0">
          <h1 className="text-lg font-semibold text-foreground truncate">{t('header.welcome', { name: userName })}</h1>
          <p className="text-sm text-muted-foreground">{roleName(userRole)}</p>
        </div>
      </div>

      {/* Right side */}
      <div className="flex items-center gap-1 sm:gap-2">
        <BranchSwitcher />

        {/* Til */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="rounded-xl gap-1.5 px-2.5" aria-label={t('header.language')}>
              <Globe className="w-5 h-5" />
              <span className="text-xs font-semibold">{current.short}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44 rounded-2xl p-1.5">
            <DropdownMenuLabel className="text-xs text-muted-foreground">{t('header.language')}</DropdownMenuLabel>
            {LANGUAGES.map(l => (
              <DropdownMenuItem
                key={l.code}
                onClick={() => setLanguage(l.code)}
                className={cn('rounded-xl cursor-pointer gap-2', l.code === language && 'font-semibold')}
              >
                <span>{l.flag}</span>
                <span className="flex-1">{l.label}</span>
                {l.code === language && <Check className="w-4 h-4 text-primary" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Mavzu */}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setThemeMode(darkMode ? 'light' : 'dark')}
          className="rounded-xl"
          title={darkMode ? t('header.theme_light') : t('header.theme_dark')}
        >
          {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </Button>

        {/* Bildirishnomalar */}
        <NotificationBell userId={accessProfile?.id || fallbackProfile?.id} />

        {/* Foydalanuvchi */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="rounded-xl gap-2 px-2 sm:px-3">
              {avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatar} alt="" className="w-8 h-8 rounded-full object-cover" />
              ) : (
                <div className="w-8 h-8 bg-primary rounded-full flex items-center justify-center">
                  <span className="text-sm font-semibold text-primary-foreground">{userName.charAt(0).toUpperCase()}</span>
                </div>
              )}
              <span className="hidden sm:inline text-sm font-medium max-w-32 truncate">{userName}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 rounded-2xl p-2">
            <div className="px-3 py-2">
              <p className="font-medium truncate">{userName}</p>
              <p className="text-sm text-muted-foreground truncate">{email}</p>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className="rounded-xl cursor-pointer">
              <Link href="/dashboard/profile">
                <User className="w-4 h-4 mr-2" />
                {t('header.profile')}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="rounded-xl cursor-pointer">
              <Link href="/dashboard/settings">
                <Settings className="w-4 h-4 mr-2" />
                {t('header.settings')}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleLogout} className="rounded-xl cursor-pointer text-destructive focus:text-destructive">
              <LogOut className="w-4 h-4 mr-2" />
              {t('header.logout')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
