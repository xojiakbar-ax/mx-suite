import { NextResponse } from 'next/server'
import { getAdminClient, getCaller, requireSuperAdmin, errorResponse, HttpError } from '@/lib/supabase/admin'
import { sanitizePermissions, slugifyRoleKey, isSuperAdminRole } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

// GET — rollar + har bir rolda nechta foydalanuvchi
export async function GET(req: Request) {
  try {
    await getCaller(req)
    const admin = getAdminClient()
    const [{ data: roles, error }, { data: profiles }] = await Promise.all([
      admin.from('roles').select('*').order('created_at', { ascending: true }),
      admin.from('profiles').select('role'),
    ])
    if (error) throw new HttpError(500, error.message)
    const counts: Record<string, number> = {}
    for (const p of profiles || []) counts[p.role] = (counts[p.role] || 0) + 1
    return NextResponse.json((roles || []).map(r => ({ ...r, users_count: counts[r.key] || 0 })))
  } catch (e) {
    return errorResponse(e)
  }
}

// POST — yangi rol
export async function POST(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const body = await req.json()

    const name = String(body.name || '').trim()
    if (!name) throw new HttpError(400, 'Rol nomi kiritilmagan')
    const key = slugifyRoleKey(String(body.key || '') || name)
    if (!key) throw new HttpError(400, 'Rol kaliti faqat lotin harflari va raqamlardan iborat bo‘lishi kerak')
    if (isSuperAdminRole(key)) throw new HttpError(400, 'Bu kalit band')

    const admin = getAdminClient()
    const { data: exists } = await admin.from('roles').select('key').eq('key', key).maybeSingle()
    if (exists) throw new HttpError(400, `"${key}" kalitli rol allaqachon mavjud`)

    const { data, error } = await admin
      .from('roles')
      .insert({
        key,
        name: name.slice(0, 80),
        description: String(body.description || '').slice(0, 300) || null,
        permissions: sanitizePermissions(body.permissions),
        is_system: false,
      })
      .select()
      .single()
    if (error) throw new HttpError(400, error.message)
    return NextResponse.json(data)
  } catch (e) {
    return errorResponse(e)
  }
}

// PATCH — rol nomi / ruxsatlarini o'zgartirish
export async function PATCH(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const body = await req.json()
    const key = String(body.key || '')
    if (!key) throw new HttpError(400, 'Rol kaliti yo‘q')
    if (isSuperAdminRole(key)) throw new HttpError(400, 'Direktor va CTO ruxsatlari o‘zgarmaydi — ular har doim to‘liq ruxsatga ega')

    const update: Record<string, unknown> = {}
    if (body.name !== undefined) {
      const name = String(body.name).trim()
      if (!name) throw new HttpError(400, 'Rol nomi bo‘sh bo‘lmasin')
      update.name = name.slice(0, 80)
    }
    if (body.description !== undefined) update.description = String(body.description || '').slice(0, 300) || null
    if (body.permissions !== undefined) update.permissions = sanitizePermissions(body.permissions)

    const { data, error } = await getAdminClient().from('roles').update(update).eq('key', key).select().single()
    if (error) throw new HttpError(400, error.message)
    return NextResponse.json(data)
  } catch (e) {
    return errorResponse(e)
  }
}

// DELETE — rolni o'chirish (tizim roli va foydalanuvchisi bor rol o'chmaydi)
export async function DELETE(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const key = new URL(req.url).searchParams.get('key') || ''
    const admin = getAdminClient()

    const { data: role } = await admin.from('roles').select('*').eq('key', key).maybeSingle()
    if (!role) throw new HttpError(404, 'Rol topilmadi')
    if (role.is_system) throw new HttpError(400, 'Tizim rolini o‘chirib bo‘lmaydi')

    const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', key)
    if ((count || 0) > 0) throw new HttpError(400, `Bu rolda ${count} ta foydalanuvchi bor. Avval ularning rolini o‘zgartiring.`)

    const { error } = await admin.from('roles').delete().eq('key', key)
    if (error) throw new HttpError(400, error.message)
    return NextResponse.json({ success: true })
  } catch (e) {
    return errorResponse(e)
  }
}
