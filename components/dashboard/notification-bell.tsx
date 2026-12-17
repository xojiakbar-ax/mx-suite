'use client'

import { useRouter } from 'next/navigation'
import { formatDistanceToNow } from 'date-fns'
import { uz, ru, enUS } from 'date-fns/locale'
import { Bell, CheckCheck, Wallet, LifeBuoy, DollarSign, ListTodo, Info, X, Trash2, AlarmClock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useNotifications, useNotificationsLive, type ServerNotification } from '@/lib/notifications-client'
import { cn } from '@/lib/utils'
import { useT, tx } from '@/lib/i18n'

const ICON: Record<string, { icon: React.ElementType; cls: string }> = {
  budget: { icon: DollarSign, cls: 'bg-amber-100 text-amber-600 dark:bg-amber-500/15' },
  salary: { icon: Wallet, cls: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15' },
  support: { icon: LifeBuoy, cls: 'bg-rose-100 text-rose-600 dark:bg-rose-500/15' },
  task: { icon: ListTodo, cls: 'bg-blue-100 text-blue-600 dark:bg-blue-500/15' },
  reminder: { icon: AlarmClock, cls: 'bg-orange-100 text-orange-600 dark:bg-orange-500/15' },
}

function timeAgo(iso: string, lang: string) {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true, locale: lang === 'ru' ? ru : lang === 'en' ? enUS : uz })
  } catch {
    return ''
  }
}

export function NotificationBell({ userId }: { userId?: string | null }) {
  useNotificationsLive(userId)
  const router = useRouter()
  const { t, lang } = useT()
  const { items, unread, loaded, markRead, markAllRead, remove, clearRead } = useNotifications()

  const open = (n: ServerNotification) => {
    markRead(n.id)
    if (n.link) router.push(n.link)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="rounded-xl relative" aria-label={t('notif.title')}>
          <Bell className="w-5 h-5" />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-card">
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[22rem] max-w-[calc(100vw-1rem)] rounded-2xl p-2">
        <div className="flex items-center justify-between px-2 py-1.5">
          <div>
            <p className="font-semibold">{t('notif.title')}</p>
            <p className="text-xs text-muted-foreground">{unread > 0 ? t('notif.unread', { n: unread }) : t('notif.all_read')}</p>
          </div>
          <div className="flex gap-1">
            {unread > 0 && (
              <Button variant="ghost" size="sm" className="h-8 rounded-lg text-xs gap-1" onClick={() => markAllRead()}>
                <CheckCheck className="w-3.5 h-3.5" /> {t('notif.mark_all')}
              </Button>
            )}
            {items.some(n => n.read) && (
              <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg" title={t('notif.clear_read')} onClick={() => clearRead()}>
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        </div>
        <DropdownMenuSeparator />
        <div className="max-h-[26rem] overflow-y-auto space-y-1 py-1">
          {!loaded ? (
            <div className="px-3 py-6 text-center text-muted-foreground text-sm">{t('common.loading')}</div>
          ) : items.length === 0 ? (
            <div className="px-3 py-8 text-center text-muted-foreground text-sm">
              <Bell className="w-8 h-8 mx-auto mb-2 opacity-30" />
              {t('notif.empty')}
            </div>
          ) : (
            items.map(n => {
              const meta = ICON[n.type] || { icon: Info, cls: 'bg-muted text-muted-foreground' }
              const Icon = meta.icon
              return (
                <div
                  key={n.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => open(n)}
                  onKeyDown={e => e.key === 'Enter' && open(n)}
                  className={cn(
                    'group relative flex gap-3 rounded-xl p-2.5 pr-8 cursor-pointer transition-colors hover:bg-muted',
                    !n.read && 'bg-primary/5'
                  )}
                >
                  <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0', meta.cls)}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={cn('text-sm leading-snug', !n.read ? 'font-semibold' : 'font-medium')}>{tx(n.title)}</p>
                    <p className="text-xs text-muted-foreground mt-0.5 line-clamp-3 break-words">{n.message}</p>
                    <p className="text-[11px] text-muted-foreground/80 mt-1">{timeAgo(n.created_at, lang)}</p>
                  </div>
                  {!n.read && <span className="absolute right-3 top-3 w-2 h-2 rounded-full bg-primary group-hover:hidden" />}
                  <button
                    type="button"
                    aria-label={t('common.delete')}
                    onClick={e => {
                      e.stopPropagation()
                      remove(n.id)
                    }}
                    className="absolute right-2 top-2 hidden group-hover:flex w-6 h-6 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )
            })
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
