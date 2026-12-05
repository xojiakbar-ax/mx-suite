import Link from 'next/link'
import { ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function AccessDenied({ title = 'Ruxsat yo‘q', message }: { title?: string; message?: string }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl border bg-card p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10">
          <ShieldAlert className="h-7 w-7 text-destructive" />
        </div>
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {message || 'Bu bo‘limni ko‘rish uchun sizda ruxsat yo‘q. Ruxsat olish uchun Direktor yoki CTO ga murojaat qiling.'}
        </p>
        <Button asChild className="mt-6 rounded-xl">
          <Link href="/dashboard">Bosh sahifaga qaytish</Link>
        </Button>
      </div>
    </div>
  )
}
