import { NextResponse } from 'next/server'
import { getAdminClient, getCaller, requireSuperAdmin, errorResponse, HttpError, UUID_RE } from '@/lib/supabase/admin'
import { notifySuperAdmins } from '@/lib/notify'
import {
  EMAIL_RE,
  MIN_PASSWORD,
  clientIp,
  encrypt,
  generateCode,
  generatePassword,
  hashCode,
  rateLimit,
  setUserPassword,
} from '@/lib/password-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const SETUP_HINT = "Parolni tiklash uchun scripts/012_password_policy.sql ni Supabase SQL Editor'da ishga tushiring."
const PENDING_HOURS = 48
const APPROVED_HOURS = 24
const MAX_PER_DAY = 3

const setupError = (msg: string) =>
  /password_reset_requests|schema cache|does not exist/i.test(msg) ? new HttpError(500, SETUP_HINT) : new HttpError(500, msg)

// POST — (login qilmagan foydalanuvchi) "Parolni unutdim" so'rovi: { email, note? }
// Javob har doim bir xil ko'rinishda (email bazada bor-yo'qligi oshkor qilinmaydi)
export async function POST(req: Request) {
  try {
    if (!rateLimit('pr:' + clientIp(req), 10, 60 * 60 * 1000)) {
      throw new HttpError(429, "Juda ko'p urinish. Birozdan keyin qayta urinib ko'ring")
    }
    const body = await req.json().catch(() => ({}))
    const email = String(body.email || '').trim().toLowerCase()
    if (!EMAIL_RE.test(email) || email.length > 200) throw new HttpError(400, 'Email noto‘g‘ri')
    const note = String(body.note || '').trim().slice(0, 300)

    const admin = getAdminClient()
    const code = generateCode()

    const { data: profile } = await admin.from('profiles').select('*').ilike('email', email.replace(/[\\%_]/g, m => '\\' + m)).maybeSingle()
    if (!profile || profile.is_active === false) {
      return NextResponse.json({ ok: true, code })
    }

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const { count, error: cErr } = await admin
      .from('password_reset_requests')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', profile.id)
      .gte('created_at', since)
    if (cErr) throw setupError(cErr.message)
    if ((count || 0) >= MAX_PER_DAY) {
      throw new HttpError(429, "Bugun juda ko'p so'rov yuborildi. Direktor yoki CTO ga murojaat qiling")
    }

    // eski ochiq so'rovlar yopiladi — faqat oxirgisi amal qiladi
    await admin
      .from('password_reset_requests')
      .update({ status: 'expired', temp_password_enc: null })
      .eq('user_id', profile.id)
      .in('status', ['pending', 'approved'])

    const { error } = await admin.from('password_reset_requests').insert({
      user_id: profile.id,
      user_name: profile.name || email,
      email,
      note: note || null,
      code_hash: hashCode(email, code),
      status: 'pending',
      expires_at: new Date(Date.now() + PENDING_HOURS * 60 * 60 * 1000).toISOString(),
    })
    if (error) throw setupError(error.message)

    await notifySuperAdmins(admin, {
      type: 'system',
      title: '🔑 Parolni tiklash so‘rovi',
      message: `${profile.name || email} (${email}) parolini unutdi.${note ? ` Izoh: ${note}` : ''} Foydalanuvchilar sahifasida tasdiqlang.`,
      link: '/admin/users',
    })

    return NextResponse.json({ ok: true, code })
  } catch (e) {
    return errorResponse(e)
  }
}

// GET — so'rovlar ro'yxati (faqat Direktor/CTO), oxirgi 30 kun
export async function GET(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const admin = getAdminClient()
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
    const { data, error } = await admin
      .from('password_reset_requests')
      .select('id, user_id, user_name, email, note, status, decided_by_name, decided_at, reject_reason, expires_at, completed_at, created_at')
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(200)
    if (error) {
      if (/password_reset_requests|schema cache|does not exist/i.test(error.message)) {
        return NextResponse.json({ ready: false, setupHint: SETUP_HINT, requests: [] })
      }
      throw new HttpError(500, error.message)
    }
    const now = Date.now()
    const requests = (data || []).map(r => ({
      ...r,
      status: (r.status === 'pending' || r.status === 'approved') && r.expires_at && new Date(r.expires_at).getTime() < now ? 'expired' : r.status,
    }))
    return NextResponse.json({ ready: true, setupHint: null, requests })
  } catch (e) {
    return errorResponse(e)
  }
}

// PATCH — tasdiqlash / rad etish (faqat Direktor/CTO)
//  { id, action: 'approve', password? }  — parol berilmasa avtomatik yaratiladi
//  { id, action: 'reject', reason? }
export async function PATCH(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const body = await req.json().catch(() => ({}))
    const id = String(body.id || '')
    if (!UUID_RE.test(id)) throw new HttpError(400, 'id kerak')
    const admin = getAdminClient()

    const { data: row, error } = await admin.from('password_reset_requests').select('*').eq('id', id).maybeSingle()
    if (error) throw setupError(error.message)
    if (!row) throw new HttpError(404, 'So‘rov topilmadi')
    if (row.status !== 'pending' || (row.expires_at && new Date(row.expires_at).getTime() < Date.now())) {
      throw new HttpError(400, 'Bu so‘rov allaqachon ko‘rib chiqilgan yoki muddati tugagan')
    }

    if (body.action === 'reject') {
      const reason = String(body.reason || '').trim().slice(0, 300)
      await admin
        .from('password_reset_requests')
        .update({ status: 'rejected', reject_reason: reason || null, decided_by: caller.id, decided_by_name: caller.name, decided_at: new Date().toISOString() })
        .eq('id', id)
      return NextResponse.json({ ok: true, status: 'rejected' })
    }

    if (body.action !== 'approve') throw new HttpError(400, "Noto'g'ri amal")

    let password = String(body.password || '')
    if (password) {
      if (password.length < MIN_PASSWORD || password.length > 72) throw new HttpError(400, "Parol kamida 6 ta belgidan iborat bo'lsin")
    } else {
      password = generatePassword()
    }

    const { error: pErr } = await setUserPassword(admin, String(row.user_id), password)
    if (pErr) throw new HttpError(400, pErr.message)

    await admin
      .from('password_reset_requests')
      .update({
        status: 'approved',
        temp_password_enc: encrypt(password),
        decided_by: caller.id,
        decided_by_name: caller.name,
        decided_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + APPROVED_HOURS * 60 * 60 * 1000).toISOString(),
      })
      .eq('id', id)

    // Direktor/CTO ham parolni bir marta ko'radi — xodimga og'zaki aytishi mumkin
    return NextResponse.json({ ok: true, status: 'approved', password, user_name: row.user_name, email: row.email })
  } catch (e) {
    return errorResponse(e)
  }
}
