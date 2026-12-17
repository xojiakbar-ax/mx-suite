import { NextResponse } from 'next/server'
import { getAdminClient, getCaller, requirePermission, errorResponse, HttpError, UUID_RE, ID_RE } from '@/lib/supabase/admin'
import { isSuperAdminRole } from '@/lib/permissions'
import { setUserPassword } from '@/lib/password-server'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const caller = await getCaller(req)
    requirePermission(caller, 'users', 'manage')

    const body = await req.json()
    const userId = String(body.userId || '')
    if (!UUID_RE.test(userId)) throw new HttpError(400, 'User ID noto‘g‘ri')

    const admin = getAdminClient()
    const { data: target } = await admin.from('profiles').select('*').eq('id', userId).maybeSingle()
    if (!target) throw new HttpError(404, 'Foydalanuvchi topilmadi')

    if (!caller.isSuperAdmin) {
      if (isSuperAdminRole(target.role)) throw new HttpError(403, 'Direktor/CTO ni tahrirlash mumkin emas')
      if (caller.branchId && target.branch_id && String(target.branch_id) !== caller.branchId) {
        throw new HttpError(403, 'Boshqa filial xodimini tahrirlay olmaysiz')
      }
    }

    const update: Record<string, unknown> = {}
    if (typeof body.name === 'string' && body.name.trim()) update.name = body.name.trim()
    if (typeof body.phone === 'string') update.phone = body.phone.trim() || null

    if (typeof body.role === 'string' && body.role && body.role !== target.role) {
      if (isSuperAdminRole(body.role) && !caller.isSuperAdmin) {
        throw new HttpError(403, 'Direktor/CTO rolini faqat Direktor/CTO bera oladi')
      }
      if (userId === caller.id) throw new HttpError(400, 'O‘z rolingizni o‘zgartira olmaysiz')
      const { data: roleRow, error: roleErr } = await admin.from('roles').select('key').eq('key', body.role).maybeSingle()
      if (!roleErr && !roleRow) throw new HttpError(400, 'Bunday rol mavjud emas')
      update.role = body.role
    }

    if (body.branch_id !== undefined && caller.isSuperAdmin) {
      if (body.branch_id && !ID_RE.test(String(body.branch_id))) throw new HttpError(400, 'Filial noto‘g‘ri')
      update.branch_id = body.branch_id || null
    }

    if (body.is_active !== undefined) {
      if (userId === caller.id) throw new HttpError(400, 'O‘zingizni bloklay olmaysiz')
      update.is_active = !!body.is_active
    }

    if (body.password) {
      // 🔐 parolni faqat Direktor va CTO o'zgartiradi
      if (!caller.isSuperAdmin) throw new HttpError(403, "Parolni faqat Direktor yoki CTO o'zgartira oladi")
      if (String(body.password).length < 6) throw new HttpError(400, 'Parol kamida 6 ta belgi')
      const { error } = await setUserPassword(admin, userId, String(body.password))
      if (error) throw new HttpError(400, error.message)
    }

    if (Object.keys(update).length) {
      const { error } = await admin.from('profiles').update(update).eq('id', userId)
      if (error) throw new HttpError(400, error.message)

      // Maosh jadvalidagi yozuvni ham sinxronlash
      const empUpdate: Record<string, unknown> = {}
      if (update.name) empUpdate.name = update.name
      if (update.role) empUpdate.role = update.role
      if (update.branch_id !== undefined) empUpdate.branch_id = update.branch_id
      if (Object.keys(empUpdate).length) {
        await admin.from('employees').update(empUpdate).eq('profile_id', userId)
      }
    }

    return NextResponse.json({ success: true })
  } catch (e) {
    return errorResponse(e)
  }
}
