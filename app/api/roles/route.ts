import { NextResponse } from 'next/server'
import { getAdminClient, getCaller, requireSuperAdmin, errorResponse, HttpError } from '@/lib/supabase/admin'
import { sanitizePermissions, slugifyRoleKey, isSuperAdminRole, DEFAULT_ROLE_LABELS, LEGACY_ROLE_PERMISSIONS } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

const SETUP_HINT =
  "Bazada 'roles' jadvali to'liq emas. Supabase SQL Editor'da scripts/009_roles_fix.sql ni ishga tushiring."

function dbError(message: string) {
  if (/relation .*roles|does not exist|schema cache|could not find/i.test(message)) return new HttpError(500, SETUP_HINT)
  return new HttpError(400, message)
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

// GET — rollar + har bir roldagi foydalanuvchilar
export async function GET(req: Request) {
  try {
    await getCaller(req)
    const admin = getAdminClient()
    const [{ data: roles, error }, { data: profiles }] = await Promise.all([
      admin.from('roles').select('*'),
      admin.from('profiles').select('id, name, email, role'),
    ])
    if (error) throw dbError(error.message)

    const usersByRole: Record<string, { id: string; name: string; email: string | null }[]> = {}
    for (const p of profiles || []) {
      const k = String(p.role || '')
      ;(usersByRole[k] ||= []).push({ id: p.id, name: p.name || p.email || '—', email: p.email ?? null })
    }

    // Tizim rollari birinchi (Direktor, CTO, ...), keyin yangilari yaratilgan tartibda
    const order = Object.keys(DEFAULT_ROLE_LABELS)
    const list = (roles || [])
      .map(r => ({
        key: r.key,
        name: r.name || DEFAULT_ROLE_LABELS[r.key] || r.key,
        description: r.description ?? null,
        permissions: Array.isArray(r.permissions) ? r.permissions : [],
        is_system: r.is_system ?? order.includes(r.key),
        created_at: r.created_at ?? null,
        users_count: usersByRole[r.key]?.length || 0,
        users: (usersByRole[r.key] || []).slice(0, 50),
      }))
      .sort((a, b) => {
        const ia = order.indexOf(a.key)
        const ib = order.indexOf(b.key)
        if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
        return String(a.created_at || '').localeCompare(String(b.created_at || '')) || a.name.localeCompare(b.name)
      })

    return NextResponse.json(list)
  } catch (e) {
    return errorResponse(e)
  }
}

// POST — yangi rol: { name, description?, permissions?, key? }
export async function POST(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const body = await req.json().catch(() => ({}))
    const admin = getAdminClient()

    const name = String(body.name || '').trim().replace(/\s+/g, ' ')
    if (name.length < 2) throw new HttpError(400, 'Rol nomi kamida 2 ta belgidan iborat bo‘lsin')

    const { data: existing, error: listErr } = await admin.from('roles').select('key, name')
    if (listErr) throw dbError(listErr.message)
    const all = existing || []

    // bir xil nomli rol bo'lmasin (tizim rollarining standart nomlari ham)
    const taken = new Set([...all.map(r => norm(r.name || '')), ...Object.values(DEFAULT_ROLE_LABELS).map(norm)])
    if (taken.has(norm(name))) throw new HttpError(400, `"${name}" nomli rol allaqachon mavjud`)

    // kalit: foydalanuvchi bergan yoki nomdan; band bo'lsa _2, _3 ...
    let base = slugifyRoleKey(String(body.key || '') || name)
    if (!base) base = `role_${Date.now().toString(36)}`
    if (isSuperAdminRole(base) || base in DEFAULT_ROLE_LABELS) base = `${base}_custom`
    const keys = new Set(all.map(r => r.key))
    let key = base
    for (let i = 2; keys.has(key); i++) key = `${base}_${i}`.slice(0, 48)

    const permissions = sanitizePermissions(body.permissions ?? ['dashboard.view', 'about.view'])
    const row: Record<string, unknown> = {
      key,
      name: name.slice(0, 80),
      description: String(body.description || '').trim().slice(0, 300) || null,
      permissions,
      is_system: false,
    }

    let { data, error } = await admin.from('roles').insert(row).select().maybeSingle()
    if (error && /column|schema cache/i.test(error.message)) {
      // eski jadval: description / is_system ustunlari yo'q bo'lsa
      const retry = await admin.from('roles').insert({ key, name: row.name, permissions }).select().maybeSingle()
      data = retry.data
      error = retry.error
    }
    if (error) throw dbError(error.message)

    return NextResponse.json({ ...data, users_count: 0, users: [] })
  } catch (e) {
    return errorResponse(e)
  }
}

// PATCH — rol nomi / izohi / ruxsatlari
export async function PATCH(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const body = await req.json().catch(() => ({}))
    const key = String(body.key || '')
    if (!key) throw new HttpError(400, 'Rol kaliti yo‘q')
    if (isSuperAdminRole(key)) throw new HttpError(400, 'Direktor va CTO ruxsatlari o‘zgarmaydi — ular har doim to‘liq ruxsatga ega')

    const admin = getAdminClient()
    const update: Record<string, unknown> = {}
    if (body.name !== undefined) {
      const name = String(body.name).trim().replace(/\s+/g, ' ')
      if (name.length < 2) throw new HttpError(400, 'Rol nomi bo‘sh bo‘lmasin')
      const { data: others } = await admin.from('roles').select('key, name').neq('key', key)
      if ((others || []).some(r => norm(r.name || '') === norm(name))) {
        throw new HttpError(400, `"${name}" nomli rol allaqachon mavjud`)
      }
      update.name = name.slice(0, 80)
    }
    if (body.description !== undefined) update.description = String(body.description || '').trim().slice(0, 300) || null
    if (body.permissions !== undefined) update.permissions = sanitizePermissions(body.permissions)
    if (Object.keys(update).length === 0) throw new HttpError(400, "O'zgarish yo'q")

    let { data, error } = await admin.from('roles').update(update).eq('key', key).select().maybeSingle()
    if (error && /description/i.test(error.message)) {
      delete update.description
      const retry = await admin.from('roles').update(update).eq('key', key).select().maybeSingle()
      data = retry.data
      error = retry.error
    }
    if (error) throw dbError(error.message)
    if (!data) throw new HttpError(404, 'Rol topilmadi')
    return NextResponse.json(data)
  } catch (e) {
    return errorResponse(e)
  }
}

// DELETE — ?key=  (tizim roli va foydalanuvchisi bor rol o'chmaydi)
export async function DELETE(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const key = new URL(req.url).searchParams.get('key') || ''
    const admin = getAdminClient()

    const { data: role } = await admin.from('roles').select('*').eq('key', key).maybeSingle()
    if (!role) throw new HttpError(404, 'Rol topilmadi')
    if (role.is_system || key in DEFAULT_ROLE_LABELS || key in LEGACY_ROLE_PERMISSIONS) {
      throw new HttpError(400, 'Tizim rolini o‘chirib bo‘lmaydi')
    }

    const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('role', key)
    if ((count || 0) > 0) throw new HttpError(409, `Bu rolda ${count} ta foydalanuvchi bor. Avval ularning rolini o‘zgartiring.`)

    const { error } = await admin.from('roles').delete().eq('key', key)
    if (error) throw dbError(error.message)
    return NextResponse.json({ success: true })
  } catch (e) {
    return errorResponse(e)
  }
}
