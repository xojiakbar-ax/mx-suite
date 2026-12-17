import { NextResponse } from 'next/server'
import { getAdminClient, errorResponse, HttpError } from '@/lib/supabase/admin'
import { EMAIL_RE, clientIp, decrypt, hashCode, normalizeCode, rateLimit, sameHash } from '@/lib/password-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_ATTEMPTS = 10

// POST — (login qilmagan foydalanuvchi) so'rov holati: { email, code }
//  pending  — hali tasdiqlanmagan
//  rejected — rad etildi (sabab bilan)
//  approved — yangi parol FAQAT BIR MARTA ko'rsatiladi
export async function POST(req: Request) {
  try {
    if (!rateLimit('prs:' + clientIp(req), 30, 60 * 60 * 1000)) {
      throw new HttpError(429, "Juda ko'p urinish. Birozdan keyin qayta urinib ko'ring")
    }
    const body = await req.json().catch(() => ({}))
    const email = String(body.email || '').trim().toLowerCase()
    const code = normalizeCode(body.code)
    if (!EMAIL_RE.test(email) || code.length !== 8) throw new HttpError(400, 'Email va so‘rov kodini to‘g‘ri kiriting')

    const admin = getAdminClient()
    const { data: row } = await admin
      .from('password_reset_requests')
      .select('*')
      .eq('email', email)
      .in('status', ['pending', 'approved', 'rejected'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    const notFound = () => new HttpError(404, 'So‘rov topilmadi yoki muddati tugagan. Yangi so‘rov yuboring')
    if (!row) throw notFound()

    if (!sameHash(row.code_hash, hashCode(email, code))) {
      const attempts = (row.attempts || 0) + 1
      await admin
        .from('password_reset_requests')
        .update(attempts >= MAX_ATTEMPTS ? { attempts, status: 'expired', temp_password_enc: null } : { attempts })
        .eq('id', row.id)
      throw new HttpError(400, 'So‘rov kodi noto‘g‘ri')
    }

    const expired = row.expires_at && new Date(row.expires_at).getTime() < Date.now()
    if (expired && row.status !== 'rejected') {
      await admin.from('password_reset_requests').update({ status: 'expired', temp_password_enc: null }).eq('id', row.id)
      throw notFound()
    }

    if (row.status === 'pending') return NextResponse.json({ status: 'pending', created_at: row.created_at })
    if (row.status === 'rejected') return NextResponse.json({ status: 'rejected', reason: row.reject_reason || null })

    // approved — bir marta ko'rsatib, o'chiramiz
    const password = row.temp_password_enc ? decrypt(row.temp_password_enc) : null
    await admin
      .from('password_reset_requests')
      .update({ status: 'completed', temp_password_enc: null, completed_at: new Date().toISOString() })
      .eq('id', row.id)
    if (!password) throw notFound()
    return NextResponse.json({ status: 'approved', password, approved_by: row.decided_by_name || null })
  } catch (e) {
    return errorResponse(e)
  }
}
