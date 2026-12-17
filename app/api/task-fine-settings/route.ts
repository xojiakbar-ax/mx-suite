import { NextResponse } from 'next/server'
import { getAdminClient, getCaller, requireSuperAdmin, errorResponse, HttpError, UUID_RE } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

const SETUP_HINT = "Bazada vazifa jarimasi ustunlari yo'q. Supabase SQL Editor'da scripts/011_tasks_fines.sql ni ishga tushiring."

// PATCH — vazifa jarimasi kimga amal qiladi (faqat Direktor/CTO)
//  { user_ids: [...] | user_id, task_fine_enabled?, task_fine_percent? }
export async function PATCH(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const body = await req.json().catch(() => ({}))

    const ids: string[] = Array.isArray(body.user_ids) ? body.user_ids.map(String) : body.user_id ? [String(body.user_id)] : []
    if (ids.length === 0 || ids.some(id => !UUID_RE.test(id))) throw new HttpError(400, 'Xodimni tanlang')
    if (ids.length > 500) throw new HttpError(400, 'Juda ko‘p xodim tanlandi')

    let percent: number | undefined
    if (body.task_fine_percent !== undefined) {
      const n = Number(body.task_fine_percent)
      if (!Number.isFinite(n) || n < 0 || n > 100) throw new HttpError(400, 'Jarima foizi 0–100 oralig‘ida bo‘lishi kerak')
      percent = Math.round(n * 100) / 100
    }
    if (body.task_fine_enabled === undefined && percent === undefined) throw new HttpError(400, "O'zgarish yo'q")

    const admin = getAdminClient()
    const fail = (msg: string) => {
      if (/task_fine|schema cache|does not exist/i.test(msg)) throw new HttpError(500, SETUP_HINT)
      throw new HttpError(500, msg)
    }

    const touched = new Set<string>()
    if (body.task_fine_enabled === true) {
      // yangi yoqilganlar uchun — shu paytdan boshlab hisoblanadi (oldingi kechikishlar jarimalanmaydi)
      const cur = await admin.from('profiles').select('id, task_fine_enabled').in('id', ids)
      if (cur.error) fail(cur.error.message)
      const fresh = (cur.data || []).filter((p: any) => p.task_fine_enabled !== true).map((p: any) => String(p.id))
      if (fresh.length) {
        const r1 = await admin
          .from('profiles')
          .update({ task_fine_enabled: true, task_fine_since: new Date().toISOString() })
          .in('id', fresh)
          .select('id')
        if (r1.error) fail(r1.error.message)
        for (const r of r1.data || []) touched.add(String(r.id))
      }
    } else if (body.task_fine_enabled === false) {
      const r2 = await admin.from('profiles').update({ task_fine_enabled: false }).in('id', ids).select('id')
      if (r2.error) fail(r2.error.message)
      for (const r of r2.data || []) touched.add(String(r.id))
    }

    if (percent !== undefined || body.task_fine_enabled === true) {
      const upd: Record<string, unknown> = {}
      if (percent !== undefined) upd.task_fine_percent = percent
      if (Object.keys(upd).length) {
        const r3 = await admin.from('profiles').update(upd).in('id', ids).select('id')
        if (r3.error) fail(r3.error.message)
        for (const r of r3.data || []) touched.add(String(r.id))
      } else {
        // allaqachon yoqilganlar ham "yangilandi" deb sanaladi
        ids.forEach(id => touched.add(id))
      }
    }

    return NextResponse.json({ updated: touched.size })
  } catch (e) {
    return errorResponse(e)
  }
}
