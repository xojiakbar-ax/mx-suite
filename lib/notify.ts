// =====================================================================
// Server: bildirishnoma yuborish (faqat API route'larda ishlatiladi)
// =====================================================================
import type { SupabaseClient } from '@supabase/supabase-js'

export type NotificationType = 'budget' | 'task' | 'support' | 'reminder' | 'system' | 'checkin' | 'salary'

export interface NotifyPayload {
  type: NotificationType
  title: string
  message: string
  link?: string | null
  image?: string | null
}

/** Director va CTO larning ID lari (bloklanganlardan tashqari) */
export async function getSuperAdminIds(admin: SupabaseClient, exceptId?: string): Promise<string[]> {
  const { data, error } = await admin.from('profiles').select('id, role, is_active').in('role', ['director', 'cto'])
  if (error) {
    // is_active ustuni bo'lmasa (006 ishlamagan)
    const fallback = await admin.from('profiles').select('id, role').in('role', ['director', 'cto'])
    return (fallback.data || []).map((p: any) => String(p.id)).filter(id => id !== exceptId)
  }
  return (data || [])
    .filter((p: any) => p.is_active !== false)
    .map((p: any) => String(p.id))
    .filter(id => id !== exceptId)
}

/** Bir yoki bir nechta foydalanuvchiga bildirishnoma. Xatolik asosiy amalni to'xtatmaydi. */
export async function notifyUsers(admin: SupabaseClient, userIds: string[], payload: NotifyPayload) {
  const ids = Array.from(new Set(userIds.filter(Boolean)))
  if (ids.length === 0) return

  const rows = (type: string) =>
    ids.map(user_id => ({
      user_id,
      type,
      title: payload.title.slice(0, 200),
      message: payload.message.slice(0, 1000),
      link: payload.link ?? null,
      image: payload.image ?? null,
      read: false,
    }))

  const { error } = await admin.from('notifications').insert(rows(payload.type))
  if (error) {
    // 008 migratsiyasi ishlamagan bo'lsa 'salary' turi rad etiladi — 'system' bilan qayta urinamiz
    const retry = await admin.from('notifications').insert(rows('system'))
    if (retry.error) console.error('[notify]', retry.error.message)
  }
}

export async function notifySuperAdmins(admin: SupabaseClient, payload: NotifyPayload, exceptId?: string) {
  const ids = await getSuperAdminIds(admin, exceptId)
  await notifyUsers(admin, ids, payload)
}
