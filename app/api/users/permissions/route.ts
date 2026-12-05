import { NextResponse } from 'next/server'
import { getAdminClient, getCaller, requireSuperAdmin, errorResponse, HttpError, UUID_RE } from '@/lib/supabase/admin'
import { sanitizePermissions, isSuperAdminRole } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

// POST — foydalanuvchiga shaxsiy ruxsat berish
// body: { userId, permissions: string[] | null }  (null = rol ruxsatlariga qaytish)
export async function POST(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const { userId, permissions } = await req.json()
    if (!UUID_RE.test(String(userId || ''))) throw new HttpError(400, 'User ID noto‘g‘ri')

    const admin = getAdminClient()
    const { data: target } = await admin.from('profiles').select('id, role').eq('id', userId).maybeSingle()
    if (!target) throw new HttpError(404, 'Foydalanuvchi topilmadi')
    if (isSuperAdminRole(target.role)) throw new HttpError(400, 'Direktor va CTO har doim to‘liq ruxsatga ega')

    const value = permissions === null ? null : sanitizePermissions(permissions)
    const { error } = await admin.from('profiles').update({ custom_permissions: value }).eq('id', userId)
    if (error) throw new HttpError(400, error.message)
    return NextResponse.json({ success: true, permissions: value })
  } catch (e) {
    return errorResponse(e)
  }
}
