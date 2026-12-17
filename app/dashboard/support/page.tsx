'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { formatDistanceToNow } from 'date-fns'
import { uz, ru, enUS } from 'date-fns/locale'
import { getTxLang } from '@/lib/i18n-core'
import {
  Plus, LifeBuoy, Clock, CheckCircle2, AlertCircle, Loader2, Camera, X, Search, Send,
  Trash2, RotateCcw, Lock, Wrench, Inbox, ImageIcon,
} from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { api } from '@/lib/api-client'
import { useAccess } from '@/lib/access-store'
import { useNotifications } from '@/lib/notifications-client'
import { cn } from '@/lib/utils'
import { tx, uiLocale, useLang } from '@/lib/i18n'

type Status = 'open' | 'in_progress' | 'resolved' | 'closed'
type Priority = 'low' | 'medium' | 'high' | 'urgent'

interface Reply {
  id: string
  user_id: string
  user_name: string
  role?: string
  is_admin?: boolean
  message: string
  created_at: string
}

interface Ticket {
  id: string
  user_id: string
  user_name: string
  user_role?: string | null
  subject: string
  message: string
  status: Status
  priority: Priority
  category?: string | null
  attachments: string[]
  replies: Reply[]
  handled_by_name?: string | null
  resolved_at?: string | null
  created_at: string
  updated_at?: string
}

const STATUS: Record<Status, { label: string; cls: string; icon: React.ElementType }> = {
  open: { get label() { return tx("Yangi") }, cls: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400', icon: AlertCircle },
  in_progress: { get label() { return tx("Ishlanmoqda") }, cls: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400', icon: Wrench },
  resolved: { get label() { return tx("Hal qilindi") }, cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400', icon: CheckCircle2 },
  closed: { get label() { return tx("Yopilgan") }, cls: 'bg-muted text-muted-foreground', icon: Lock },
}

const PRIORITY: Record<Priority, { label: string; cls: string }> = {
  low: { get label() { return tx("Past") }, cls: 'text-slate-500' },
  medium: { get label() { return tx("O'rta") }, cls: 'text-blue-600' },
  high: { get label() { return tx("Yuqori") }, cls: 'text-orange-600' },
  urgent: { get label() { return tx("Shoshilinch") }, cls: 'text-red-600 font-semibold' },
}

const CATEGORY: Record<string, string> = {
  get technical() { return tx("💻 Kompyuter / texnika") },
  get equipment() { return tx("🖨 Jihoz (printer, proyektor)") },
  get internet() { return tx("🌐 Internet / tarmoq") },
  get software() { return tx("🧩 Dastur / sayt") },
  get room() { return tx("🏫 Xona / bino") },
  get other() { return tx("📌 Boshqa") },
}

const ago = (iso?: string | null) => {
  if (!iso) return ''
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true, locale: getTxLang() === 'ru' ? ru : getTxLang() === 'en' ? enUS : uz })
  } catch {
    return ''
  }
}

