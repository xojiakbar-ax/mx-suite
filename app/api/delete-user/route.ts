import { NextResponse } from 'next/server'
import { getAdminClient, getCaller, requirePermission, errorResponse, HttpError, UUID_RE } from '@/lib/supabase/admin'
import { isSuperAdminRole } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  try {
    const caller = await getCaller(req)
    requirePermission(caller, 'users', 'manage')

    const { userId } = await req.json()
    if (!UUID_RE.test(String(userId || ''))) throw new HttpError(400, 'User ID noto‘g‘ri')
    if (userId === caller.id) throw new HttpError(400, 'O‘zingizni o‘chira olmaysiz')

    const admin = getAdminClient()
    const { data: target } = await admin.from('profiles').select('id, role, branch_id').eq('id', userId).maybeSingle()

    if (target && !caller.isSuperAdmin) {
      if (isSuperAdminRole(target.role)) throw new HttpError(403, 'Direktor/CTO ni o‘chirib bo‘lmaydi')
      if (caller.branchId && target.branch_id && String(target.branch_id) !== caller.branchId) {
        throw new HttpError(403, 'Boshqa filial xodimini o‘chira olmaysiz')
      }
    }

    // Eslatma: check-in tarixi auth.users ga CASCADE bilan bog'langan bo'lsa birga o'chadi.
    const { error } = await admin.auth.admin.deleteUser(userId)
    if (error) throw new HttpError(400, error.message)
    await admin.from('profiles').delete().eq('id', userId)

    return NextResponse.json({ success: true })
  } catch (e) {
    return errorResponse(e)
  }
}
