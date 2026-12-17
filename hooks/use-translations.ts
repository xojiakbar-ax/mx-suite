'use client'

import { useStore } from '@/lib/store'
import { translations } from '@/lib/translations'

export function useTranslations() {
  const language = useStore((state) => state.language)
  const lang = language === 'en' || language === 'ru' ? language : 'uz'
  const t = translations[lang] as Record<string, unknown>
  const fallback = translations.uz as Record<string, unknown>

  return (key: string) => {
    const value = t[key] ?? fallback[key]

    if (typeof value === 'string') return value

    return '' // agar object bo‘lsa crash bo‘lmasin
  }
}
