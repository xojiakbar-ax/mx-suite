'use client'

import { useEffect, useState, useMemo } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { createClient, clearStaleSession } from '@/lib/supabase/client'
import { useStore } from '@/lib/store'
import { Sidebar } from '@/components/dashboard/sidebar'
import { MobileSidebar } from '@/components/dashboard/mobile-sidebar'
import { Header } from '@/components/dashboard/header'
import { CheckInBanner } from '@/components/dashboard/check-in-banner'
import { CameraCheckIn } from '@/components/dashboard/camera-check-in'
import { cn } from '@/lib/utils'
import { useAccess } from '@/lib/access-store'
import { moduleForPath } from '@/lib/permissions'
import { AccessDenied } from '@/components/access/access-denied'
import { isTabAuthed } from '@/lib/tab-session'

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const access = useAccess()
  const supabase = useMemo(() => createClient(), [])
  const [checkInOpen, setCheckInOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<any>(null)
  const [mounted, setMounted] = useState(false) // 🔥 FIX

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)

  const { todayCheckIn, user: storeUser, isHydrated, isCheckInLoaded } = useStore()
  const { restoreCheckInState, setUser: setStoreUser } = useStore()
  useEffect(() => {
    setMounted(true) // 🔥 SSR → CSR fix

    const init = async () => {
      try {
        const { data, error } = await supabase.auth.getSession()

        // 🧹 yaroqsiz (eskirgan) sessiya — tozalab login'ga
        if (error) {
          await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
          clearStaleSession()
          router.replace('/auth/login')
          return
        }

        // 🔥 session yo‘q bo‘lsa faqat redirect
        if (!data.session) {
          router.replace('/auth/login')
          return
        }

        // 🔐 havola yangi tab / brauzerda ochilgan — parolni qayta so'raymiz
        // (boshqa tablardagi sessiya buzilmaydi)
        if (!isTabAuthed(data.session.user.id)) {
          const next = window.location.pathname + window.location.search
          router.replace('/auth/login?next=' + encodeURIComponent(next))
          return
        }

        setUser(data.session.user)
        // 🔐 rol, ruxsatlar va filiallarni yuklash
        await access.load()
      } catch (e) {
        console.error(e)
      } finally {
        setLoading(false)
      }
    }

    init()
  }, [supabase, router])
  // 🔄 store'dagi user bazadagi profil bilan mos bo'lsin (boshqa akkaunt / rol o'zgargan bo'lsa)
  useEffect(() => {
    const p = access.profile
    if (!p) return
    if (!storeUser || storeUser.id !== p.id || storeUser.role !== p.role || storeUser.name !== p.name) {
      setStoreUser({
        ...(storeUser && storeUser.id === p.id ? storeUser : {}),
        id: p.id,
        name: p.name,
        role: p.role as any,
        phone: storeUser?.id === p.id ? storeUser.phone : '',
        email: p.email || undefined,
      })
    }
  }, [access.profile?.id, access.profile?.role, access.profile?.name])

  // 🏢 filial almashtirilganda xodimlar ro'yxatini yangilash
  useEffect(() => {
    if (!access.loaded) return
    useStore.getState().fetchEmployees()
  }, [access.loaded, access.activeBranchId])

  useEffect(() => {
    if (storeUser) {
      restoreCheckInState()
    }
  }, [storeUser?.id])
  useEffect(() => {
    if (
      storeUser &&
      storeUser.role !== 'director' &&
      isCheckInLoaded && // 🔥 ENG MUHIM
      !todayCheckIn
    ) {
      setCheckInOpen(true)
    }
  }, [storeUser, todayCheckIn, isCheckInLoaded])
  // 🔥 hydration fix
  if (!mounted) return null

  // ⏳ loading
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        Yuklanmoqda...
      </div>
    )
  }

  // ❌ auth yo‘q
  if (!user) return null
  if (!isHydrated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        Yuklanmoqda...
      </div>
    )
  }
  // 🔐 SAHIFA RUXSATI
  const currentModule = moduleForPath(pathname || '')
  const denied = access.loaded && !!currentModule && !access.can(currentModule.key, 'view')


  // ✅ NORMAL DASHBOARD
  return (
    <div className="min-h-screen bg-background">
      <div className="hidden lg:block">
        <Sidebar
          collapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
        />
      </div>

      <MobileSidebar
        open={mobileSidebarOpen}
        onClose={() => setMobileSidebarOpen(false)}
      />

      <div
        className={cn(
          'transition-all duration-300',
          sidebarCollapsed ? 'lg:pl-20' : 'lg:pl-64'
        )}
      >
        <Header onMenuClick={() => setMobileSidebarOpen(true)} />

        <main className="p-4 lg:p-6">
          <CheckInBanner />
          {!access.loaded ? (
            <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
              Yuklanmoqda...
            </div>
          ) : denied ? (
            <AccessDenied />
          ) : (
            children
          )}
          <CameraCheckIn
            isOpen={checkInOpen}
            onClose={() => setCheckInOpen(false)}
          />
        </main>
      </div>
    </div>
  )
}