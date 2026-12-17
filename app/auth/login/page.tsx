'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { useStore } from '@/lib/store'
import { useAccessStore } from '@/lib/access-store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card } from '@/components/ui/card'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { GraduationCap, Mail, Lock, AlertCircle, Eye, EyeOff } from 'lucide-react'
import { tx, uiLocale, useLang } from '@/lib/i18n'
import { markTabAuthed, clearTabAuth, safeNext } from '@/lib/tab-session'

export default function LoginPage() {
  useLang()
  const router = useRouter()
  const supabase = createClient()

  const setUser = useStore((state) => state.setUser) // 🔥 MUHIM
  const logout = useStore((state) => state.logout)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      // 🧹 eski sessiya qoldig'ini tozalash (Invalid Refresh Token xatosi chiqmasligi uchun)
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
      clearTabAuth()

      // 🔐 LOGIN
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (authError) {
        setError(tx("Email yoki parol noto‘g‘ri"))
        setLoading(false)
        return
      }

      if (!data.user) {
        setError(tx("User topilmadi"))
        setLoading(false)
        return
      }

      const userId = data.user.id

      // 👤 PROFILE OLISH
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single()

      if (profileError || !profile) {
        setError(tx("Role topilmadi. Admin bilan bog‘laning."))
        setLoading(false)
        return
      }

      // 🔥 1. eski userni tozalaymiz
      logout()
      useAccessStore.getState().reset()

      if (profile.is_active === false) {
        await supabase.auth.signOut()
        setError(tx("Akkauntingiz bloklangan. Admin bilan bog‘laning."))
        setLoading(false)
        return
      }

      // 🔥 2. yangi user qo‘yamiz
      setUser({
        id: profile.id,
        name: profile.name,
        role: profile.role,
        phone: profile.phone || '',
      })
      useStore.getState().restoreCheckInState()

      // 🔐 shu tab uchun kirish tasdiqlandi
      markTabAuthed(userId)

      // 🚀 havola orqali kelgan bo'lsa — o'sha sahifaga, aks holda dashboardga
      router.replace(safeNext(new URLSearchParams(window.location.search).get('next')))

    } catch (err) {
      console.error(err)
      setError(tx("Xatolik yuz berdi"))
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary/5 to-primary/10 p-4">
      <Card className="w-full max-w-md shadow-lg">
        <div className="p-8">

          <div className="flex items-center justify-center gap-2 mb-8">
            <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center">
              <GraduationCap className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-2xl font-bold">MX SUITE</h1>
          </div>

          <p className="text-center text-muted-foreground mb-8">
            {tx("Management System")}
          </p>

          {error && (
            <Alert className="mb-6 border-destructive/50 bg-destructive/10">
              <AlertCircle className="w-4 h-4 text-destructive" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleLogin} className="space-y-4">

            <div>
              <label className="text-sm font-medium">{tx("Email")}</label>
              <div className="relative mt-2">
                <Mail className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={loading}
                  className="pl-10"
                />
              </div>
            </div>

            <div>
              <label className="text-sm font-medium">{tx("Parol")}</label>
              <div className="relative mt-2">
                <Lock className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={loading}
                  className="pl-10 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-3"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <Button type="submit" disabled={loading} className="w-full">
              {loading ? tx("Kirmoqda...") : tx("Kirish")}
            </Button>

            <div className="text-center">
              <Link href="/auth/forgot-password" className="text-sm text-primary hover:underline">
                {tx("Parolni unutdingizmi?")}
              </Link>
            </div>

          </form>
        </div>
      </Card>
    </div>
  )
}