// =====================================================================
// Server: vazifalarni 3 oydan keyin tozalash va muddati o'tgan vazifalarga jarima
// (faqat API route'larda ishlatiladi)
// =====================================================================
import type { SupabaseClient } from '@supabase/supabase-js'
import { notifyUsers } from '@/lib/notify'
import { formatMoney } from '@/lib/finance'
import { fineAmount } from '@/lib/work-schedule'
import { sendTaskReminders, purgeOldReminders } from '@/lib/task-reminders-server'
import {
  DEFAULT_TASK_FINE_PERCENT,
  deadlineDate,
  deadlineEnd,
  isTaskOverdue,
  retentionCutoff,
} from '@/lib/tasks'

let lastFineSweep = 0
let lastPurge = 0
let running: Promise<void> | null = null

/** 3 oydan eski vazifalarni o'chirish (jarimalar tarixi saqlanib qoladi). Soatiga ko'pi bilan 1 marta. */
async function purgeOldTasks(admin: SupabaseClient) {
  if (Date.now() - lastPurge < 60 * 60 * 1000) return
  lastPurge = Date.now()
  const { error } = await admin.from('tasks').delete().lt('created_at', retentionCutoff().toISOString())
  if (error) console.error('[tasks purge]', error.message)
  await purgeOldReminders(admin)
}

/** Muddati o'tgan vazifalar uchun jarima yozish. Takror yozilmaydi (har bir vazifaga bitta). */
async function fineOverdueTasks(admin: SupabaseClient) {
  const { data: tasks, error } = await admin
    .from('tasks')
    .select('*')
    .not('deadline', 'is', null)
    .gte('created_at', retentionCutoff().toISOString())
  if (error || !tasks?.length) return

  const now = Date.now()
  const overdue = tasks.filter((t: any) => t.assigned_to && isTaskOverdue(t, now))
  if (!overdue.length) return

  const userIds = Array.from(new Set(overdue.map((t: any) => String(t.assigned_to))))
  const { data: profiles, error: pErr } = await admin.from('profiles').select('*').in('id', userIds)
  if (pErr || !profiles?.length || !('task_fine_enabled' in profiles[0])) return
  const pmap = new Map(profiles.map((p: any) => [String(p.id), p]))

  const candidates = overdue.filter((t: any) => {
    const p: any = pmap.get(String(t.assigned_to))
    if (!p || !p.task_fine_enabled || p.role === 'director' || p.is_active === false) return false
    const end = deadlineEnd(t.deadline)!
    // jarima yoqilishidan oldin muddati o'tganlar jarimalanmaydi
    return !p.task_fine_since || end.getTime() > new Date(p.task_fine_since).getTime()
  })
  if (!candidates.length) return

  const { data: existing, error: eErr } = await admin
    .from('late_fines')
    .select('task_id')
    .eq('kind', 'task')
    .in('task_id', candidates.map((t: any) => String(t.id)))
  if (eErr) return // 011 ishlamagan
  const done = new Set((existing || []).map((f: any) => String(f.task_id)))

  for (const t of candidates) {
    if (done.has(String(t.id))) continue
    const p: any = pmap.get(String(t.assigned_to))
    const date = deadlineDate(t.deadline)!
    const month = date.slice(0, 7)
    const raw = Number(p.task_fine_percent)
    const percent = Number.isFinite(raw) && raw >= 0 ? raw : DEFAULT_TASK_FINE_PERCENT
    if (percent <= 0) continue

    const { error: insErr } = await admin.from('late_fines').insert({
      kind: 'task',
      user_id: p.id,
      user_name: p.name || p.email || 'User',
      branch_id: p.branch_id != null ? String(p.branch_id) : null,
      task_id: String(t.id),
      task_title: String(t.title || '').slice(0, 200),
      task_deadline: date,
      fine_date: date,
      month,
      late_minutes: 0,
      percent,
      status: 'active',
    })
    if (insErr) {
      if (!/duplicate|unique/i.test(insErr.message)) console.error('[task fine]', insErr.message)
      continue
    }

    const { data: salary } = await admin
      .from('salaries')
      .select('base_salary')
      .eq('user_id', p.id)
      .eq('month', month)
      .maybeSingle()
    const amount = salary ? fineAmount(salary.base_salary, percent) : null

    await notifyUsers(admin, [String(p.id)], {
      type: 'task',
      title: '📋 Vazifa muddatida bajarilmadi — jarima',
      message:
        `"${t.title}" — muddati ${date}. ` +
        `Jarima: oylikning ${percent}%` +
        (amount !== null ? ` — ${formatMoney(amount)}` : ' (maosh belgilanganda hisoblanadi)'),
      link: '/dashboard/tasks',
    })
  }
}

/**
 * Vazifalar bo'yicha avtomatik ishlar. Ko'pi bilan 30 soniyada bir marta ishlaydi,
 * xatolik asosiy so'rovni to'xtatmaydi.
 */
export async function sweepTasks(admin: SupabaseClient, force = false) {
  if (running) return running
  if (!force && Date.now() - lastFineSweep < 30 * 1000) return
  lastFineSweep = Date.now()
  running = (async () => {
    try {
      await purgeOldTasks(admin)
      await fineOverdueTasks(admin)
      // jarimadan keyin: jarima olgan xodimga "muddati o'tdi" xabari takrorlanmaydi
      await sendTaskReminders(admin)
    } catch (e) {
      console.error('[tasks sweep]', e)
    } finally {
      running = null
    }
  })()
  return running
}
