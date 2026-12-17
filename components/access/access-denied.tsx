'use client'

import Link from 'next/link'
import { ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '@/lib/i18n'

export function AccessDenied({ title, message }: { title?: string; message?: string }) {
  const { t } = useT()
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl border bg-card p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10">
          <ShieldAlert className="h-7 w-7 text-destructive" />
        </div>
        <h2 className="text-xl font-semibold">{title || t('denied.title')}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{message || t('denied.text')}</p>
        <Button asChild className="mt-6 rounded-xl">
          <Link href="/dashboard">{t('common.back_home')}</Link>
        </Button>
      </div>
    </div>
  )
}
