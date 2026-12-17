import { NextResponse } from 'next/server'
import { setUserPassword } from '@/lib/password-server'
import { randomUUID } from 'crypto'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { getAdminClient, getCaller, errorResponse, HttpError } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

const BUCKET = 'avatars'
const MAX_AVATAR_BYTES = 2 * 1024 * 1024
const PHONE_RE = /^\+?[0-9\s\-()]{7,20}$/

async function uploadAvatar(dataUrl: string, userId: string): Promise<string> {
  const m = /^data:(image\/(png|jpe?g|webp));base64,(.+)$/i.exec(dataUrl)
  if (!m) throw new HttpError(400, "Rasm formati noto'g'ri (PNG, JPG, WEBP)")
  const buf = Buffer.from(m[3], 'base64')
  if (buf.length > MAX_AVATAR_BYTES) throw new HttpError(400, 'Rasm hajmi 2 MB dan oshmasin')

  const admin = getAdminClient()
  const ext = m[2].toLowerCase().replace('jpeg', 'jpg')
  const path = `${userId}/${Date.now()}-${randomUUID().slice(0, 6)}.${ext}`

  let up = await admin.storage.from(BUCKET).upload(path, buf, { contentType: m[1], upsert: true })
  if (up.error && /not found|does not exist/i.test(up.error.message)) {
    await admin.storage.createBucket(BUCKET, { public: true }).catch(() => {})
    up = await admin.storage.from(BUCKET).upload(path, buf, { contentType: m[1], upsert: true })
  }
  if (up.error) {
    console.error('[profile] avatar upload', up.error.message)
    return dataUrl // storage ishlamasa — kichraytirilgan rasm to'g'ridan-to'g'ri saqlanadi
  }
  return admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}

async function removeStoredAvatar(url: string | null | undefined) {
  if (!url) return
  const marker = `/object/public/${BUCKET}/`
  const i = url.indexOf(marker)
  if (i >= 0) await getAdminClient().storage.from(BUCKET).remove([url.slice(i + marker.length)]).catch(() => {})
}

// GET — o'z profilim
export async function GET(req: Request) {
  try {
    const caller = await getCaller(req)
    const { data, error } = await getAdminClient().from('profiles').select('*').eq('id', caller.id).maybeSingle()
    if (error || !data) throw new HttpError(404, 'Profil topilmadi')
    return NextResponse.json({
      id: data.id,
      name: data.name,
      email: data.email ?? caller.email,
      phone: data.phone ?? '',
      role: data.role,
      branch_id: data.branch_id ?? null,
      avatar_url: data.avatar_url ?? null,
      created_at: data.created_at ?? null,
      permissions: caller.permissions,
      is_super_admin: caller.isSuperAdmin,
    })
  } catch (e) {
    return errorResponse(e)
  }
}

// PATCH — { name?, phone?, avatar? (dataURL) | remove_avatar? } yoki { old_password, new_password }
export async function PATCH(req: Request) {
  try {
    const caller = await getCaller(req)
    const admin = getAdminClient()
    const body = await req.json().catch(() => ({}))

    // ---------- parol ----------
    if (body.new_password !== undefined) {
      // 🔐 parolni faqat Direktor va CTO o'zgartiradi (xodim — "Parolni unutdim" orqali so'rov yuboradi)
      if (!caller.isSuperAdmin) throw new HttpError(403, "Parolni faqat Direktor yoki CTO o'zgartira oladi")
      const oldPassword = String(body.old_password || '')
      const newPassword = String(body.new_password || '')
      if (newPassword.length < 6) throw new HttpError(400, "Parol kamida 6 ta belgidan iborat bo'lsin")
      if (newPassword === oldPassword) throw new HttpError(400, 'Yangi parol eskisidan farq qilsin')
      if (!caller.email) throw new HttpError(400, 'Akkauntda email yo‘q')

      // joriy parolni tekshirish (sessiyaga ta'sir qilmaydi)
      const probe = createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const { error: signErr } = await probe.auth.signInWithPassword({ email: caller.email, password: oldPassword })
      if (signErr) throw new HttpError(400, "Joriy parol noto'g'ri")
      await probe.auth.signOut().catch(() => {})

      const { error } = await setUserPassword(admin, caller.id, newPassword)
      if (error) throw new HttpError(400, error.message)
      return NextResponse.json({ ok: true })
    }

    // ---------- ma'lumotlar ----------
    const update: Record<string, unknown> = {}
    if (body.name !== undefined) {
      const name = String(body.name).trim().replace(/\s+/g, ' ')
      if (name.length < 2) throw new HttpError(400, 'Ismni kiriting (kamida 2 ta belgi)')
      update.name = name.slice(0, 80)
    }
    if (body.phone !== undefined) {
      const phone = String(body.phone).trim()
      if (phone && !PHONE_RE.test(phone)) throw new HttpError(400, "Telefon raqam noto'g'ri")
      update.phone = phone || null
    }

    const { data: current } = await admin.from('profiles').select('avatar_url').eq('id', caller.id).maybeSingle()
    if (typeof body.avatar === 'string' && body.avatar.startsWith('data:')) {
      update.avatar_url = await uploadAvatar(body.avatar, caller.id)
      await removeStoredAvatar(current?.avatar_url)
    } else if (body.remove_avatar) {
      update.avatar_url = null
      await removeStoredAvatar(current?.avatar_url)
    }

    if (Object.keys(update).length === 0) throw new HttpError(400, "O'zgarish yo'q")

    const { data, error } = await admin.from('profiles').update(update).eq('id', caller.id).select().maybeSingle()
    if (error) throw new HttpError(500, error.message)

    // xodimlar jadvali va auth metadata'da ham ism/telefon bir xil bo'lsin
    const empUpdate: Record<string, unknown> = {}
    if (update.name) empUpdate.name = update.name
    if (update.phone !== undefined) empUpdate.phone = update.phone
    if (Object.keys(empUpdate).length) {
      await admin.from('employees').update(empUpdate).eq('profile_id', caller.id).then(() => {}, () => {})
      await admin.auth.admin
        .updateUserById(caller.id, { user_metadata: { ...(update.name ? { name: update.name } : {}), ...(update.phone !== undefined ? { phone: update.phone } : {}) } })
        .catch(() => {})
    }

    return NextResponse.json({
      id: data.id,
      name: data.name,
      phone: data.phone ?? '',
      avatar_url: data.avatar_url ?? null,
    })
  } catch (e) {
    return errorResponse(e)
  }
}
