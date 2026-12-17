'use client'

import { useEffect } from 'react'
import { create } from 'zustand'
import { toast } from 'sonner'
import { api } from '@/lib/api-client'
import { createClient } from '@/lib/supabase/client'
import { useStore } from '@/lib/store'
import { translate, tx } from '@/lib/i18n'

export interface ServerNotification {
  id: string
  user_id: string
  type: 'budget' | 'task' | 'support' | 'reminder' | 'system' | 'checkin' | 'salary'
  title: string
  message: string
  read: boolean
  link?: string | null
  image?: string | null
  created_at: string
}

interface NotificationsState {
  items: ServerNotification[]
  unread: number
  loaded: boolean
  fetch: (opts?: { silent?: boolean }) => Promise<void>
  markRead: (id: string) => Promise<void>
  markAllRead: () => Promise<void>
  remove: (id: string) => Promise<void>
  clearRead: () => Promise<void>
}

let seen = new Set<string>()

/** Bosh sahifadagi "Bildirishnomalar" bloki ham shu ma'lumotni ko'rsatsin */
function syncLegacyStore(items: ServerNotification[]) {
  const legacy = useStore.getState()
  const local = legacy.notifications.filter(n => !String(n.id).startsWith('srv-'))
  useStore.setState({
    notifications: [
      ...items.map(n => ({
        id: `srv-${n.id}`,
        type: (n.type === 'salary' ? 'system' : n.type) as any,
        title: n.title,
        message: n.message,
        read: n.read,
        createdAt: n.created_at,
        link: n.link || undefined,
        image: n.image || undefined,
        userId: n.user_id,
      })),
      ...local,
    ],
  })
}

export const useNotifications = create<NotificationsState>()((set, get) => ({
  items: [],
  unread: 0,
  loaded: false,

  fetch: async ({ silent } = {}) => {
    try {
      const data = await api<{ items: ServerNotification[]; unread: number }>('/api/notifications')
      const items = data.items || []

      // yangi kelganlarini toast qilib ko'rsatamiz (birinchi yuklashda emas)
      if (get().loaded && !silent) {
        const fresh = items.filter(n => !n.read && !seen.has(n.id))
        const enabled = useStore.getState().notificationsEnabled
        // sahifa fonda bo'lsa — brauzer (tizim) bildirishnomasi
        if (
          enabled &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted' &&
          document.hidden
        ) {
          fresh.slice(0, 3).forEach(n => {
            try {
              const native = new Notification(tx(n.title), { body: n.message, icon: '/logo.png', tag: n.id })
              native.onclick = () => {
                window.focus()
                if (n.link) window.location.href = n.link
              }
            } catch {
              // ba'zi brauzerlar (iOS) qo'llab-quvvatlamaydi
            }
          })
        }
        if (enabled) {
          fresh.slice(0, 3).forEach(n =>
            toast(tx(n.title), {
              description: n.message,
              action: n.link ? { label: translate(useStore.getState().language, 'notif.view'), onClick: () => (window.location.href = n.link!) } : undefined,
            })
          )
        }
      }
      items.forEach(n => seen.add(n.id))

      set({ items, unread: data.unread ?? items.filter(n => !n.read).length, loaded: true })
      syncLegacyStore(items)
    } catch {
      // tarmoq xatosi — keyingi urinishda
    }
  },

  markRead: async id => {
    const target = get().items.find(n => n.id === id)
    if (!target || target.read) return
    set(s => ({
      items: s.items.map(n => (n.id === id ? { ...n, read: true } : n)),
      unread: Math.max(0, s.unread - 1),
    }))
    await api('/api/notifications', { method: 'PATCH', body: { id } }).catch(() => {})
    syncLegacyStore(get().items)
  },

  markAllRead: async () => {
    set(s => ({ items: s.items.map(n => ({ ...n, read: true })), unread: 0 }))
    await api('/api/notifications', { method: 'PATCH', body: { all: true } }).catch(() => {})
    syncLegacyStore(get().items)
  },

  remove: async id => {
    set(s => {
      const target = s.items.find(n => n.id === id)
      return {
        items: s.items.filter(n => n.id !== id),
        unread: target && !target.read ? Math.max(0, s.unread - 1) : s.unread,
      }
    })
    await api(`/api/notifications?id=${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {})
    syncLegacyStore(get().items)
  },

  clearRead: async () => {
    set(s => ({ items: s.items.filter(n => !n.read) }))
    await api('/api/notifications?all=1', { method: 'DELETE' }).catch(() => {})
    syncLegacyStore(get().items)
  },
}))

/**
 * Bildirishnomalarni jonli kuzatish: realtime (Supabase) + har 30 soniyada
 * so'rov + oynaga qaytilganda yangilash. Header'da bir marta chaqiriladi.
 */
export function useNotificationsLive(userId?: string | null) {
  useEffect(() => {
    if (!userId) return
    seen = new Set()
    useNotifications.setState({ items: [], unread: 0, loaded: false })

    const { fetch } = useNotifications.getState()
    fetch()

    const supabase = createClient()
    const channel = supabase
      .channel(`notifications-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        () => fetch()
      )
      .subscribe()

    const interval = setInterval(() => fetch(), 30_000)
    const onFocus = () => fetch()
    window.addEventListener('focus', onFocus)

    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', onFocus)
      supabase.removeChannel(channel)
    }
  }, [userId])
}
