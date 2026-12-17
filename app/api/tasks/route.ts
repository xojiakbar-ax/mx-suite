import { NextResponse } from 'next/server'
import {
  getAdminClient,
  getCaller,
  errorResponse,
  HttpError,
  requirePermission,
  resolveBranchScope,
  UUID_RE,
} from '@/lib/supabase/admin'
import { notifyUsers } from '@/lib/notify'
import { sweepTasks } from '@/lib/task-fines-server'
import {
  DATE_RE,
  DEFAULT_TASK_FINE_PERCENT,
  TASK_RETENTION_MONTHS,
  deadlineDate,
  isTaskOverdue,
  retentionCutoff,
  todayTashkent,
} from '@/lib/tasks'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const SETUP_HINT = "Vazifa jarimalari uchun scripts/011_tasks_fines.sql ni Supabase SQL Editor'da ishga tushiring."
const REMINDER_HINT = "Muddat eslatmalari (bildirishnomalar) uchun scripts/013_task_reminders.sql ni Supabase SQL Editor'da ishga tushiring."
const STATUSES = ['pending', 'in_progress', 'completed', 'cancelled']

/** Ustun hali yo'q bo'lsa (migratsiya ishlamagan) — o'sha ustunsiz qayta urinish */
async function writeWithFallback(run: (payload: Record<string, unknown>) => any, row: Record<string, unknown>) {
  let payload = { ...row }
  for (let i = 0; i < 6; i++) {
    const res = await run(payload)
    const missing = res.error?.message?.match(/'([a-z_]+)' column|column "?([a-z_]+)"? .*does not exist/i)
    const col = missing?.[1] || missing?.[2]
    if (res.error && col && col in payload) {
      delete payload[col]
      continue
    }
    return res
  }
  return run(payload)
}

function cleanText(v: unknown, max: number) {
  return String(v ?? '').trim().slice(0, max)
}

// GET — vazifalar (oxirgi 3 oy)
//  Direktor/CTO: hamma xodimlarniki (?branch, ?user_id, ?status, ?from=YYYY-MM-DD)
//  Boshqalar:    o'ziga berilgan yoki o'zi yaratgan vazifalar
export async function GET(req: Request) {
  try {
    const caller = await getCaller(req)
    requirePermission(caller, 'tasks', 'view')
    const admin = getAdminClient()
    const params = new URL(req.url).searchParams
    const isBoss = caller.isSuperAdmin

    await sweepTasks(admin, isBoss && params.get('refresh') === '1')

    let from = retentionCutoff().toISOString()
    const fromParam = params.get('from') || ''
    if (DATE_RE.test(fromParam) && new Date(`${fromParam}T00:00:00+05:00`).toISOString() > from) {
      from = new Date(`${fromParam}T00:00:00+05:00`).toISOString()
    }

    let q = admin.from('tasks').select('*').gte('created_at', from).order('created_at', { ascending: false }).limit(2000)
    const status = params.get('status') || ''
    if (STATUSES.includes(status)) q = q.eq('status', status)

    // xodimlar (ismlar va jarima sozlamalari uchun)
    let users: any[] = []
    if (isBoss) {
      const branch = resolveBranchScope(caller, params.get('branch'))
      const userId = params.get('user_id') || ''
      if (UUID_RE.test(userId)) q = q.eq('assigned_to', userId)
      const { data: profs } = await admin.from('profiles').select('*').order('name', { ascending: true })
      users = (profs || []).filter((p: any) => p.is_active !== false && (!branch || String(p.branch_id) === String(branch)))
      if (branch) {
        const ids = users.map(u => String(u.id))
        if (!ids.length) ids.push(caller.id)
        q = q.in('assigned_to', ids)
      }
    } else {
      q = q.or(`assigned_to.eq.${caller.id},assigned_by.eq.${caller.id}`)
    }

    let { data: rows, error } = await q
    if (error && /created_at/.test(error.message)) {
      // created_at ustuni yo'q eski bazalar
      const retry = await (isBoss
        ? admin.from('tasks').select('*')
        : admin.from('tasks').select('*').or(`assigned_to.eq.${caller.id},assigned_by.eq.${caller.id}`))
      rows = retry.data
      error = retry.error
    }
    if (error) throw new HttpError(500, error.message)

    // ismlar
    const nameIds = new Set<string>()
    for (const t of rows || []) {
      if (t.assigned_to) nameIds.add(String(t.assigned_to))
      if (t.assigned_by) nameIds.add(String(t.assigned_by))
    }
    const known = new Map(users.map(u => [String(u.id), u]))
    const missingIds = Array.from(nameIds).filter(id => !known.has(id))
    if (missingIds.length) {
      const { data } = await admin.from('profiles').select('*').in('id', missingIds)
      for (const p of data || []) known.set(String(p.id), p)
    }

    // jarimalar (vazifa bo'yicha)
    const fineByTask = new Map<string, any>()
    let ready = true
    if (rows?.length) {
      const { data: fines, error: fErr } = await admin
        .from('late_fines')
        .select('id, task_id, percent, status, cancel_reason')
        .eq('kind', 'task')
        .in('task_id', rows.map((t: any) => String(t.id)))
      if (fErr) ready = false
      for (const f of fines || []) fineByTask.set(String(f.task_id), f)
    }

    const now = Date.now()
    const tasks = (rows || []).map((t: any) => {
      const a: any = known.get(String(t.assigned_to))
      const b: any = known.get(String(t.assigned_by))
      const f = fineByTask.get(String(t.id))
      return {
        ...t,
        deadline: deadlineDate(t.deadline) ?? t.deadline ?? null,
        assignee_name: a?.name || a?.email || null,
        assignee_role: a?.role || null,
        assignee_branch: a?.branch_id ?? null,
        creator_name: b?.name || b?.email || null,
        self_created: !!t.assigned_by && String(t.assigned_by) === String(t.assigned_to),
        overdue: isTaskOverdue(t, now),
        fine: f ? { id: f.id, percent: Number(f.percent) || 0, status: f.status, cancel_reason: f.cancel_reason ?? null } : null,
      }
    })

    const me: any = known.get(caller.id) || (await admin.from('profiles').select('*').eq('id', caller.id).maybeSingle()).data
    if (me && !('task_fine_enabled' in me)) ready = false

    // muddat eslatmalari jadvali (013) bormi — faqat Direktor/CTO ga ko'rsatiladi
    let reminderHint: string | null = null
    if (isBoss) {
      const { error: rErr } = await admin.from('task_reminders').select('task_id').limit(1)
      if (rErr) reminderHint = REMINDER_HINT
    }

    return NextResponse.json({
      isBoss,
      me: caller.id,
      ready,
      setupHint: ready ? null : SETUP_HINT,
      reminderHint,
      retentionMonths: TASK_RETENTION_MONTHS,
      fineSettings: me && 'task_fine_enabled' in me
        ? { enabled: !!me.task_fine_enabled, percent: me.task_fine_percent != null ? Number(me.task_fine_percent) : DEFAULT_TASK_FINE_PERCENT }
        : null,
      users: isBoss
        ? users
            .filter(u => u.role !== 'director' || String(u.id) === caller.id)
            .map(u => ({
              id: u.id,
              name: u.name || u.email,
              role: u.role,
              branch_id: u.branch_id ?? null,
              task_fine_enabled: !!u.task_fine_enabled,
              task_fine_percent: u.task_fine_percent != null ? Number(u.task_fine_percent) : DEFAULT_TASK_FINE_PERCENT,
            }))
        : [],
      tasks,
    })
  } catch (e) {
    return errorResponse(e)
  }
}

