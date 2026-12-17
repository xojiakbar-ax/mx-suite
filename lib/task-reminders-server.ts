// =====================================================================
// Server: vazifa muddati eslatmalari (bildirishnomalar)
//   ⏰ ertaga tugaydi · ⏰ bugun tugaydi · ⚠️ muddati o'tdi
// Har bir eslatma bir marta yuboriladi (task_reminders jadvali — 013).
// Faqat API route'larda ishlatiladi.
// =====================================================================
import type { SupabaseClient } from '@supabase/supabase-js'
import { notifyUsers } from '@/lib/notify'
import {
  OVERDUE_REMINDER_DAYS,
  addDaysISO,
  deadlineDate,
  fmtDateUz,
  reminderStage,
  retentionCutoff,
  taskProgress,
  todayTashkent,
  type ReminderKind,
} from '@/lib/tasks'

const key = (taskId: string, kind: string, deadline: string) => `${taskId}|${kind}|${deadline}`

/** 013 ishga tushmagan bo'lsa — jim o'tib ketadi (asosiy ishga xalaqit bermaydi) */
export async function sendTaskReminders(admin: SupabaseClient, now: number = Date.now()) {
  const today = todayTashkent(new Date(now))
  const { data: tasks, error } = await admin
    .from('tasks')
    .select('*')
    .gte('deadline', addDaysISO(today, -(OVERDUE_REMINDER_DAYS + 1)))
    .lte('deadline', addDaysISO(today, 1))
    .limit(2000)
  if (error || !tasks?.length) return

  const due: { task: any; kind: ReminderKind; deadline: string }[] = []
  for (const t of tasks) {
    if (!t.assigned_to) continue
    const kind = reminderStage(t, now)
    const deadline = deadlineDate(t.deadline)
    if (kind && deadline) due.push({ task: t, kind, deadline })
  }
  if (!due.length) return

  const { data: sent, error: sErr } = await admin
    .from('task_reminders')
    .select('task_id, kind, deadline')
    .in('task_id', due.map(d => String(d.task.id)))
  if (sErr) return // 013 ishga tushirilmagan
  const already = new Set((sent || []).map((r: any) => key(String(r.task_id), r.kind, String(r.deadline ?? ''))))
  const todo = due.filter(d => !already.has(key(String(d.task.id), d.kind, d.deadline)))
  if (!todo.length) return

  // xodimlar (faol emaslarga yuborilmaydi)
  const ids = new Set<string>()
  for (const d of todo) {
    ids.add(String(d.task.assigned_to))
    if (d.task.assigned_by) ids.add(String(d.task.assigned_by))
  }
  const { data: profiles } = await admin.from('profiles').select('*').in('id', Array.from(ids))
  const pmap = new Map((profiles || []).map((p: any) => [String(p.id), p]))
  const active = (id: string) => {
    const p: any = pmap.get(id)
    return !!p && p.is_active !== false
  }

  // muddati o'tgan va jarima yozilgan vazifalar — xodimga jarima haqida alohida xabar borgan
  const overdueIds = todo.filter(d => d.kind === 'overdue').map(d => String(d.task.id))
  const fined = new Set<string>()
  if (overdueIds.length) {
    const { data: fines } = await admin.from('late_fines').select('task_id').eq('kind', 'task').in('task_id', overdueIds)
    for (const f of fines || []) fined.add(String(f.task_id))
  }

  for (const { task: t, kind, deadline } of todo) {
    // avval yozib qo'yamiz — boshqa server nusxasi bir vaqtda yuborgan bo'lsa, takrorlanmaydi
    const { error: insErr } = await admin.from('task_reminders').insert({
      task_id: String(t.id),
      kind,
      deadline,
      user_id: t.assigned_to,
    })
    if (insErr) continue

    const assignee = String(t.assigned_to)
    const assigner = t.assigned_by ? String(t.assigned_by) : null
    const title = String(t.title || '').slice(0, 150)
    const p = taskProgress(t)
    const date = fmtDateUz(deadline)

    if (kind === 'due_tomorrow' && active(assignee)) {
      await notifyUsers(admin, [assignee], {
        type: 'reminder',
        title: '⏰ Vazifa muddati ertaga tugaydi',
        message: `"${title}" — muddat: ${date} · bajarilishi: ${p}%`,
        link: '/dashboard/tasks',
      })
    } else if (kind === 'due_today' && active(assignee)) {
      await notifyUsers(admin, [assignee], {
        type: 'reminder',
        title: '⏰ Vazifa muddati bugun tugaydi',
        message: `"${title}" — bugun 23:59 gacha · bajarilishi: ${p}%`,
        link: '/dashboard/tasks',
      })
    } else if (kind === 'overdue') {
      if (active(assignee) && !fined.has(String(t.id))) {
        await notifyUsers(admin, [assignee], {
          type: 'task',
          title: '⚠️ Vazifa muddati o‘tdi',
          message: `"${title}" — muddat: ${date} · bajarilishi: ${p}%. Iltimos, tezroq yakunlang.`,
          link: '/dashboard/tasks',
        })
      }
      // vazifani boshqa odam (Direktor/CTO) bergan bo'lsa — unga ham
      if (assigner && assigner !== assignee && active(assigner)) {
        const a: any = pmap.get(assignee)
        await notifyUsers(admin, [assigner], {
          type: 'task',
          title: '⚠️ Xodim vazifani muddatida bajarmadi',
          message: `${a?.name || a?.email || '—'}: "${title}" — muddat: ${date} · bajarilishi: ${p}%`,
          link: '/dashboard/tasks',
        })
      }
    }
  }
}

/** Eski eslatma yozuvlarini tozalash (vazifalar bilan birga) */
export async function purgeOldReminders(admin: SupabaseClient) {
  await admin.from('task_reminders').delete().lt('sent_at', retentionCutoff().toISOString())
}
