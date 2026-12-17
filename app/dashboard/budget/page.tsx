'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  Wallet, Plus, CheckCircle2, XCircle, Clock, Loader2, Ban, HandCoins, Inbox, CalendarDays, MessageSquare,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { api } from '@/lib/api-client'
import { useAccess } from '@/lib/access-store'
import { useNotifications } from '@/lib/notifications-client'
import { MoneyInput } from '@/components/finance/money-input'
import { ADVANCE_MONTHLY_LIMIT, formatMoney, monthLabel } from '@/lib/finance'
import { cn } from '@/lib/utils'
import { tx, uiLocale, useLang } from '@/lib/i18n'

interface Req {
  id: string
  user_id: string
  user_name: string
  user_role?: string | null
  amount: number
  reason?: string | null
  note?: string | null
  month?: string | null
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'
  reviewed_by_name?: string | null
  review_note?: string | null
  reviewed_at?: string | null
  created_at: string
}

interface BudgetData {
  isAdmin: boolean
  me: { id: string; name: string }
  month: string
  limit: number
  used: number
  approved: number
  pending: number
  remaining: number
  requests: Req[]
}

const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString(uiLocale(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''

export default function BudgetPage() {
  useLang()
  const { branchFilter, activeBranchId, roleLabel } = useAccess()
  const unread = useNotifications(s => s.unread)
  const [data, setData] = useState<BudgetData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // so'rov formasi
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState(0)
  const [reason, setReason] = useState('')
  const [sending, setSending] = useState(false)

  // ko'rib chiqish
  const [review, setReview] = useState<{ req: Req; action: 'approve' | 'reject' } | null>(null)
  const [reviewNote, setReviewNote] = useState('')
  const [reviewing, setReviewing] = useState(false)
  const [filter, setFilter] = useState<'all' | Req['status']>('all')

  const load = useCallback(async () => {
    try {
      const qs = branchFilter ? `?branch=${branchFilter}` : ''
      const res = await api<BudgetData>(`/api/budget-requests${qs}`)
      setData(res)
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

  // yangi bildirishnoma kelsa (yangi so'rov / javob) — ro'yxatni yangilaymiz
  useEffect(() => {
    if (data) load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread])

  const remaining = data?.remaining ?? ADVANCE_MONTHLY_LIMIT
  const limit = data?.limit ?? ADVANCE_MONTHLY_LIMIT
  const amountError =
    amount > 0 && amount < 10_000
      ? tx("Eng kam summa — 10 000 so'm")
      : amount > remaining
        ? remaining > 0
          ? tx("Bu oy yana {v0} gacha so'rashingiz mumkin", { v0: formatMoney(remaining) })
          : tx("Bu oy uchun limit tugagan")
        : ''

  const submit = async () => {
    if (!amount) return toast.error(tx("Summani kiriting"))
    if (amountError) return toast.error(amountError)
    if (reason.trim().length < 5) return toast.error(tx("Nima uchun kerakligini yozing"))
    setSending(true)
    try {
      await api('/api/budget-requests', { method: 'POST', body: { amount, reason } })
      toast.success(tx("So'rov yuborildi. Direktor va CTO ga xabar bordi"))
      setOpen(false)
      setAmount(0)
      setReason('')
      load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setSending(false)
    }
  }

  const cancel = async (r: Req) => {
    if (!confirm(tx("{v0} so'rovingizni bekor qilasizmi?", { v0: formatMoney(r.amount) }))) return
    try {
      await api(`/api/budget-requests?id=${r.id}`, { method: 'DELETE' })
      toast.success(tx("So'rov bekor qilindi"))
      load()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const doReview = async () => {
    if (!review) return
    if (review.action === 'reject' && reviewNote.trim().length < 3) return toast.error(tx("Rad etish sababini yozing"))
    setReviewing(true)
    try {
      await api('/api/budget-requests', {
        method: 'PATCH',
        body: { id: review.req.id, action: review.action, note: reviewNote },
      })
      toast.success(review.action === 'approve' ? tx("Tasdiqlandi — xodimga xabar yuborildi") : tx("Rad etildi — xodimga xabar yuborildi"))
      setReview(null)
      setReviewNote('')
      load()
    } catch (e: any) {
      toast.error(e.message)
      load()
    } finally {
      setReviewing(false)
    }
  }

  const myRequests = useMemo(() => (data?.requests || []).filter(r => r.user_id === data?.me.id), [data])
  const pendingForMe = useMemo(
    () => (data?.isAdmin ? data.requests.filter(r => r.status === 'pending' && r.user_id !== data.me.id) : []),
    [data]
  )
  /** xodimning shu oydagi tasdiqlangan avanslari (rahbarga qaror uchun) */
  const approvedByUserMonth = useMemo(() => {
    const m: Record<string, number> = {}
    for (const r of data?.requests || []) {
      if (r.status === 'approved') m[`${r.user_id}|${r.month}`] = (m[`${r.user_id}|${r.month}`] || 0) + Number(r.amount)
    }
    return m
  }, [data])

  const allFiltered = (data?.requests || []).filter(r => filter === 'all' || r.status === filter)

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> {tx("Yuklanmoqda...")}
      </div>
    )
  }

  if (error && !data) {
    return (
      <Card className="rounded-2xl border-destructive/40">
        <CardContent className="p-6 space-y-3">
          <p className="font-medium text-destructive">{tx("Xatolik:")} {error}</p>
          <Button variant="outline" className="rounded-xl" onClick={load}>{tx("Qayta urinish")}</Button>
        </CardContent>
      </Card>
    )
  }
  if (!data) return null

  const usedPct = Math.min(100, (data.used / limit) * 100)

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Wallet className="w-6 h-6 text-primary" />
            {tx("Byudjet — avans")}
          </h1>
          <p className="text-muted-foreground text-sm">
            {tx("Har bir xodim oyiga")} {formatMoney(limit)} {tx("gacha avans so'rashi mumkin. Tasdiqlangan avans shu oy maoshidan ushlab qolinadi.")}
          </p>
        </div>
        <Button onClick={() => setOpen(true)} className="rounded-xl gap-2 shadow" disabled={data.remaining <= 0}>
          <Plus className="w-4 h-4" />
          {tx("Avans so'rash")}
        </Button>
      </div>

      {/* LIMIT */}
      <Card className="rounded-2xl">
        <CardContent className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4" /> {monthLabel(data.month)} {tx("— qolgan limit")}
              </p>
              <p className="text-3xl font-bold tabular-nums text-primary">{formatMoney(data.remaining)}</p>
            </div>
            <p className="text-sm text-muted-foreground">{tx("Limit:")} {formatMoney(limit)}</p>
          </div>
          <Progress value={usedPct} className="h-2.5" />
          <div className="grid grid-cols-3 gap-3 text-sm">
            <Stat icon={CheckCircle2} cls="text-emerald-600" label={tx("Tasdiqlangan")} value={formatMoney(data.approved)} />
            <Stat icon={Clock} cls="text-amber-600" label={tx("Kutilmoqda")} value={formatMoney(data.pending)} />
            <Stat icon={HandCoins} cls="text-primary" label={tx("Qolgan")} value={formatMoney(data.remaining)} />
          </div>
        </CardContent>
      </Card>

      {data.isAdmin ? (
        <Tabs defaultValue={pendingForMe.length ? 'pending' : 'all'} className="space-y-4">
          <TabsList className="rounded-xl">
            <TabsTrigger value="pending" className="rounded-lg gap-2">
              {tx("Kutilayotgan")}
              {pendingForMe.length > 0 && (
                <span className="min-w-5 h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold inline-flex items-center justify-center">
                  {pendingForMe.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="all" className="rounded-lg">{tx("Barcha so'rovlar")}</TabsTrigger>
            <TabsTrigger value="mine" className="rounded-lg">{tx("Mening so'rovlarim")}</TabsTrigger>
          </TabsList>

          <TabsContent value="pending" className="space-y-3">
            {pendingForMe.length === 0 ? (
              <Empty text={tx("Ko'rib chiqilishi kerak bo'lgan so'rov yo'q")} />
            ) : (
              pendingForMe.map(r => {
                const already = approvedByUserMonth[`${r.user_id}|${r.month}`] || 0
                return (
                  <Card key={r.id} className="rounded-2xl border-amber-300/60 dark:border-amber-500/30">
                    <CardContent className="p-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold">{r.user_name}</p>
                          {r.user_role && <Badge variant="outline" className="rounded-lg">{roleLabel(r.user_role)}</Badge>}
                          <span className="text-xs text-muted-foreground">{fmtDate(r.created_at)}</span>
                        </div>
                        <p className="text-2xl font-bold tabular-nums">{formatMoney(r.amount)}</p>
                        <p className="text-sm flex gap-1.5"><MessageSquare className="w-4 h-4 mt-0.5 flex-shrink-0 text-muted-foreground" /><span className="break-words">{r.reason || r.note}</span></p>
                        <p className="text-xs text-muted-foreground">
                          {monthLabel(r.month)} {tx("uchun avval tasdiqlangan:")} {formatMoney(already)} {tx("· tasdiqlansa jami")} {formatMoney(already + Number(r.amount))} / {formatMoney(limit)}
                        </p>
                      </div>
                      <div className="flex gap-2 flex-shrink-0">
                        <Button
                          className="rounded-xl bg-emerald-600 hover:bg-emerald-700 gap-1.5"
                          onClick={() => { setReview({ req: r, action: 'approve' }); setReviewNote('') }}
                        >
                          <CheckCircle2 className="w-4 h-4" /> {tx("Roziman")}
                        </Button>
                        <Button
                          variant="outline"
                          className="rounded-xl text-red-600 border-red-200 hover:bg-red-50 dark:border-red-500/30 dark:hover:bg-red-500/10 gap-1.5"
                          onClick={() => { setReview({ req: r, action: 'reject' }); setReviewNote('') }}
                        >
                          <XCircle className="w-4 h-4" /> {tx("Rad etish")}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )
              })
            )}
          </TabsContent>

          <TabsContent value="all" className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {(['all', 'pending', 'approved', 'rejected', 'cancelled'] as const).map(s => (
                <Button key={s} size="sm" variant={filter === s ? 'default' : 'outline'} className="rounded-xl" onClick={() => setFilter(s)}>
                  {s === 'all' ? tx("Hammasi") : STATUS[s].label}
                </Button>
              ))}
            </div>
            {allFiltered.length === 0 ? <Empty text={tx("So'rovlar yo'q")} /> : allFiltered.map(r => <RequestRow key={r.id} r={r} showUser roleLabel={roleLabel} />)}
          </TabsContent>

          <TabsContent value="mine" className="space-y-3">
            {myRequests.length === 0 ? (
              <Empty text={tx("Siz hali avans so'ramagansiz")} />
            ) : (
              myRequests.map(r => <RequestRow key={r.id} r={r} onCancel={cancel} roleLabel={roleLabel} />)
            )}
          </TabsContent>
        </Tabs>
      ) : (
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base">{tx("Mening so'rovlarim")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {myRequests.length === 0 ? (
              <Empty text={tx("Siz hali avans so'ramagansiz")} />
            ) : (
              myRequests.map(r => <RequestRow key={r.id} r={r} onCancel={cancel} roleLabel={roleLabel} />)
            )}
          </CardContent>
        </Card>
      )}

      {/* SO'ROV FORMASI */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tx("Avans so'rash")}</DialogTitle>
            <DialogDescription>
              {monthLabel(data.month)} {tx("uchun qolgan limit:")} <b>{formatMoney(data.remaining)}</b>. {tx("So'rov Direktor va CTO ga boradi.")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>{tx("Summa")}</Label>
              <MoneyInput value={amount} onChange={setAmount} autoFocus />
              <div className="flex flex-wrap gap-2 pt-1">
                {[100_000, 200_000, 300_000, 500_000].filter(v => v <= data.remaining).map(v => (
                  <Button key={v} type="button" size="sm" variant="outline" className="h-7 rounded-lg text-xs" onClick={() => setAmount(v)}>
                    {v / 1000}k
                  </Button>
                ))}
                {data.remaining > 0 && (
                  <Button type="button" size="sm" variant="outline" className="h-7 rounded-lg text-xs" onClick={() => setAmount(data.remaining)}>
                    {tx("Maksimal")}
                  </Button>
                )}
              </div>
              {amountError && <p className="text-sm text-red-500">⚠ {amountError}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>{tx("Nima uchun kerak?")}</Label>
              <Textarea
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder={tx("Masalan: oilaviy sabab, davolanish, ijara to'lovi...")}
                className="rounded-xl min-h-[100px]"
                maxLength={1000}
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="rounded-xl" onClick={() => setOpen(false)}>{tx("Bekor qilish")}</Button>
            <Button className="rounded-xl" onClick={submit} disabled={sending || !!amountError || !amount || reason.trim().length < 5}>
              {sending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {tx("Yuborish")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* KO'RIB CHIQISH */}
      <Dialog open={!!review} onOpenChange={v => !v && setReview(null)}>
        <DialogContent className="rounded-2xl sm:max-w-md">
          {review && (
            <>
              <DialogHeader>
                <DialogTitle>{review.action === 'approve' ? tx("Avansni tasdiqlash") : tx("Avansni rad etish")}</DialogTitle>
                <DialogDescription>
                  {review.req.user_name} — <b>{formatMoney(review.req.amount)}</b>
                  <br />
                  {tx("Sabab:")} {review.req.reason || review.req.note}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-1.5">
                <Label>{review.action === 'approve' ? tx("Izoh (ixtiyoriy)") : tx("Rad etish sababi")}</Label>
                <Textarea
                  value={reviewNote}
                  onChange={e => setReviewNote(e.target.value)}
                  placeholder={review.action === 'approve' ? tx("Masalan: kassadan olib keting") : tx("Masalan: bu oy byudjet yetarli emas")}
                  className="rounded-xl"
                  maxLength={500}
                />
              </div>
              <DialogFooter className="gap-2">
                <Button variant="outline" className="rounded-xl" onClick={() => setReview(null)}>{tx("Bekor qilish")}</Button>
                <Button
                  className={cn('rounded-xl', review.action === 'approve' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700')}
                  onClick={doReview}
                  disabled={reviewing}
                >
                  {reviewing && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  {review.action === 'approve' ? tx("Tasdiqlash") : tx("Rad etish")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

const STATUS: Record<Req['status'], { label: string; cls: string; icon: React.ElementType }> = {
  pending: { get label() { return tx("Kutilmoqda") }, cls: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400', icon: Clock },
  approved: { get label() { return tx("Tasdiqlandi") }, cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400', icon: CheckCircle2 },
  rejected: { get label() { return tx("Rad etildi") }, cls: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400', icon: XCircle },
  cancelled: { get label() { return tx("Bekor qilingan") }, cls: 'bg-muted text-muted-foreground', icon: Ban },
}

function RequestRow({
  r, showUser, onCancel, roleLabel,
}: {
  r: Req
  showUser?: boolean
  onCancel?: (r: Req) => void
  roleLabel: (k?: string | null) => string
}) {
  const s = STATUS[r.status] || STATUS.pending
  return (
    <div className="rounded-xl border p-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        {showUser && (
          <p className="font-medium">
            {r.user_name}
            {r.user_role && <span className="text-xs text-muted-foreground font-normal"> · {roleLabel(r.user_role)}</span>}
          </p>
        )}
        <p className="text-lg font-bold tabular-nums">{formatMoney(r.amount)}</p>
        <p className="text-sm text-muted-foreground break-words">{r.reason || r.note}</p>
        <p className="text-xs text-muted-foreground">{fmtDate(r.created_at)} · {monthLabel(r.month)}</p>
        {r.reviewed_by_name && (
          <p className="text-xs">
            <span className="text-muted-foreground">{r.status === 'approved' ? tx("Tasdiqladi") : tx("Ko'rib chiqdi")}:</span>{' '}
            <b>{r.reviewed_by_name}</b>
            {r.review_note && <span className="text-muted-foreground"> — “{r.review_note}”</span>}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <Badge className={cn('rounded-lg gap-1 hover:opacity-100', s.cls)}>
          <s.icon className="w-3.5 h-3.5" /> {s.label}
        </Badge>
        {onCancel && r.status === 'pending' && (
          <Button size="sm" variant="ghost" className="rounded-lg text-muted-foreground" onClick={() => onCancel(r)}>
            {tx("Bekor qilish")}
          </Button>
        )}
      </div>
    </div>
  )
}

function Stat({ icon: Icon, cls, label, value }: { icon: React.ElementType; cls: string; label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/50 p-3">
      <p className="text-xs text-muted-foreground flex items-center gap-1"><Icon className={cn('w-3.5 h-3.5', cls)} /> {label}</p>
      <p className="font-semibold tabular-nums text-sm sm:text-base">{value}</p>
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
      <Inbox className="w-8 h-8 mx-auto mb-2 opacity-40" />
      {text}
    </div>
  )
}