// POST — yangi vazifa. Har bir xodim o'ziga, Direktor/CTO istalgan xodimga.
//  { title, description, deadline: 'YYYY-MM-DD', assigned_to?, is_locked? }
export async function POST(req: Request) {
  try {
    const caller = await getCaller(req)
    requirePermission(caller, 'tasks', 'view')
    const admin = getAdminClient()
    const body = await req.json().catch(() => ({}))

    const title = cleanText(body.title, 200)
    if (!title) throw new HttpError(400, 'Vazifa nomini kiriting')
    const description = cleanText(body.description, 2000)
    const deadline = String(body.deadline || '')
    if (!DATE_RE.test(deadline)) throw new HttpError(400, 'Muddatni (sana) kiriting')
    if (deadline < todayTashkent()) throw new HttpError(400, "Muddat o'tgan sana bo'lishi mumkin emas")

    let assignedTo = caller.id
    if (caller.isSuperAdmin && body.assigned_to) {
      if (!UUID_RE.test(String(body.assigned_to))) throw new HttpError(400, "Noto'g'ri xodim")
      assignedTo = String(body.assigned_to)
    }
    const { data: assignee } = await admin.from('profiles').select('*').eq('id', assignedTo).maybeSingle()
    if (!assignee) throw new HttpError(404, 'Xodim topilmadi')

    const { data, error } = await writeWithFallback(
      p => admin.from('tasks').insert(p).select().single(),
      {
        title,
        description,
        assigned_to: assignedTo,
        assigned_by: caller.id,
        status: 'pending',
        progress: 0,
        note: '',
        deadline,
        is_locked: caller.isSuperAdmin ? !!body.is_locked : false,
        branch_id: assignee.branch_id ?? null,
      }
    )
    if (error) throw new HttpError(500, error.message)

    if (assignedTo !== caller.id) {
      await notifyUsers(admin, [assignedTo], {
        type: 'task',
        title: '📋 Sizga yangi vazifa berildi',
        message: `"${title}" — muddati ${deadline}. Bergan: ${caller.name}`,
        link: '/dashboard/tasks',
      })
    }
    return NextResponse.json(data)
  } catch (e) {
    return errorResponse(e)
  }
}

