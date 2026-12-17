'use client'

import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { tx, uiLocale, useLang } from '@/lib/i18n'

/** Summa kiritish: "1 200 000" ko'rinishida formatlanadi, qiymat — son */
export function MoneyInput({
  value,
  onChange,
  className,
  placeholder = '0',
  autoFocus,
  id,
}: {
  value: number
  onChange: (v: number) => void
  className?: string
  placeholder?: string
  autoFocus?: boolean
  id?: string
}) {
  useLang()
  const display = value ? new Intl.NumberFormat('ru-RU').format(value).replace(/ /g, ' ') : ''
  return (
    <div className="relative">
      <Input
        id={id}
        autoFocus={autoFocus}
        inputMode="numeric"
        placeholder={placeholder}
        value={display}
        onChange={e => {
          const n = Number(e.target.value.replace(/[^\d]/g, '').slice(0, 12))
          onChange(Number.isFinite(n) ? n : 0)
        }}
        className={cn('pr-14 rounded-xl tabular-nums', className)}
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{tx("so'm")}</span>
    </div>
  )
}
