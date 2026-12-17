'use client'

import { authHeaders } from '@/lib/access-store'
import { tx } from '@/lib/i18n-core'

/** Server API ga so'rov: token avtomatik qo'shiladi, xatolik bo'lsa Error tashlanadi */
export async function api<T = any>(url: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers: await authHeaders(),
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  })
  let data: any = null
  try {
    data = await res.json()
  } catch {
    // bo'sh javob
  }
  if (!res.ok) {
    throw new Error(data?.error ? tx(data.error) : `${tx('Xatolik:')} ${res.status}`)
  }
  return data as T
}
