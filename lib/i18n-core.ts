// Iboralar tarjimasi: kalit — o'zbekcha matnning o'zi, tarjima bo'lmasa o'zbekchasi chiqadi.
// Bu fayl serverda ham ishlaydi (store'ga bog'liq emas). Til brauzerda lib/i18n.ts orqali o'rnatiladi.
import { PHRASES } from './i18n-phrases'

export type TxLang = 'uz' | 'ru' | 'en'

let current: TxLang = 'uz'

export function setTxLang(lang: string | null | undefined) {
  current = lang === 'ru' || lang === 'en' ? lang : 'uz'
}

export function getTxLang(): TxLang {
  return current
}

const norm = (s: string) => s.replace(/\s+/g, ' ').trim()

/** tx("Saqlash") -> "Сохранить" / "Save";  tx("{v0} ta xodim", { v0: 5 }) */
export function tx(text: string | null | undefined, vars?: Record<string, string | number | null | undefined>): string {
  if (text == null) return ''
  let s = String(text)
  if (current !== 'uz') {
    const hit = PHRASES[norm(s)]
    if (hit) s = current === 'ru' ? hit[0] : hit[1]
  }
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v ?? ''))
  return s
}

/** Sana/son formatlash uchun locale */
export function uiLocale(): string {
  return current === 'ru' ? 'ru-RU' : current === 'en' ? 'en-GB' : 'uz-UZ'
}
