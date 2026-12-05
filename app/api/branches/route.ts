import { NextResponse } from 'next/server'
import { getAdminClient, getCaller, requireSuperAdmin, errorResponse, HttpError, ID_RE } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/

function pickBranch(body: any) {
  const out: Record<string, unknown> = {}
  if (typeof body.name === 'string') {
    const name = body.name.trim()
    if (!name) throw new HttpError(400, 'Filial nomi kiritilmagan')
    out.name = name.slice(0, 120)
  }
  if (body.address !== undefined) out.address = String(body.address || '').slice(0, 250) || null
  if (body.phone !== undefined) out.phone = String(body.phone || '').slice(0, 40) || null
  if (body.work_start_time !== undefined) {
    if (!TIME_RE.test(String(body.work_start_time))) throw new HttpError(400, 'Ish boshlanish vaqti noto‘g‘ri')
    out.work_start_time = body.work_start_time
  }
  if (body.late_grace_minutes !== undefined) {
    const n = Number(body.late_grace_minutes)
    if (!Number.isFinite(n) || n < 0 || n > 180) throw new HttpError(400, 'Kechikish muhlati 0–180 daqiqa')
    out.late_grace_minutes = Math.round(n)
  }
  if (body.is_active !== undefined) out.is_active = !!body.is_active
  return out
}

// GET — filiallar + statistika (xodimlar soni, bugun kelganlar)
export async function GET(req: Request) {
  try {
    const caller = await getCaller(req)
    const admin = getAdminClient()

    let q = admin.from('branches').select('*').order('created_at', { ascending: true })
    if (!caller.isSuperAdmin) {
      if (!caller.branchId) return NextResponse.json([])
      q = q.eq('id', caller.branchId)
    }
    const { data: branches, error } = await q
    if (error) throw new HttpError(500, error.message)

    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date())
    const [{ data: profiles }, { data: todayCheckins }] = await Promise.all([
      admin.from('profiles').select('id, branch_id, role'),
      admin.from('check_ins').select('user_id, branch_id, is_late').eq('check_in_date', today),
    ])

    const result = (branches || []).map(b => {
      const staff = (profiles || []).filter(p => String(p.branch_id) === String(b.id))
      const cis = (todayCheckins || []).filter(c => String(c.branch_id) === String(b.id))
      return {
        ...b,
        stats: {
          employees: staff.length,
          presentToday: cis.length,
          lateToday: cis.filter(c => c.is_late).length,
        },
      }
    })
    return NextResponse.json(result)
  } catch (e) {
    return errorResponse(e)
  }
}

// POST — yangi filial
export async function POST(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const body = await req.json()
    const payload = pickBranch(body)
    if (!payload.name) throw new HttpError(400, 'Filial nomi kiritilmagan')

    const { data, error } = await getAdminClient().from('branches').insert(payload).select().single()
    if (error) throw new HttpError(400, error.message)
    return NextResponse.json(data)
  } catch (e) {
    return errorResponse(e)
  }
}

// PATCH — filialni tahrirlash
export async function PATCH(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const body = await req.json()
    if (!ID_RE.test(String(body.id || ''))) throw new HttpError(400, 'Filial ID noto‘g‘ri')

    const { data, error } = await getAdminClient()
      .from('branches')
      .update(pickBranch(body))
      .eq('id', body.id)
      .select()
      .single()
    if (error) throw new HttpError(400, error.message)
    return NextResponse.json(data)
  } catch (e) {
    return errorResponse(e)
  }
}

// DELETE — filialni o'chirish (faqat xodimi yo'q bo'lsa; asosiy filial o'chmaydi)
export async function DELETE(req: Request) {
  try {
    const caller = await getCaller(req)
    requireSuperAdmin(caller)
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!ID_RE.test(id)) throw new HttpError(400, 'Filial ID noto‘g‘ri')

    const admin = getAdminClient()
    const { data: branch } = await admin.from('branches').select('id, is_main').eq('id', id).maybeSingle()
    if (!branch) throw new HttpError(404, 'Filial topilmadi')
    if (branch.is_main) throw new HttpError(400, 'Asosiy filialni o‘chirib bo‘lmaydi')

    const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('branch_id', id)
    if ((count || 0) > 0) {
      throw new HttpError(400, `Filialda ${count} ta xodim bor. Avval ularni boshqa filialga o‘tkazing yoki filialni nofaol qiling.`)
    }

    const { error } = await admin.from('branches').delete().eq('id', id)
    if (error) throw new HttpError(400, error.message)
    return NextResponse.json({ success: true })
  } catch (e) {
    return errorResponse(e)
  }
}
