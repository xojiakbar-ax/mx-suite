import { NextResponse } from 'next/server'
import { getAdminClient, getCaller, requirePermission, resolveBranchScope, errorResponse, HttpError } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

// GET — foydalanuvchilar ro'yxati (filial bo'yicha)
export async function GET(req: Request) {
  try {
    const caller = await getCaller(req)
    requirePermission(caller, 'users', 'view')
    const branch = resolveBranchScope(caller, new URL(req.url).searchParams.get('branch'))

    let q = getAdminClient().from('profiles').select('*').order('created_at', { ascending: false })
    if (branch) q = q.eq('branch_id', branch)
    const { data, error } = await q
    if (error) throw new HttpError(500, error.message)
    return NextResponse.json(data || [])
  } catch (e) {
    return errorResponse(e)
  }
}
