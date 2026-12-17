// =====================================================================
// Maosh va avans uchun umumiy yordamchilar (klient va serverda)
// =====================================================================

/** Bir oyda bitta xodim so'rashi mumkin bo'lgan avans limiti (so'm) */
export const ADVANCE_MONTHLY_LIMIT = 600_000

import { tx } from './i18n-core'

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/

const MONTH_NAMES = [
  'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
  'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr',
]

/** Toshkent vaqti bo'yicha joriy oy: 'YYYY-MM' */
export function currentMonth(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date)
  const y = parts.find(p => p.type === 'year')?.value
  const m = parts.find(p => p.type === 'month')?.value
  return `${y}-${m}`
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

/** '2026-12' -> 'Dekabr 2026' */
export function monthLabel(month?: string | null): string {
  if (!month || !MONTH_RE.test(month)) return month || ''
  const [y, m] = month.split('-').map(Number)
  return `${tx(MONTH_NAMES[m - 1])} ${y}`
}

export function formatMoney(n: number | string | null | undefined): string {
  const v = Number(n) || 0
  return new Intl.NumberFormat('ru-RU').format(Math.round(v)).replace(/ /g, ' ') + ' ' + tx("so'm")
}

/** "1 200 000" yoki "1,200,000" -> 1200000 */
export function parseMoney(input: string | number | null | undefined): number {
  if (typeof input === 'number') return input
  const n = Number(String(input ?? '').replace(/[^\d]/g, ''))
  return Number.isFinite(n) ? n : 0
}

export interface SalaryFields {
  base_salary?: number | string | null
  kpi_bonus?: number | string | null
  bonus?: number | string | null
  penalty?: number | string | null
}

/** Hisoblangan (gross) maosh: oklad + KPI + bonus - jarima */
export function salaryGross(s: SalaryFields): number {
  return (
    (Number(s.base_salary) || 0) +
    (Number(s.kpi_bonus) || 0) +
    (Number(s.bonus) || 0) -
    (Number(s.penalty) || 0)
  )
}

/** Qo'lga tegadigan: gross - tasdiqlangan avanslar */
export function salaryNet(s: SalaryFields, advance: number): number {
  return salaryGross(s) - (Number(advance) || 0)
}
