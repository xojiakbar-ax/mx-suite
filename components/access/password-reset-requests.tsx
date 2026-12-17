'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { KeyRound, Check, X, Copy, RefreshCw, AlertTriangle } from 'lucide-react'
import { api } from '@/lib/api-client'
import { tx, uiLocale, useLang } from '@/lib/i18n'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

interface ResetRequest {
  id: string
  user_id: string | null
  user_name: string | null
  email: string
  note: string | null
  status: 'pending' | 'approved' | 'rejected' | 'completed' | 'expired'
  decided_by_name: string | null
  decided_at: string | null
  reject_reason: string | null
  created_at: string
}

const STATUS: Record<ResetRequest['status'], { label: string; cls: string }> = {
  pending: { label: 'Kutilmoqda', cls: 'border-amber-400/50 bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300' },
  approved: { label: 'Tasdiqlandi — xodim hali olmagan', cls: 'border-blue-400/50 bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300' },
  completed: { label: 'Xodim yangi parolni oldi', cls: 'border-green-400/50 bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300' },
  rejected: { label: 'Rad etildi', cls: 'text-muted-foreground' },
  expired: { label: 'Muddati tugagan', cls: 'text-muted-foreground' },
}

/** Direktor/CTO: "Parolni unutdim" so'rovlari — tasdiqlash (yangi parol) yoki rad etish */
export function PasswordResetRequests() {
  useLang()
  const [items, setItems] = useState<ResetRequest[]>([])
  const [hint, setHint] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [showAll, setShowAll] = useState(false)
  const [approving, setApproving] = useState<ResetRequest | null>(null)
  const [customPass, setCustomPass] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ name: string; email: string; password: string } | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await api<{ ready: boolean; setupHint: string | null; requests: ResetRequest[] }>('/api/password-reset')
      setItems(res.requests)
      setHint(res.ready ? null : res.setupHint)
    } catch (e: any) {
      setHint(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, 60_000)
    return () => clearInterval(t)
  }, [load])

  const approve = async () => {
    if (!approving) return
    if (customPass && customPass.length < 6) return toast.error(tx('Parol kamida 6 ta belgidan iborat bo‘lsin'))
    setBusy(true)
    try {
      const res = await api<{ password: string }>('/api/password-reset', {
        method: 'PATCH',
        body: { id: approving.id, action: 'approve', password: customPass || undefined },
      })
      setResult({ name: approving.user_name || approving.email, email: approving.email, password: res.password })
      setApproving(null)
      setCustomPass('')
      await load()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  const reject = async (r: ResetRequest) => {
    const reason = window.prompt(tx('Rad etish sababi (ixtiyoriy)'))
    if (reason === null) return
    try {
      await api('/api/password-reset', { method: 'PATCH', body: { id: r.id, action: 'reject', reason } })
      toast.success(tx('So‘rov rad etildi'))
      await load()
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const pending = items.filter(i => i.status === 'pending')
  const visible = showAll ? items : pending
  const fmt = (d: string) => new Date(d).toLocaleString(uiLocale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

  if (loading) return null

  return (
    <>
      <Card className={cn('rounded-2xl', pending.length > 0 && 'border-amber-400/60')}>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <KeyRound className="h-4 w-4 text-primary" /> {tx('Parolni tiklash so‘rovlari')}
              {pending.length > 0 && <Badge className="bg-amber-500 hover:bg-amber-500">{pending.length}</Badge>}
            </CardTitle>
            <CardDescription>{tx('Parolini unutgan xodimlar. Tasdiqlasangiz yangi parol yaratiladi — xodim uni login sahifasida so‘rov kodi bilan oladi.')}</CardDescription>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setShowAll(v => !v)}>
              {showAll ? tx('Faqat kutilayotganlar') : tx('Tarix (30 kun)')}
            </Button>
            <Button size="icon" variant="outline" className="h-9 w-9 rounded-lg" onClick={load} title={tx('Yangilash')}>
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {hint ? (
            <p className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4" /> {tx(hint)}
            </p>
          ) : visible.length === 0 ? (
            <p className="text-sm text-muted-foreground">{showAll ? tx('So‘rovlar yo‘q') : tx('Kutilayotgan so‘rov yo‘q')}</p>
          ) : (
            <div className="divide-y rounded-xl border">
              {visible.map(r => (
                <div key={r.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                  <div className="min-w-[200px] flex-1">
                    <p className="font-medium">{r.user_name || r.email}</p>
                    <p className="text-xs text-muted-foreground">{r.email} · {fmt(r.created_at)}</p>
                    {r.note && <p className="mt-0.5 text-xs">💬 {r.note}</p>}
                    {r.decided_by_name && r.status !== 'pending' && (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {r.decided_by_name}{r.decided_at ? ` · ${fmt(r.decided_at)}` : ''}{r.reject_reason ? ` · ${r.reject_reason}` : ''}
                      </p>
                    )}
                  </div>
                  <Badge variant="outline" className={STATUS[r.status].cls}>{tx(STATUS[r.status].label)}</Badge>
                  {r.status === 'pending' && (
                    <div className="flex gap-2">
                      <Button size="sm" className="rounded-lg" onClick={() => { setApproving(r); setCustomPass('') }}>
                        <Check className="mr-1 h-3.5 w-3.5" /> {tx('Yangi parol berish')}
                      </Button>
                      <Button size="sm" variant="outline" className="rounded-lg text-red-600" onClick={() => reject(r)}>
                        <X className="mr-1 h-3.5 w-3.5" /> {tx('Rad etish')}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* tasdiqlash */}
      <Dialog open={!!approving} onOpenChange={o => !o && setApproving(null)}>
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tx('Yangi parol berish')}</DialogTitle>
            <DialogDescription>{approving?.user_name} · {approving?.email}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label>{tx('Yangi parol (ixtiyoriy)')}</Label>
            <Input
              value={customPass}
              onChange={e => setCustomPass(e.target.value)}
              placeholder={tx('Bo‘sh qoldirsangiz — avtomatik yaratiladi')}
              autoComplete="off"
            />
            {customPass && customPass.length < 6 && <p className="text-xs text-red-500">{tx('Parol kamida 6 ta belgidan iborat bo‘lsin')}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setApproving(null)}>{tx('Bekor qilish')}</Button>
            <Button disabled={busy} onClick={approve}>{tx('Tasdiqlash')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* natija — parol faqat hozir ko'rinadi */}
      <Dialog open={!!result} onOpenChange={o => !o && setResult(null)}>
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>✅ {tx('Yangi parol o‘rnatildi')}</DialogTitle>
            <DialogDescription>{result?.name} · {result?.email}</DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2 rounded-xl border bg-muted/40 p-3">
            <code className="flex-1 select-all text-lg font-semibold tracking-wider">{result?.password}</code>
            <Button
              size="icon"
              variant="outline"
              className="h-9 w-9"
              onClick={() => {
                navigator.clipboard?.writeText(result?.password || '').then(() => toast.success(tx('Nusxalandi')))
              }}
            >
              <Copy className="h-4 w-4" />
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            {tx('Xodim bu parolni login sahifasida («Parolni unutdingizmi?» → so‘rov kodi bilan) o‘zi oladi. Xohlasangiz, unga o‘zingiz ham aytishingiz mumkin. Bu oyna yopilgach parol boshqa ko‘rsatilmaydi.')}
          </p>
          <DialogFooter>
            <Button onClick={() => setResult(null)}>{tx('Tushunarli')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
