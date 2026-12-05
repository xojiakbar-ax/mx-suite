import { NextResponse } from 'next/server'
import { getAdminClient, getCaller, requirePermission, errorResponse, HttpError, ID_RE } from '@/lib/supabase/admin'
import { isSuperAdminRole } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function POST(req: Request) {
  try {
    const caller = await getCaller(req)
    requirePermission(caller, 'users', 'manage')

    const body = await req.json()
    const email = String(body.email || '').trim().toLowerCase()
    const password = String(body.password || '')
    const name = String(body.name || '').trim()
    const phone = String(body.phone || '').trim() || null
    const role = String(body.role || 'administrator')

    if (!name) throw new HttpError(400, 'Ism kiritilmagan')
    if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Email noto‘g‘ri')
    if (password.length < 6) throw new HttpError(400, 'Parol kamida 6 ta belgidan iborat bo‘lsin')

    // Faqat director/cto boshqa director/cto yarata oladi
    if (isSuperAdminRole(role) && !caller.isSuperAdmin) {
      throw new HttpError(403, 'Direktor yoki CTO rolini faqat Direktor/CTO bera oladi')
    }

    const admin = getAdminClient()

    // Rol mavjudligini tekshirish (roles jadvali bo'lsa)
    const { data: roleRow, error: roleErr } = await admin.from('roles').select('key').eq('key', role).maybeSingle()
    if (!roleErr && !roleRow) throw new HttpError(400, 'Bunday rol mavjud emas')

    // Filial: super admin tanlaydi, qolganlar — faqat o'z filiali
    let branchId: string | null = caller.isSuperAdmin ? (body.branch_id || null) : caller.branchId
    if (branchId && !ID_RE.test(String(branchId))) throw new HttpError(400, 'Filial noto‘g‘ri')
    if (!branchId) {
      const { data: main } = await admin.from('branches').select('id').eq('is_main', true).maybeSingle()
      branchId = main?.id ?? null
    }

    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name, phone, role, ...(branchId ? { branch_id: branchId } : {}) },
    })
    if (error) throw new HttpError(400, error.message)

    const userId = data.user.id
    const profile: Record<string, unknown> = { id: userId, email, name, role, phone }
    if (branchId) profile.branch_id = branchId

    // Trigger profilni yaratgan bo'lishi mumkin — upsert
    let { error: pErr } = await admin.from('profiles').upsert(profile, { onConflict: 'id' })
    if (pErr && /branch_id/.test(pErr.message)) {
      // migratsiya hali ishga tushmagan
      delete profile.branch_id
      ;({ error: pErr } = await admin.from('profiles').upsert(profile, { onConflict: 'id' }))
    }
    if (pErr) {
      await admin.auth.admin.deleteUser(userId)
      throw new HttpError(400, pErr.message)
    }

    return NextResponse.json({ success: true, id: userId })
  } catch (e) {
    return errorResponse(e)
  }
}
