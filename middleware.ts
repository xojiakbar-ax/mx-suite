import { type NextRequest } from 'next/server'
import { updateSession } from '@/lib/supabase/middleware'

// 🔐 /dashboard va /admin sahifalari serverda ham himoyalangan:
// sessiya bo'lmasa sahifa umuman ko'rsatilmay login'ga yuboriladi.
export async function middleware(request: NextRequest) {
  return updateSession(request)
}

export const config = {
  matcher: ['/dashboard/:path*', '/admin/:path*'],
}
