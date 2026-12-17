import { NextResponse } from 'next/server'
import { getAdminClient, getCaller, errorResponse, HttpError } from '@/lib/supabase/admin'
import { sweepTasks } from '@/lib/task-fines-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET — o'z bildirishnomalarim (oxirgi 50 ta) + o'qilmaganlar soni
export async function GET(req: Request) {
  try {
    const caller = await getCaller(req)
    const admin = getAdminClient()

    // vazifa muddati eslatmalari (⏰ ertaga / bugun tugaydi, ⚠️ o'tdi) — 30 soniyada ko'pi bilan 1 marta
    try {
      await sweepTasks(admin)
    } catch {
      // eslatma xatosi bildirishnomalar ro'yxatini to'xtatmaydi
    }

    const [list, unread] = await Promise.all([
      admin
        .from('notifications')
        .select('*')
        .eq('user_id', caller.id)
        .order('created_at', { ascending: false })
        .limit(50),
      admin
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', caller.id)
        .eq('read', false),
    ])

    if (list.error) throw new HttpError(500, list.error.message)
    return NextResponse.json({ items: list.data || [], unread: unread.count || 0 })
  } catch (e) {
    return errorResponse(e)
  }
}

// POST — o'zimga bildirishnoma (eslatmalar uchun)
export async function POST(req: Request) {
  try {
    const caller = await getCaller(req)
    const body = await req.json().catch(() => ({}))
    const title = String(body.title || '').trim()
    const message = String(body.message || '').trim()
    if (!title || !message) throw new HttpError(400, 'Sarlavha va matn kerak')

    const allowed = ['budget', 'task', 'support', 'reminder', 'system', 'checkin', 'salary']
    const type = allowed.includes(body.type) ? body.type : 'system'

    const { data, error } = await getAdminClient()
      .from('notifications')
      .insert({ user_id: caller.id, type, title, message, link: body.link || null, image: body.image || null, read: false })
      .select()
      .maybeSingle()
    if (error) throw new HttpError(500, error.message)
    return NextResponse.json(data)
  } catch (e) {
    return errorResponse(e)
  }
}

// PATCH — o'qilgan deb belgilash: { id } yoki { all: true }
export async function PATCH(req: Request) {
  try {
    const caller = await getCaller(req)
    const body = await req.json().catch(() => ({}))
    let q = getAdminClient().from('notifications').update({ read: true }).eq('user_id', caller.id)
    if (body.all) q = q.eq('read', false)
    else if (body.id) q = q.eq('id', String(body.id))
    else throw new HttpError(400, 'id yoki all kerak')

    const { error } = await q
    if (error) throw new HttpError(500, error.message)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return errorResponse(e)
  }
}

// DELETE — ?id=... yoki ?all=1 (faqat o'qilganlar)
export async function DELETE(req: Request) {
  try {
    const caller = await getCaller(req)
    const params = new URL(req.url).searchParams
    let q = getAdminClient().from('notifications').delete().eq('user_id', caller.id)
    if (params.get('all')) q = q.eq('read', true)
    else if (params.get('id')) q = q.eq('id', params.get('id')!)
    else throw new HttpError(400, 'id yoki all kerak')

    const { error } = await q
    if (error) throw new HttpError(500, error.message)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return errorResponse(e)
  }
}
