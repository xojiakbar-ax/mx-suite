import { NextResponse } from 'next/server'
import { getAdminClient, getCaller, errorResponse, HttpError, ID_RE } from '@/lib/supabase/admin'
import { hasPermission } from '@/lib/permissions'

export const dynamic = 'force-dynamic'

// GET /api/attendance/image?id=<checkin id> — rasm alohida yuklanadi (ro'yxat tez ishlashi uchun)
export async function GET(req: Request) {
  try {
    const caller = await getCaller(req)
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!ID_RE.test(id)) throw new HttpError(400, 'ID noto‘g‘ri')

    const { data: row } = await getAdminClient()
      .from('check_ins')
      .select('id, user_id, branch_id, check_in_image')
      .eq('id', id)
      .maybeSingle()
    if (!row) throw new HttpError(404, 'Topilmadi')

    const own = row.user_id === caller.id
    const allowed =
      own ||
      (hasPermission(caller.permissions, 'attendance', 'view') &&
        (caller.isSuperAdmin || !row.branch_id || String(row.branch_id) === caller.branchId))
    if (!allowed) throw new HttpError(403, 'Ruxsat yo‘q')

    return NextResponse.json(
      { image: row.check_in_image || null },
      { headers: { 'Cache-Control': 'private, max-age=3600' } }
    )
  } catch (e) {
    return errorResponse(e)
  }
}