/** Rasmni brauzerda kichraytirish (max 1600px, JPEG) */
function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error(tx("Rasmni o'qib bo'lmadi")))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error(tx("Rasm formati noto'g'ri")))
      img.onload = () => {
        const max = 1600
        const scale = Math.min(1, max / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        const ctx = canvas.getContext('2d')
        if (!ctx) return resolve(String(reader.result))
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', 0.82))
      }
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

const emptyForm = { subject: '', message: '', category: 'technical', priority: 'medium' as Priority, image: '' }

export default function SupportPage() {
  useLang()
  const { branchFilter, activeBranchId, roleLabel } = useAccess()
  const unread = useNotifications(s => s.unread)
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [isAdmin, setIsAdmin] = useState(false)
  const [meId, setMeId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [filter, setFilter] = useState<'all' | 'active' | Status>('active')
  const [search, setSearch] = useState('')

  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [sending, setSending] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const [activeId, setActiveId] = useState<string | null>(null)
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const qs = branchFilter ? `?branch=${branchFilter}` : ''
      const res = await api<{ isAdmin: boolean; me: { id: string }; tickets: Ticket[] }>(`/api/support-tickets${qs}`)
      setTickets(res.tickets)
      setIsAdmin(res.isAdmin)
      setMeId(res.me.id)
      setError('')
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [branchFilter])

  useEffect(() => {
    load()
  }, [load, activeBranchId])

  // yangi bildirishnoma (yangi muammo / javob) — yangilash
  useEffect(() => {
    if (!loading) load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread])

  const active = tickets.find(t => t.id === activeId) || null

  const counts = useMemo(() => {
    const c = { all: tickets.length, open: 0, in_progress: 0, resolved: 0, closed: 0 }
    tickets.forEach(t => (c[t.status] += 1))
    return c
  }, [tickets])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return tickets.filter(t => {
      if (filter === 'active' && !(t.status === 'open' || t.status === 'in_progress')) return false
      if (filter !== 'all' && filter !== 'active' && t.status !== filter) return false
      if (!q) return true
      return [t.subject, t.message, t.user_name].some(v => v?.toLowerCase().includes(q))
    })
  }, [tickets, filter, search])

  // ---------------- amallar ----------------
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) return toast.error(tx("Faqat rasm yuklash mumkin"))
    try {
      const dataUrl = await compressImage(file)
      setForm(f => ({ ...f, image: dataUrl }))
    } catch (err: any) {
      toast.error(err.message)
    }
  }

  const create = async () => {
    if (form.subject.trim().length < 3) return toast.error(tx("Muammo nomini yozing"))
    if (form.message.trim().length < 5) return toast.error(tx("Muammoni batafsil yozing"))
    setSending(true)
    try {
      await api('/api/support-tickets', { method: 'POST', body: form })
      toast.success(tx("Muammo yuborildi. Direktor va CTO ga xabar bordi"))
      setForm(emptyForm)
      setOpen(false)
      setFilter('active')
      load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSending(false)
    }
  }

  const patch = async (body: Record<string, unknown>, okText: string) => {
    if (!active) return
    setBusy(true)
    try {
      const updated = await api<Ticket>('/api/support-tickets', { method: 'PATCH', body: { id: active.id, ...body } })
      setTickets(list => list.map(t => (t.id === updated.id ? updated : t)))
      if (body.reply) setReply('')
      toast.success(okText)
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!active || !confirm(tx("Muammoni o'chirasizmi?"))) return
    setBusy(true)
    try {
      await api(`/api/support-tickets?id=${active.id}`, { method: 'DELETE' })
      setTickets(list => list.filter(t => t.id !== active.id))
      setActiveId(null)
      toast.success(tx("O'chirildi"))
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  // ---------------- UI ----------------
  const statCards = [
    { key: 'all' as const, label: tx("Jami"), value: counts.all, icon: LifeBuoy, cls: 'bg-slate-500/10 text-slate-600' },
    { key: 'open' as const, label: tx("Yangi"), value: counts.open, icon: AlertCircle, cls: 'bg-blue-500/10 text-blue-600' },
    { key: 'in_progress' as const, label: tx("Ishlanmoqda"), value: counts.in_progress, icon: Clock, cls: 'bg-amber-500/10 text-amber-600' },
    { key: 'resolved' as const, label: tx("Hal qilingan"), value: counts.resolved, icon: CheckCircle2, cls: 'bg-emerald-500/10 text-emerald-600' },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <LifeBuoy className="w-6 h-6 text-primary" /> {tx("Qo'llab-quvvatlash")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isAdmin
              ? tx("Xodimlar yuborgan muammolar. Javob yozing va holatini yangilang — xodimga xabar boradi.")
              : tx("Muammo yoki taklifingizni yozing — Direktor va CTO ga darhol xabar boradi.")}
          </p>
        </div>
        <Button className="rounded-xl gap-2" onClick={() => setOpen(true)}>
          <Plus className="w-4 h-4" /> {tx("Muammo yuborish")}
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map(s => (
          <button key={s.key} type="button" onClick={() => setFilter(s.key)} className="text-left">
            <Card className={cn('rounded-2xl transition hover:shadow-md', filter === s.key && 'ring-2 ring-primary')}>
              <CardContent className="p-4 flex items-center gap-3">
                <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center', s.cls)}>
                  <s.icon className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">{s.label}</p>
                  <p className="text-xl font-bold">{s.value}</p>
                </div>
              </CardContent>
            </Card>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder={tx("Qidirish...")} className="pl-9 rounded-xl" />
        </div>
        <Select value={filter} onValueChange={v => setFilter(v as any)}>
          <SelectTrigger className="w-full sm:w-48 rounded-xl">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="active">{tx("Faol (yangi + ishlanmoqda)")}</SelectItem>
            <SelectItem value="all">{tx("Hammasi")}</SelectItem>
            <SelectItem value="open">{tx("Yangi")}</SelectItem>
            <SelectItem value="in_progress">{tx("Ishlanmoqda")}</SelectItem>
            <SelectItem value="resolved">{tx("Hal qilingan")}</SelectItem>
            <SelectItem value="closed">{tx("Yopilgan")}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {loading ? (
        <div className="flex min-h-[30vh] items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" /> {tx("Yuklanmoqda...")}
        </div>
      ) : error ? (
        <Card className="rounded-2xl border-destructive/40">
          <CardContent className="p-6 space-y-3">
            <p className="font-medium text-destructive">{tx("Xatolik:")} {error}</p>
            <Button variant="outline" className="rounded-xl" onClick={load}>{tx("Qayta urinish")}</Button>
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed p-12 text-center text-sm text-muted-foreground">
          <Inbox className="w-10 h-10 mx-auto mb-2 opacity-40" />
          {tx("Muammolar yo'q")}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map(t => {
            const s = STATUS[t.status] || STATUS.open
            return (
              <Card
                key={t.id}
                role="button"
                tabIndex={0}
                onClick={() => { setActiveId(t.id); setReply('') }}
                onKeyDown={e => e.key === 'Enter' && setActiveId(t.id)}
                className="rounded-2xl cursor-pointer transition hover:shadow-lg hover:-translate-y-0.5"
              >
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-semibold truncate">{t.subject}</h3>
                      <p className="text-xs text-muted-foreground">
                        {isAdmin && <>{t.user_name} · </>}
                        {CATEGORY[t.category || 'other'] || CATEGORY.other} · {ago(t.created_at)}
                      </p>
                    </div>
                    <Badge className={cn('rounded-lg gap-1 flex-shrink-0 hover:opacity-100', s.cls)}>
                      <s.icon className="w-3.5 h-3.5" /> {s.label}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground line-clamp-2">{t.message}</p>
                  <div className="flex items-center justify-between text-xs">
                    <span className={PRIORITY[t.priority]?.cls}>● {PRIORITY[t.priority]?.label || t.priority}</span>
                    <span className="flex items-center gap-3 text-muted-foreground">
                      {t.attachments.length > 0 && <span className="flex items-center gap-1"><ImageIcon className="w-3.5 h-3.5" /> {tx("rasm")}</span>}
                      {t.replies.length > 0 && <span>💬 {t.replies.length}</span>}
                    </span>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* YANGI MUAMMO */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rounded-2xl sm:max-w-lg max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{tx("Yangi muammo")}</DialogTitle>
            <DialogDescription>{tx("Muammoni yozing, kerak bo'lsa rasm qo'shing.")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>{tx("Muammo nomi")}</Label>
              <Input
                value={form.subject}
                onChange={e => setForm({ ...form, subject: e.target.value })}
                placeholder={tx("Masalan: 3-xonada proyektor ishlamayapti")}
                className="rounded-xl"
                maxLength={200}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{tx("Turi")}</Label>
                <Select value={form.category} onValueChange={v => setForm({ ...form, category: v })}>
                  <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(CATEGORY).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>{tx("Muhimligi")}</Label>
                <Select value={form.priority} onValueChange={v => setForm({ ...form, priority: v as Priority })}>
                  <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(PRIORITY) as Priority[]).map(k => <SelectItem key={k} value={k}>{PRIORITY[k].label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>{tx("Batafsil")}</Label>
              <Textarea
                value={form.message}
                onChange={e => setForm({ ...form, message: e.target.value })}
                placeholder={tx("Nima bo'ldi, qachondan beri, qayerda...")}
                className="rounded-xl min-h-[110px]"
                maxLength={4000}
              />
            </div>

            <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFile} />
            {form.image ? (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={form.image} alt="" className="w-full max-h-60 object-contain rounded-xl bg-muted" />
                <Button
                  size="icon"
                  variant="secondary"
                  className="absolute top-2 right-2 h-8 w-8 rounded-full"
                  onClick={() => setForm({ ...form, image: '' })}
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            ) : (
              <Button type="button" variant="outline" className="w-full h-11 rounded-xl gap-2" onClick={() => fileRef.current?.click()}>
                <Camera className="w-4 h-4" /> {tx("Rasm qo'shish (kamera / galereya)")}
              </Button>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="rounded-xl" onClick={() => setOpen(false)}>{tx("Bekor qilish")}</Button>
            <Button className="rounded-xl gap-2" onClick={create} disabled={sending}>
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {tx("Yuborish")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* TAFSILOT */}
      <Dialog open={!!active} onOpenChange={v => !v && setActiveId(null)}>
        <DialogContent className="rounded-2xl sm:max-w-2xl max-h-[92vh] overflow-y-auto">
          {active && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2 pr-6">
                  <DialogTitle className="mr-auto">{active.subject}</DialogTitle>
                  <Badge className={cn('rounded-lg hover:opacity-100', STATUS[active.status].cls)}>{STATUS[active.status].label}</Badge>
                </div>
                <DialogDescription>
                  {active.user_name}
                  {active.user_role ? ` (${roleLabel(active.user_role)})` : ''} · {CATEGORY[active.category || 'other']} ·{' '}
                  <span className={PRIORITY[active.priority]?.cls}>{PRIORITY[active.priority]?.label}</span> ·{' '}
                  {new Date(active.created_at).toLocaleString(uiLocale())}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div className="rounded-xl bg-muted/60 p-4 text-sm whitespace-pre-wrap break-words">{active.message}</div>

                {active.attachments.map((url, i) => (
                  <a key={i} href={url} target="_blank" rel="noreferrer" className="block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt="" className="w-full max-h-80 object-contain rounded-xl bg-muted" />
                  </a>
                ))}

                {/* SUHBAT */}
                <div className="space-y-3">
                  <p className="text-sm font-medium">{tx("Javoblar")} {active.replies.length > 0 && `(${active.replies.length})`}</p>
                  {active.replies.length === 0 && (
                    <p className="text-sm text-muted-foreground">{tx("Hali javob yo'q.")}</p>
                  )}
                  {active.replies.map(r => {
                    const mine = r.user_id === meId
                    return (
                      <div key={r.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                        <div className={cn('max-w-[85%] rounded-2xl px-4 py-2.5 text-sm', mine ? 'bg-primary text-primary-foreground' : r.is_admin ? 'bg-amber-100 dark:bg-amber-500/15' : 'bg-muted')}>
                          <p className={cn('text-xs font-semibold mb-0.5', mine ? 'text-primary-foreground/80' : 'text-muted-foreground')}>
                            {r.user_name}{r.is_admin ? ` · ${roleLabel(r.role)}` : ''}
                          </p>
                          <p className="whitespace-pre-wrap break-words">{r.message}</p>
                          <p className={cn('text-[10px] mt-1', mine ? 'text-primary-foreground/70' : 'text-muted-foreground')}>{ago(r.created_at)}</p>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {active.status !== 'closed' && (
                  <div className="flex gap-2">
                    <Textarea
                      value={reply}
                      onChange={e => setReply(e.target.value)}
                      placeholder={isAdmin ? tx("Javob yozing...") : tx("Qo'shimcha ma'lumot yozing...")}
                      className="rounded-xl min-h-[44px]"
                      rows={2}
                      maxLength={2000}
                    />
                    <Button className="rounded-xl self-end" size="icon" disabled={busy || !reply.trim()} onClick={() => patch({ reply }, tx("Javob yuborildi"))}>
                      <Send className="w-4 h-4" />
                    </Button>
                  </div>
                )}

                {active.handled_by_name && (
                  <p className="text-xs text-muted-foreground">{tx("Mas'ul:")} {active.handled_by_name}{active.resolved_at ? ` · ${new Date(active.resolved_at).toLocaleString(uiLocale())}` : ''}</p>
                )}
              </div>

              <DialogFooter className="flex-wrap gap-2 sm:justify-between">
                <div>
                  {(isAdmin || (active.user_id === meId && active.status === 'open')) && (
                    <Button variant="ghost" className="rounded-xl text-red-500 gap-1.5" disabled={busy} onClick={remove}>
                      <Trash2 className="w-4 h-4" /> {tx("O'chirish")}
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {isAdmin ? (
                    <>
                      {active.status !== 'in_progress' && active.status !== 'closed' && (
                        <Button variant="outline" className="rounded-xl gap-1.5" disabled={busy} onClick={() => patch({ status: 'in_progress' }, tx("Holat: ishlanmoqda"))}>
                          <Wrench className="w-4 h-4" /> {tx("Ishlanmoqda")}
                        </Button>
                      )}
                      {active.status !== 'resolved' && active.status !== 'closed' && (
                        <Button className="rounded-xl gap-1.5 bg-emerald-600 hover:bg-emerald-700" disabled={busy} onClick={() => patch({ status: 'resolved', ...(reply.trim() ? { reply } : {}) }, tx("Hal qilindi — xodimga xabar bordi"))}>
                          <CheckCircle2 className="w-4 h-4" /> {tx("Hal qilindi")}
                        </Button>
                      )}
                      {active.status !== 'closed' ? (
                        <Button variant="outline" className="rounded-xl gap-1.5" disabled={busy} onClick={() => patch({ status: 'closed' }, tx("Yopildi"))}>
                          <Lock className="w-4 h-4" /> {tx("Yopish")}
                        </Button>
                      ) : (
                        <Button variant="outline" className="rounded-xl gap-1.5" disabled={busy} onClick={() => patch({ status: 'open' }, tx("Qayta ochildi"))}>
                          <RotateCcw className="w-4 h-4" /> {tx("Qayta ochish")}
                        </Button>
                      )}
                    </>
                  ) : active.user_id === meId ? (
                    <>
                      {(active.status === 'resolved' || active.status === 'closed') && (
                        <Button variant="outline" className="rounded-xl gap-1.5" disabled={busy} onClick={() => patch({ status: 'open' }, tx("Qayta ochildi"))}>
                          <RotateCcw className="w-4 h-4" /> {tx("Hal bo'lmadi — qayta ochish")}
                        </Button>
                      )}
                      {active.status !== 'closed' && (
                        <Button variant="outline" className="rounded-xl gap-1.5" disabled={busy} onClick={() => patch({ status: 'closed' }, tx("Yopildi"))}>
                          <Lock className="w-4 h-4" /> {tx("Yopish")}
                        </Button>
                      )}
                    </>
                  ) : null}
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
