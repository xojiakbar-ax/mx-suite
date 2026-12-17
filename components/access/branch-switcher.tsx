'use client'

import { Building2 } from 'lucide-react'
import { useAccess } from '@/lib/access-store'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { useT } from '@/lib/i18n'

/**
 * Director/CTO uchun filial tanlagich. Boshqa xodimlarga faqat o'z filiali ko'rinadi.
 */
export function BranchSwitcher({ className }: { className?: string }) {
  const { isSuperAdmin, branches, activeBranchId, setActiveBranch, branchesEnabled, profile, branchName } = useAccess()

  const { t } = useT()

  if (!branchesEnabled || branches.length === 0) return null

  if (!isSuperAdmin) {
    return (
      <div className={cn('hidden md:flex items-center gap-2 rounded-xl border px-3 h-9 text-sm text-muted-foreground', className)}>
        <Building2 className="w-4 h-4 text-primary" />
        <span className="max-w-40 truncate">{branchName(profile?.branch_id)}</span>
      </div>
    )
  }

  return (
    <Select value={activeBranchId} onValueChange={setActiveBranch}>
      <SelectTrigger className={cn('h-9 w-[150px] sm:w-[200px] rounded-xl', className)}>
        <div className="flex items-center gap-2 min-w-0">
          <Building2 className="w-4 h-4 text-primary flex-shrink-0" />
          <SelectValue placeholder={t('branch.placeholder')} />
        </div>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{t('branch.all')}</SelectItem>
        {branches.map(b => (
          <SelectItem key={b.id} value={b.id}>
            {b.name}
            {b.is_active === false ? ` ${t('branch.inactive')}` : ''}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
