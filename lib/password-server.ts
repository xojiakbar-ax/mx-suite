// =====================================================================
// Server: parol siyosati — faqat Direktor/CTO o'zgartiradi, "parolni unutdim" so'rovlari
// (faqat API route'larda ishlatiladi)
// =====================================================================
import crypto from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // 0/O, 1/I/L yo'q — adashtirmaslik uchun
const PASS_LETTERS = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ'
const PASS_DIGITS = '23456789'

function randomFrom(alphabet: string, n: number) {
  let out = ''
  for (let i = 0; i < n; i++) out += alphabet[crypto.randomInt(alphabet.length)]
  return out
}

function secretKey(): Buffer {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  if (!base) throw new Error('SUPABASE_SERVICE_ROLE_KEY sozlanmagan')
  return crypto.createHash('sha256').update('mx-suite:password-reset:' + base).digest()
}

/** So'rov kodi: ABCD-EF23 */
export function generateCode(): string {
  const c = randomFrom(CODE_ALPHABET, 8)
  return `${c.slice(0, 4)}-${c.slice(4)}`
}

export function normalizeCode(code: string) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function hashCode(email: string, code: string): string {
  return crypto.createHmac('sha256', secretKey()).update(`${email.toLowerCase()}|${normalizeCode(code)}`).digest('hex')
}

export function sameHash(a: string, b: string) {
  const x = Buffer.from(String(a || ''), 'utf8')
  const y = Buffer.from(String(b || ''), 'utf8')
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

/** Vaqtinchalik parol: o'qish oson, 10 belgi (harf + raqam) */
export function generatePassword(): string {
  const letters = randomFrom(PASS_LETTERS, 7)
  const digits = randomFrom(PASS_DIGITS, 3)
  return letters.slice(0, 4) + digits + letters.slice(4)
}

export function encrypt(text: string): string {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', secretKey(), iv)
  const enc = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), enc.toString('base64')].join('.')
}

export function decrypt(payload: string): string | null {
  try {
    const [iv, tag, data] = String(payload || '').split('.')
    const decipher = crypto.createDecipheriv('aes-256-gcm', secretKey(), Buffer.from(iv, 'base64'))
    decipher.setAuthTag(Buffer.from(tag, 'base64'))
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}

/**
 * Parolni o'rnatish (faqat Direktor/CTO amallari uchun chaqiriladi).
 * 012 dagi himoya trigger'i bir martalik ruxsatni (grant) talab qiladi —
 * avval ruxsat yoziladi, keyin parol o'zgartiriladi.
 */
export async function setUserPassword(admin: SupabaseClient, userId: string, password: string) {
  const grant = await admin
    .from('password_change_grants')
    .upsert({ user_id: userId, expires_at: new Date(Date.now() + 2 * 60 * 1000).toISOString() })
  // 012 ishga tushirilmagan bo'lsa jadval yo'q — trigger ham yo'q, davom etamiz
  const { error } = await admin.auth.admin.updateUserById(userId, { password })
  if (!grant.error) await admin.from('password_change_grants').delete().eq('user_id', userId)
  return { error }
}

// ---------- oddiy (xotiradagi) cheklov: IP bo'yicha so'rovlar soni ----------
const hits = new Map<string, number[]>()

export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now()
  const list = (hits.get(key) || []).filter(t => now - t < windowMs)
  if (list.length >= max) {
    hits.set(key, list)
    return false
  }
  list.push(now)
  hits.set(key, list)
  if (hits.size > 5000) hits.clear()
  return true
}

export function clientIp(req: Request): string {
  return (
    req.headers.get('x-nf-client-connection-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    req.headers.get('x-real-ip') ||
    'unknown'
  )
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const MIN_PASSWORD = 6
