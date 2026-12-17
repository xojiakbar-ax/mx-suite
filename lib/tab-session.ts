// =====================================================================
// Har bir brauzer tabi uchun alohida kirish.
// Sessiya cookie'da bo'lgani uchun havola yangi tabda ochilsa ham login so'ralmasdi.
// Endi login qilingan tabga sessionStorage'da belgi qo'yiladi: yangi tab yoki
// brauzer qayta ochilganda email/parol qayta so'raladi. Sahifani yangilash (F5) bu belgini o'chirmaydi.
// =====================================================================

const KEY = 'mx-tab-auth'

export function markTabAuthed(userId: string) {
  try {
    sessionStorage.setItem(KEY, userId)
  } catch {
    // sessionStorage yo'q (juda eski brauzer) — cheklov qo'llanmaydi
  }
}

export function isTabAuthed(userId: string): boolean {
  try {
    return sessionStorage.getItem(KEY) === userId
  } catch {
    return true
  }
}

export function clearTabAuth() {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}

/** Login'dan keyin qaytiladigan manzil (faqat o'z saytimiz ichidagi sahifalar) */
export function safeNext(next: string | null | undefined): string {
  if (!next) return '/dashboard'
  if (!/^\/(dashboard|admin)(\/|$|\?)/.test(next) || next.startsWith('//')) return '/dashboard'
  return next
}