// PATCH — vazifani yangilash
//  Ijrochi: status, progress, note (o'zi yaratgan bo'lsa — nomi va izohi ham)
//  Direktor/CTO: hammasi (muddat, ijrochi, KPI)
export async function PATCH(req: Request) {
  try {
    const caller = await getCaller(req)
    requirePermission(caller, 'tasks', 'view')
    const admin = getAdminClient()
    const body = await req.json().catch(() => ({}))
    const id = String(body.id || '')
    if (!id) throw new HttpError(400, 'id kerak')

    const { data: task } = await admin.from('tasks').select('*').eq('id', id).maybeSingle()
    if (!task) throw new HttpError(404, 'Vazifa topilmadi')

    const isBoss = caller.isSuperAdmin
    const isAssignee = String(task.assigned_to) === caller.id
    const isCreator = String(task.assigned_by) === caller.id
    if (!isBoss && !isAssignee && !isCreator) throw new HttpError(403, 'Bu vazifa sizga tegishli emas')

    const update: Record<string, unknown> = {}

    if (isBoss || isCreator) {
      if (body.title !== undefined) {
        const t = cleanText(body.title, 200)
        if (!t) throw new HttpError(400, 'Vazifa nomini kiriting')
        update.title = t
      }
      if (body.description !== undefined) update.description = cleanText(body.description, 2000)
    }

    if (isBoss) {
      if (body.deadline !== undefined) {
        if (!DATE_RE.test(String(body.deadline))) throw new HttpError(400, 'Muddatni (sana) kiriting')
        update.deadline = String(body.deadline)
      }
      if (body.assigned_to !== undefined) {
        if (!UUID_RE.test(String(body.assigned_to))) throw new HttpError(400, "Noto'g'ri xodim")
        update.assigned_to = String(body.assigned_to)
      }
      if (body.is_locked !== undefined) update.is_locked = !!body.is_locked
    } else if (body.deadline !== undefined && deadlineDate(task.deadline) !== String(body.deadline)) {
      throw new HttpError(403, "Muddatni faqat Direktor yoki CTO o'zgartira oladi")
    }

    if (isBoss || isAssignee) {
      if (body.note !== undefined) update.note = cleanText(body.note, 2000)
      if (body.progress !== undefined) {
        const p = Math.max(0, Math.min(100, Math.round(Number(body.progress) || 0)))
        update.progress = p
        if (body.status === undefined) update.status = p === 0 ? 'pending' : p === 100 ? 'completed' : 'in_progress'
      }
      if (body.status !== undefined) {
        if (!STATUSES.includes(String(body.status))) throw new HttpError(400, "Noto'g'ri holat")
        if (body.status === 'cancelled' && !isBoss) throw new HttpError(403, 'Vazifani faqat Direktor yoki CTO bekor qila oladi')
        update.status = body.status
        if (body.status === 'completed') update.progress = 100
      }
    }

    if (Object.keys(update).length === 0) throw new HttpError(400, "O'zgartirish yo'q")

    const { data, error } = await writeWithFallback(
      p => admin.from('tasks').update(p).eq('id', id).select().single(),
      update
    )
    if (error) throw new HttpError(500, error.message)

    if (isBoss && update.assigned_to && update.assigned_to !== task.assigned_to && update.assigned_to !== caller.id) {
      await notifyUsers(admin, [String(update.assigned_to)], {
        type: 'task',
        title: '📋 Sizga yangi vazifa berildi',
        message: `"${data.title}" — muddati ${deadlineDate(data.deadline) || '—'}. Bergan: ${caller.name}`,
        link: '/dashboard/tasks',
      })
    }
    return NextResponse.json(data)
  } catch (e) {
    return errorResponse(e)
  }
}

// DELETE ?id= — faqat Direktor/CTO. Vazifaning jarimasi ham o'chadi (maosh to'lanmagan bo'lsa).
export async function DELETE(req: Request) {
  try {
    const caller = await getCaller(req)
    if (!caller.isSuperAdmin) throw new HttpError(403, "Vazifani faqat Direktor yoki CTO o'chira oladi")
    const admin = getAdminClient()
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!id) throw new HttpError(400, 'id kerak')

    const { data: fine, error: fErr } = await admin
      .from('late_fines')
      .select('id, user_id, month')
      .eq('kind', 'task')
      .eq('task_id', id)
      .maybeSingle()
    if (!fErr && fine) {
      const { data: sal } = await admin
        .from('salaries')
        .select('status')
        .eq('user_id', fine.user_id)
        .eq('month', fine.month)
        .maybeSingle()
      if (sal?.status !== 'paid') await admin.from('late_fines').delete().eq('id', fine.id)
    }

    const { error } = await admin.from('tasks').delete().eq('id', id)
    if (error) throw new HttpError(500, error.message)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return errorResponse(e)
  }
}
