import { NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import {
  getAdminClient,
  getCaller,
  resolveBranchScope,
  errorResponse,
  HttpError,
} from '@/lib/supabase/admin'
import { notifySuperAdmins, notifyUsers } from '@/lib/notify'

export const dynamic = 'force-dynamic'

const ID_OK = /^[0-9a-zA-Z-]{1,64}$/
const STATUSES = ['open', 'in_progress', 'resolved', 'closed'] as const
const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const
const CATEGORIES = ['technical', 'equipment', 'internet', 'software', 'room', 'other'] as const
const BUCKET = 'support'
const MAX_IMAGE_BYTES = 3 * 1024 * 1024

const STATUS_LABEL: Record<string, string> = {
  open: 'Yangi',
  in_progress: 'Ishlanmoqda',
  resolved: 'Hal qilindi',
  closed: 'Yopildi',
}

function migrationHint(message: string) {
  if (/column .* does not exist|schema cache|could not find|violates check constraint/i.test(message)) {
    return "Bazani yangilash kerak: scripts/008_salary_budget_support_notifications.sql ni Supabase SQL Editor'da ishga tushiring."
  }
  return message
}

function normalize(t: any) {
  return {
    ...t,
    status: t.status === 'pending' ? 'open' : t.status,
    attachments: Array.isArray(t.attachments) ? t.attachments : [],
    replies: Array.isArray(t.replies) ? t.replies : [],
  }
}

/** data:image/...;base64 -> storage URL (bucket bo'lmasa yaratiladi) */
async function uploadImage(dataUrl: string, userId: string): Promise<string> {
  const m = /^data:(image\/(png|jpe?g|webp|gif));base64,(.+)$/i.exec(dataUrl)
  if (!m) throw new HttpError(400, "Rasm formati noto'g'ri")
  const buf = Buffer.from(m[3], 'base64')
  if (buf.length > MAX_IMAGE_BYTES) throw new HttpError(400, 'Rasm hajmi 3 MB dan oshmasin')

  const admin = getAdminClient()
  const ext = m[2].toLowerCase().replace('jpeg', 'jpg')
  const path = `${userId}/${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`

  let up = await admin.storage.from(BUCKET).upload(path, buf, { contentType: m[1], upsert: false })
  if (up.error && /not found|does not exist/i.test(up.error.message)) {
    await admin.storage.createBucket(BUCKET, { public: true }).catch(() => {})
    up = await admin.storage.from(BUCKET).upload(path, buf, { contentType: m[1], upsert: false })
  }
  if (up.error) {
    // storage ishlamasa ham muammo yo'qolmasin — rasmni to'g'ridan-to'g'ri saqlaymiz
    console.error('[support] upload', up.error.message)
    return dataUrl
  }
  return admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}

// GET — Director/CTO: hammasi (?status=&branch=), boshqalar: faqat o'zi yuborganlar
export async function GET(req: Request) {
  try {
    const caller = await getCaller(req)
    const params = new URL(req.url).searchParams
    let q = getAdminClient().from('support_tickets').select('*').order('created_at', { ascending: false }).limit(300)

    if (caller.isSuperAdmin) {
      const branch = resolveBranchScope(caller, params.get('branch'))
      if (branch) q = q.eq('branch_id', branch)
    } else {
      q = q.eq('user_id', caller.id)
    }

    const { data, error } = await q
    if (error) throw new HttpError(500, migrationHint(error.message))
    return NextResponse.json({
      isAdmin: caller.isSuperAdmin,
      me: { id: caller.id, name: caller.name },
      tickets: (data || []).map(normalize),
    })
  } catch (e) {
    return errorResponse(e)
  }
}

// POST — yangi muammo: { subject, message, priority, category, image? (dataURL) }
export async function POST(req: Request) {
  try {
    const caller = await getCaller(req)
    const admin = getAdminClient()
    const body = await req.json().catch(() => ({}))

    const subject = String(body.subject || '').trim()
    const message = String(body.message || '').trim()
    if (subject.length < 3) throw new HttpError(400, 'Muammo nomini yozing (kamida 3 ta belgi)')
    if (message.length < 5) throw new HttpError(400, 'Muammoni batafsil yozing (kamida 5 ta belgi)')

    const priority = (PRIORITIES as readonly string[]).includes(body.priority) ? body.priority : 'medium'
    const category = (CATEGORIES as readonly string[]).includes(body.category) ? body.category : 'other'

    const attachments: string[] = []
    if (typeof body.image === 'string' && body.image.startsWith('data:')) {
      attachments.push(await uploadImage(body.image, caller.id))
    }

    const { data, error } = await admin
      .from('support_tickets')
      .insert({
        user_id: caller.id,
        user_name: caller.name,
        user_role: caller.role,
        branch_id: caller.branchId,
        subject: subject.slice(0, 200),
        message: message.slice(0, 4000),
        priority,
        category,
        attachments,
        replies: [],
        status: 'open',
      })
      .select()
      .maybeSingle()
    if (error) throw new HttpError(500, migrationHint(error.message))

    await notifySuperAdmins(
      admin,
      {
        type: 'support',
        title: priority === 'urgent' || priority === 'high' ? '🚨 Shoshilinch muammo' : '🛠 Yangi muammo',
        message: `${caller.name}: ${subject.slice(0, 150)}`,
        link: '/dashboard/support',
        image: attachments[0]?.startsWith('http') ? attachments[0] : null,
      },
      caller.id
    )

    return NextResponse.json(normalize(data))
  } catch (e) {
    return errorResponse(e)
  }
}

// PATCH — { id, status?, reply? }
//   Director/CTO: holatni o'zgartiradi va javob yozadi
//   Muallif: javob yozadi, "yopildi" yoki qayta ochadi
export async function PATCH(req: Request) {
  try {
    const caller = await getCaller(req)
    const admin = getAdminClient()
    const body = await req.json().catch(() => ({}))
    const id = String(body.id || '')
    if (!ID_OK.test(id)) throw new HttpError(400, 'id kerak')

    const { data: raw } = await admin.from('support_tickets').select('*').eq('id', id).maybeSingle()
    if (!raw) throw new HttpError(404, 'Muammo topilmadi')
    const ticket = normalize(raw)

    const isOwner = String(ticket.user_id) === caller.id
    if (!caller.isSuperAdmin && !isOwner) throw new HttpError(403, "Bu muammoga ruxsatingiz yo'q")

    const update: Record<string, unknown> = {}

    // holat
    if (body.status !== undefined) {
      const status = String(body.status)
      if (!(STATUSES as readonly string[]).includes(status)) throw new HttpError(400, "Holat noto'g'ri")
      if (!caller.isSuperAdmin) {
        // muallif faqat yopishi yoki qayta ochishi mumkin
        const allowed = (status === 'closed') || (status === 'open' && ['resolved', 'closed'].includes(ticket.status))
        if (!allowed) throw new HttpError(403, "Holatni faqat Direktor yoki CTO o'zgartiradi")
      }
      if (status !== ticket.status) {
        update.status = status
        update.resolved_at = status === 'resolved' || status === 'closed' ? new Date().toISOString() : null
        if (caller.isSuperAdmin) {
          update.handled_by = caller.id
          update.handled_by_name = caller.name
        }
      }
    }

    // javob
    const reply = String(body.reply || '').trim()
    if (reply) {
      if (ticket.status === 'closed' && !update.status) throw new HttpError(400, 'Muammo yopilgan — avval qayta oching')
      update.replies = [
        ...ticket.replies,
        {
          id: randomUUID(),
          user_id: caller.id,
          user_name: caller.name,
          role: caller.role,
          is_admin: caller.isSuperAdmin,
          message: reply.slice(0, 2000),
          created_at: new Date().toISOString(),
        },
      ]
      // rahbar birinchi marta javob yozsa — avtomatik "ishlanmoqda"
      if (caller.isSuperAdmin && ticket.status === 'open' && !update.status) {
        update.status = 'in_progress'
        update.handled_by = caller.id
        update.handled_by_name = caller.name
      }
    }

    if (Object.keys(update).length === 0) throw new HttpError(400, "O'zgarish yo'q")

    const { data, error } = await admin.from('support_tickets').update(update).eq('id', id).select().maybeSingle()
    if (error) throw new HttpError(500, migrationHint(error.message))

    // bildirishnomalar
    const newStatus = update.status as string | undefined
    const parts: string[] = []
    if (newStatus) parts.push(`Holat: ${STATUS_LABEL[newStatus] || newStatus}`)
    if (reply) parts.push(`Javob: ${reply.slice(0, 150)}`)

    if (caller.isSuperAdmin && !isOwner) {
      await notifyUsers(admin, [String(ticket.user_id)], {
        type: 'support',
        title: newStatus === 'resolved' ? '✅ Muammongiz hal qilindi' : `💬 "${ticket.subject.slice(0, 60)}" bo'yicha yangilanish`,
        message: `${caller.name} — ${parts.join('. ')}`,
        link: '/dashboard/support',
      })
    } else {
      await notifySuperAdmins(
        admin,
        {
          type: 'support',
          title: `💬 ${caller.name}: "${ticket.subject.slice(0, 60)}"`,
          message: parts.join('. ') || 'Yangilanish',
          link: '/dashboard/support',
        },
        caller.id
      )
    }

    return NextResponse.json(normalize(data))
  } catch (e) {
    return errorResponse(e)
  }
}

// DELETE — ?id=   Director/CTO istalganini, muallif faqat hali ko'rilmagan (yangi) muammosini
export async function DELETE(req: Request) {
  try {
    const caller = await getCaller(req)
    const admin = getAdminClient()
    const id = new URL(req.url).searchParams.get('id') || ''
    if (!ID_OK.test(id)) throw new HttpError(400, 'id kerak')

    const { data: raw } = await admin.from('support_tickets').select('*').eq('id', id).maybeSingle()
    if (!raw) throw new HttpError(404, 'Muammo topilmadi')
    const ticket = normalize(raw)
    const isOwner = String(ticket.user_id) === caller.id
    if (!caller.isSuperAdmin) {
      if (!isOwner) throw new HttpError(403, "Ruxsat yo'q")
      if (ticket.status !== 'open') throw new HttpError(400, "Ko'rib chiqilayotgan muammoni o'chirib bo'lmaydi — yoping")
    }

    const { error } = await admin.from('support_tickets').delete().eq('id', id)
    if (error) throw new HttpError(500, error.message)

    // storage dagi rasmni ham o'chiramiz
    for (const url of ticket.attachments as string[]) {
      const marker = `/object/public/${BUCKET}/`
      const i = typeof url === 'string' ? url.indexOf(marker) : -1
      if (i >= 0) await admin.storage.from(BUCKET).remove([url.slice(i + marker.length)]).catch(() => {})
    }
    return NextResponse.json({ ok: true })
  } catch (e) {
    return errorResponse(e)
  }
}
