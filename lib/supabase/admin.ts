import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { createClient as createCookieClient } from '@/lib/supabase/server'
import {
  isSuperAdminRole,
  resolvePermissions,
  hasPermission,
  LEGACY_ROLE_PERMISSIONS,
  type PermissionAction,
} from '@/lib/permissions'

let adminClient: SupabaseClient | null = null

/** Service role client — FAQAT serverda ishlatiladi */
export function getAdminClient(): SupabaseClient {
  if (!adminClient) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) throw new Error('SUPABASE_SERVICE_ROLE_KEY sozlanmagan')
    adminClient = createSupabaseClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  }
  return adminClient
}

export interface Caller {
  id: string
  email: string | null
  name: string
  role: string
  branchId: string | null
  isSuperAdmin: boolean
  permissions: string[]
}

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** So'rov yuborgan foydalanuvchini aniqlash (Bearer token yoki cookie) */
export async function getCaller(req: Request): Promise<Caller> {
  const admin = getAdminClient()
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim()

  let userId: string | null = null
  let email: string | null = null

  if (token) {
    const { data } = await admin.auth.getUser(token)
    userId = data.user?.id ?? null
    email = data.user?.email ?? null
  } else {
    const supabase = await createCookieClient()
    const { data } = await supabase.auth.getUser()
    userId = data.user?.id ?? null
    email = data.user?.email ?? null
  }

  if (!userId) throw new HttpError(401, 'Avtorizatsiyadan o‘tilmagan')

  const { data: profile } = await admin.from('profiles').select('*').eq('id', userId).maybeSingle()
  if (!profile) throw new HttpError(403, 'Profil topilmadi')
  if (profile.is_active === false) throw new HttpError(403, 'Akkaunt bloklangan')

  const role = String(profile.role || '')
  let rolePerms: string[] | null = null
  if (!isSuperAdminRole(role)) {
    const { data: roleRow, error } = await admin.from('roles').select('permissions').eq('key', role).maybeSingle()
    rolePerms = error ? LEGACY_ROLE_PERMISSIONS[role] || [] : roleRow?.permissions || []
  }

  return {
    id: userId,
    email: profile.email ?? email,
    name: profile.name || email || 'User',
    role,
    branchId: profile.branch_id != null ? String(profile.branch_id) : null,
    isSuperAdmin: isSuperAdminRole(role),
    permissions: resolvePermissions(role, rolePerms, profile.custom_permissions),
  }
}

export function requirePermission(caller: Caller, module: string, action: PermissionAction = 'view') {
  if (!hasPermission(caller.permissions, module, action)) {
    throw new HttpError(403, 'Sizda bu amal uchun ruxsat yo‘q')
  }
}

export function requireSuperAdmin(caller: Caller) {
  if (!caller.isSuperAdmin) throw new HttpError(403, 'Faqat Direktor va CTO uchun')
}

/**
 * Qaysi filial ma'lumotlarini ko'rish mumkin:
 *  - super admin: so'ralgan filial yoki null (= barcha filiallar)
 *  - boshqalar: faqat o'z filiali
 */
export function resolveBranchScope(caller: Caller, requested?: string | null): string | null {
  if (caller.isSuperAdmin) {
    return requested && requested !== 'all' ? requested : null
  }
  return caller.branchId
}

export function errorResponse(err: unknown) {
  if (err instanceof HttpError) {
    return NextResponse.json({ error: err.message }, { status: err.status })
  }
  console.error('[api]', err)
  const message = err instanceof Error ? err.message : 'Server xatoligi'
  return NextResponse.json({ error: message }, { status: 500 })
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Filial / yozuv ID: UUID yoki butun son (bazada id turi har xil bo'lishi mumkin) */
export const ID_RE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d{1,19})$/i

// ---------------------------------------------------------------------
// check_ins ustunlarini aniqlash — migratsiya to'liq ishlamagan bo'lsa ham
// sahifa xato bermasligi uchun (yo'q ustunlar so'rovga qo'shilmaydi)
// ---------------------------------------------------------------------
const CHECKIN_BASE = ['id', 'user_id', 'check_in_date', 'check_in_time', 'check_out_time', 'is_late', 'penalty']
const CHECKIN_OPTIONAL = ['user_name', 'branch_id', 'late_minutes', 'caption', 'scheduled_start', 'scheduled_end']
let checkInColsCache: { cols: string[]; at: number } | null = null

export async function getCheckInColumns(admin: SupabaseClient): Promise<string[]> {
  if (checkInColsCache && Date.now() - checkInColsCache.at < 5 * 60_000) return checkInColsCache.cols
  const present: string[] = []
  await Promise.all(
    CHECKIN_OPTIONAL.map(async col => {
      const { error } = await admin.from('check_ins').select(col).limit(1)
      if (!error) present.push(col)
    })
  )
  const cols = [...CHECKIN_BASE, ...CHECKIN_OPTIONAL.filter(c => present.includes(c))]
  checkInColsCache = { cols, at: Date.now() }
  return cols
}
