import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  // Kalitlar sozlanmagan bo'lsa — server himoyasini o'tkazib yuboramiz (sahifa ichidagi tekshiruv ishlaydi),
  // aks holda hamma sahifa 500 xato berardi
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return supabaseResponse
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          )
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          )
        },
      },
    },
  )

  // sessiya cookie'si umuman yo'q bo'lsa — Supabase'ga so'rov yubormasdan login'ga
  const hasAuthCookie = request.cookies.getAll().some(c => c.name.startsWith('sb-') && c.name.includes('auth-token'))
  let user = null
  if (hasAuthCookie) {
    try {
      const { data, error } = await supabase.auth.getUser()
      // Supabase vaqtincha javob bermasa — foydalanuvchini chiqarib yubormaymiz
      const st = Number((error as any)?.status) || 0
      if (error && !(st >= 400 && st < 500) && !/session|jwt|token/i.test(error.message || '')) return supabaseResponse
      user = data.user
    } catch {
      // tarmoq xatosi — klient tomonidagi tekshiruvga qoldiramiz
      return supabaseResponse
    }
  }

  // Redirect to login if accessing dashboard without auth
  const path = request.nextUrl.pathname
  if ((path.startsWith('/dashboard') || path.startsWith('/admin')) && !user) {
    const url = request.nextUrl.clone()
    url.pathname = '/auth/login'
    url.search = ''
    url.searchParams.set('next', path + request.nextUrl.search)
    return NextResponse.redirect(url)
  }

  // Redirect to dashboard if already logged in and accessing login page
  if (request.nextUrl.pathname === '/' && user) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}
