import { createBrowserClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'

let guarded = false

/** Brauzerdagi eski/yaroqsiz sessiyani (cookie + localStorage) tozalash */
export function clearStaleSession() {
  if (typeof window === 'undefined') return
  try {
    document.cookie.split(';').forEach(c => {
      const name = c.split('=')[0].trim()
      if (name.startsWith('sb-')) {
        document.cookie = `${name}=; Max-Age=0; path=/`
      }
    })
    Object.keys(localStorage)
      .filter(k => k.startsWith('sb-'))
      .forEach(k => localStorage.removeItem(k))
  } catch {
    // ignore
  }
}

export function isInvalidRefreshTokenError(err: unknown) {
  const msg = String((err as any)?.message || err || '')
  const code = String((err as any)?.code || '')
  return code === 'refresh_token_not_found' || /refresh token/i.test(msg)
}

/**
 * "Invalid Refresh Token: Refresh Token Not Found" — brauzerda boshqa loyiha
 * yoki eskirgan sessiya qolganda chiqadi. Bunday holda sessiyani tozalab,
 * login sahifasiga yuboramiz (sayt "osilib" qolmaydi).
 */
function guard(client: SupabaseClient) {
  if (guarded || typeof window === 'undefined') return
  guarded = true

  client.auth.getSession().then(async ({ error }) => {
    if (error && isInvalidRefreshTokenError(error)) {
      await client.auth.signOut({ scope: 'local' }).catch(() => {})
      clearStaleSession()
      if (!window.location.pathname.startsWith('/auth')) {
        window.location.replace('/auth/login')
      }
    }
  })
}

// Kalitlar build paytida berilmagan bo'lsa (masalan Netlify'da Environment variables
// yozilmay deploy qilinsa) build yiqilmasin: vaqtinchalik qiymat ishlatiladi va konsolda
// aniq xabar chiqadi. Kalitlarni qo'shib qayta deploy qilish kerak bo'ladi.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://missing-env.supabase.co'
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'missing-anon-key'
let warned = false

export const createClient = () => {
  if ((!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) && !warned) {
    warned = true
    console.error(
      '[MX SUITE] NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY berilmagan. ' +
        "Netlify → Site configuration → Environment variables'ga qo'shib, qayta deploy qiling."
    )
  }
  const client = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  guard(client)
  return client
}
