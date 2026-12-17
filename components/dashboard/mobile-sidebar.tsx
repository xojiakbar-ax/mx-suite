'use client'

import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { useAccess } from '@/lib/access-store'
import { buildNav, isNavActive } from '@/components/access/nav-items'
import { cn } from '@/lib/utils'
import { X, GraduationCap as Logo } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '@/lib/i18n'

interface MobileSidebarProps {
  open: boolean
  onClose: () => void
}

export function MobileSidebar({ open, onClose }: MobileSidebarProps) {
  const pathname = usePathname()
  const { can, loaded, profile } = useAccess()
  const { t } = useT()

  if (!open) return null

  const items = loaded && profile ? buildNav(m => can(m)) : []

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={onClose} />

      {/* Sidebar */}
      <aside className="fixed left-0 top-0 z-50 h-screen w-72 bg-sidebar border-r border-sidebar-border lg:hidden flex flex-col">
        <div className="h-16 flex items-center justify-between border-b border-sidebar-border px-4">
          <Link href="/dashboard" className="flex items-center gap-3" onClick={onClose}>
            <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center">
              <Logo className="w-6 h-6 text-primary-foreground" />
            </div>
            <span className="font-bold text-xl text-sidebar-foreground">MX SUITE</span>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="rounded-xl text-sidebar-foreground hover:bg-sidebar-accent"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {items.map((item) => {
            const isActive = isNavActive(pathname, item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all',
                  isActive
                    ? 'bg-sidebar-primary text-sidebar-primary-foreground'
                    : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                )}
              >
                <item.icon className="w-5 h-5 flex-shrink-0" />
                <span className="text-sm font-medium">{t(`nav.${item.key}`)}</span>
              </Link>
            )
          })}
        </nav>
      </aside>
    </>
  )
}
