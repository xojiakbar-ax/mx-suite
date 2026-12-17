'use client'

import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { useAccess } from '@/lib/access-store'
import { buildNav, isNavActive } from '@/components/access/nav-items'
import { cn } from '@/lib/utils'
import { ChevronLeft, GraduationCap as Logo, Building2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '@/lib/i18n'

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
}

export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const pathname = usePathname()
  const { can, loaded, profile, branchName, isSuperAdmin, activeBranchId } = useAccess()
  const { t } = useT()

  const items = loaded && profile ? buildNav(m => can(m)) : []
  const currentBranch = isSuperAdmin
    ? activeBranchId === 'all' ? t('branch.all') : branchName(activeBranchId)
    : branchName(profile?.branch_id)

  return (
    <aside
      className={cn(
        'fixed left-0 top-0 z-40 h-screen bg-sidebar border-r border-sidebar-border transition-all duration-300 flex flex-col',
        collapsed ? 'w-20' : 'w-64'
      )}
    >
      {/* Logo */}
      <div className={cn(
        'h-16 flex items-center border-b border-sidebar-border px-4',
        collapsed ? 'justify-center' : 'justify-between'
      )}>
        <Link href="/dashboard" className="flex items-center gap-3">
          <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center flex-shrink-0">
            <Logo className="w-6 h-6 text-primary-foreground" />
          </div>
          {!collapsed && (
            <span className="font-bold text-xl text-sidebar-foreground">MX SUITE</span>
          )}
        </Link>

        {!collapsed && (
          <Button variant="ghost" size="icon" onClick={onToggle}>
            <ChevronLeft className="w-5 h-5" />
          </Button>
        )}
      </div>

      {/* Joriy filial */}
      {!collapsed && currentBranch && currentBranch !== '—' && (
        <div className="mx-3 mt-3 flex items-center gap-2 rounded-xl bg-sidebar-accent/60 px-3 py-2 text-xs text-sidebar-foreground">
          <Building2 className="w-4 h-4 text-primary flex-shrink-0" />
          <span className="truncate font-medium">{currentBranch}</span>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {!loaded &&
          Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-10 rounded-xl bg-sidebar-accent/50 animate-pulse" />
          ))}

        {items.map((item) => {
          const isActive = isNavActive(pathname, item.href)
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? t(`nav.${item.key}`) : undefined}
              className={cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all',
                isActive
                  ? 'bg-sidebar-primary text-sidebar-primary-foreground'
                  : 'hover:bg-sidebar-accent',
                collapsed && 'justify-center'
              )}
            >
              <item.icon className="w-5 h-5 flex-shrink-0" />
              {!collapsed && <span className="text-sm font-medium">{t(`nav.${item.key}`)}</span>}
            </Link>
          )
        })}
      </nav>

      {/* Collapse */}
      {collapsed && (
        <div className="p-3 border-t">
          <Button variant="ghost" size="icon" onClick={onToggle}>
            <ChevronLeft className="w-5 h-5 rotate-180" />
          </Button>
        </div>
      )}
    </aside>
  )
}
