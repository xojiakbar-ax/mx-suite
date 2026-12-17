'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Ban, RotateCcw } from 'lucide-react'
import { api } from '@/lib/api-client'
import { formatMoney } from '@/lib/finance'
import { tx, uiLocale, useLang } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export interface LateFine {
  id: string
  /** 'late' — kech qolish, 'task' — vazifa muddatida bajarilmagan */
  kind?: 'late' | 'task'
  task_title?: string | null
  task_deadline?: string | null
  fine_date: string
  scheduled_start: string | null
  check_in_time: string | null
  late_minutes: number
  percent: number
  status: 'active' | 'cancelled'
  cancel_reason?: string | null
  cancelled_by_name?: string | null
  /** null — shu oy maoshi (oklad) hali belgilanmagan */
  amount: number | null
}

const fmtDate = (d: string) => {
  try {
    return new Date(d + 'T00:00:00').toLocaleDateString(uiLocale(), { day: '2-digit', month: '2-digit', weekday: 'short' })
  } catch {
    return d
  }
}

/** Jarimalar jadvali (kech qolish va vazifa). canManage — Direktor/CTO bekor qilishi / qaytarishi mumkin */
export function LateFinesList({ fines, canManage, onChanged }: { fines: LateFine[]; canManage?: boolean; onChanged?: () => void }) {
  useLang()
  const [busy, setBusy] = useState<string | null>(null)

  const change = async (f: LateFine, status: 'cancelled' | 'active') => {
    let reason = ''
    if (status === 'cancelled') {
      reason = window.prompt(tx('Jarimani bekor qilish sababi (masalan: uzrli sabab, tibbiy ma’lumotnoma)')) || ''
      if (reason.trim().length < 2) return toast.error(tx('Bekor qilish sababini yozing'))
    }
    setBusy(f.id)
    try {
      await api('/api/late-fines', { method: 'PATCH', body: { id: f.id, status, reason } })
      toast.success(status === 'cancelled' ? tx('Jarima bekor qilindi — xodimga xabar bordi') : tx('Jarima qayta tiklandi'))
      onChanged?.()
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(null)
    }
  }

  const active = fines.filter(f => f.status === 'active')
  const total = active.reduce((t, f) => t + (f.amount || 0), 0)
  const unknown = active.some(f => f.amount === null)

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium">{tx('Sana')}</th>
              <th className="px-3 py-2 text-left font-medium">{tx('Sabab')}</th>
              <th className="px-3 py-2 text-right font-medium">{tx('Foiz')}</th>
              <th className="px-3 py-2 text-right font-medium">{tx('Summa')}</th>
              <th className="px-3 py-2 text-left font-medium">{tx('Holat')}</th>
              {canManage && <th className="px-3 py-2" />}
            </tr>
          </thead>
          <tbody className="divide-y">
            {fines.map(f => (
              <tr key={f.id} className={cn(f.status === 'cancelled' && 'text-muted-foreground')}>
                <td className="px-3 py-2 whitespace-nowrap">{fmtDate(f.fine_date)}</td>
                <td className="px-3 py-2">
                  {f.kind === 'task' ? (
                    <div className="min-w-[180px]">
                      <span className="font-medium">📋 {tx('Vazifa muddatida bajarilmadi')}</span>
                      <p className="max-w-[320px] truncate text-xs text-muted-foreground" title={f.task_title || ''}>
                        «{f.task_title || '—'}»{f.task_deadline ? ` · ${tx('muddat')}: ${f.task_deadline}` : ''}
                      </p>
                    </div>
                  ) : (
                    <div className="min-w-[180px]">
                      <span className="font-medium">⏰ {tx('Kech qoldi')} · {tx('{v0} daq.', { v0: f.late_minutes })}</span>
                      <p className="text-xs tabular-nums text-muted-foreground">
                        {tx('Ish boshlanishi')}: {f.scheduled_start || '—'} · {tx('Keldi')}: {f.check_in_time || '—'}
                      </p>
                    </div>
                  )}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{f.percent}%</td>
                <td className={cn('px-3 py-2 text-right tabular-nums whitespace-nowrap', f.status === 'active' ? 'font-medium text-red-600' : 'line-through')}>
                  {f.amount === null ? tx('maosh belgilanganda') : `−${formatMoney(f.amount)}`}
                </td>
                <td className="px-3 py-2">
                  {f.status === 'active' ? (
                    <Badge variant="outline" className="border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400">{tx('Amalda')}</Badge>
                  ) : (
                    <div>
                      <Badge variant="outline">{tx('Bekor qilingan')}</Badge>
                      {f.cancel_reason && (
                        <p className="mt-0.5 max-w-[220px] text-[11px]" title={f.cancel_reason}>
                          {f.cancelled_by_name ? `${f.cancelled_by_name}: ` : ''}
                          {f.cancel_reason}
                        </p>
                      )}
                    </div>
                  )}
                </td>
                {canManage && (
                  <td className="px-3 py-2 text-right">
                    {f.status === 'active' ? (
                      <Button size="sm" variant="ghost" className="h-8 text-muted-foreground" disabled={busy === f.id} onClick={() => change(f, 'cancelled')}>
                        <Ban className="mr-1 h-3.5 w-3.5" /> {tx('Bekor qilish')}
                      </Button>
                    ) : (
                      <Button size="sm" variant="ghost" className="h-8" disabled={busy === f.id} onClick={() => change(f, 'active')}>
                        <RotateCcw className="mr-1 h-3.5 w-3.5" /> {tx('Qaytarish')}
                      </Button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{tx('Amaldagi jarimalar: {v0} ta', { v0: active.length })}</span>
        <span className="font-semibold text-red-600">
          {tx('Jami:')} −{formatMoney(total)}
          {unknown && <span className="ml-1 text-xs font-normal text-muted-foreground">{tx('(+ maosh belgilanganda hisoblanadigan qism)')}</span>}
        </span>
      </div>
    </div>
  )
}
