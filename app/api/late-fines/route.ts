import { NextResponse } from 'next/server'
import { getAdminClient, getCaller, requireSuperAdmin, errorResponse, HttpError, UUID_RE } from '@/lib/supabase/admin'
import { MONTH_RE, monthLabel } from '@/lib/finance'
import { notifyUsers } from '@/lib/notify'

export const dynamic = 'force-dynamic'

// GET ?month=YYYY-MM&user_id= — Direktor/CTO hammasini, xodim faqat o'zinikini
export async function GET(req: Request) {
  try {
    const caller = await getCaller(req)
    const sp = new URL(req.url).searchParams
    const admin = getAdminClient()
    let q = admin.from('late_fines').select('*').order('fine_date', { ascending: false }).limit(500)
    const month = sp.get('month')
    if (month && MONTH_RE.test(month)) q = q.eq('month', month)
    const userId = caller.isSuperAdmin ? sp.get('user_id') : caller.id
    if (userId) q = q.eq('user_id', userId)
    const { data, error } = await q
    if (error) return NextResponse.json([])
    return NextResponse.json(data || [])
  } catch (e) {
    return errorResponse(e)
  }
}

// PATCH { id, status: 'cancelled' | 'active', reason? } — jarimani bekor qilish / qaytarish (Direktor/CTO)
export async function PATCH(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const body = await req.json().catch(() => ({}))
    const id = String(body.id || '')
    if (!UUID_RE.test(id)) throw new HttpError(400, 'id kerak')
    const status = body.status === 'active' ? 'active' : body.status === 'cancelled' ? 'cancelled' : null
    if (!status) throw new HttpError(400, 'Holat noto‘g‘ri')

    const admin = getAdminClient()
    const { data: fine } = await admin.from('late_fines').select('*').eq('id', id).maybeSingle()
    if (!fine) throw new HttpError(404, 'Jarima topilmadi')
    if (fine.status === status) return NextResponse.json(fine)

    // To'langan oy jarimasini o'zgartirib bo'lmaydi
    const { data: salary } = await admin
      .from('salaries')
      .select('status')
      .eq('user_id', fine.user_id)
      .eq('month', fine.month)
      .maybeSingle()
    if (salary?.status === 'paid') throw new HttpError(400, "Bu oy maoshi to'langan — jarimani o'zgartirib bo'lmaydi")

    const reason = String(body.reason || '').trim().slice(0, 300)
    if (status === 'cancelled' && reason.length < 2) throw new HttpError(400, 'Bekor qilish sababini yozing')

    const update =
      status === 'cancelled'
        ? { status, cancel_reason: reason, cancelled_by: caller.id, cancelled_by_name: caller.name, cancelled_at: new Date().toISOString() }
        : { status, cancel_reason: null, cancelled_by: null, cancelled_by_name: null, cancelled_at: null }

    const { data, error } = await admin.from('late_fines').update(update).eq('id', id).select().maybeSingle()
    if (error) throw new HttpError(500, error.message)

    await notifyUsers(admin, [String(fine.user_id)], {
      type: 'salary',
      title: status === 'cancelled' ? '✅ Jarima bekor qilindi' : '⏰ Jarima qayta tiklandi',
      message:
        status === 'cancelled'
          ? `${fine.fine_date} kungi kech qolish jarimasi bekor qilindi (${monthLabel(fine.month)}). Sabab: ${reason}`
          : `${fine.fine_date} kungi kech qolish jarimasi qayta tiklandi (${monthLabel(fine.month)})`,
      link: '/dashboard/salary',
    })

    return NextResponse.json(data)
  } catch (e) {
    return errorResponse(e)
  }
}
