'use client'

import { Eye, Pencil } from 'lucide-react'
import { MODULES, permKey } from '@/lib/permissions'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'

interface Props {
  value: string[]
  onChange: (next: string[]) => void
  disabled?: boolean
}

/** Bo'limlar × (Ko'rish / Boshqarish) jadvali */
export function PermissionMatrix({ value, onChange, disabled }: Props) {
  const modules = MODULES.filter(m => !m.superOnly)
  const set = new Set(value)

  const toggle = (module: string, action: 'view' | 'manage', checked: boolean) => {
    const next = new Set(set)
    const k = permKey(module, action)
    if (checked) {
      next.add(k)
      if (action === 'manage') next.add(permKey(module, 'view'))
    } else {
      next.delete(k)
      if (action === 'view') next.delete(permKey(module, 'manage'))
    }
    onChange(Array.from(next))
  }

  const setAll = (mode: 'none' | 'view' | 'all') => {
    if (mode === 'none') return onChange([])
    onChange(modules.flatMap(m => (mode === 'all' ? [permKey(m.key, 'view'), permKey(m.key, 'manage')] : [permKey(m.key, 'view')])))
  }

  return (
    <div className="space-y-3">
      {!disabled && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" className="rounded-lg" onClick={() => setAll('view')}>
            Hammasini ko‘rish
          </Button>
          <Button type="button" size="sm" variant="outline" className="rounded-lg" onClick={() => setAll('all')}>
            To‘liq ruxsat
          </Button>
          <Button type="button" size="sm" variant="ghost" className="rounded-lg" onClick={() => setAll('none')}>
            Tozalash
          </Button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/60">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">Bo‘lim</th>
              <th className="w-28 px-2 py-2.5 text-center font-medium">
                <span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" /> Ko‘rish</span>
              </th>
              <th className="w-32 px-2 py-2.5 text-center font-medium">
                <span className="inline-flex items-center gap-1"><Pencil className="h-3.5 w-3.5" /> Boshqarish</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {modules.map(m => (
              <tr key={m.key} className="border-t hover:bg-muted/30">
                <td className="px-4 py-2.5">
                  <p className="font-medium">{m.label}</p>
                  <p className="text-xs text-muted-foreground">{m.description}</p>
                </td>
                <td className="px-2 py-2.5 text-center">
                  <Checkbox
                    disabled={disabled}
                    checked={set.has(permKey(m.key, 'view'))}
                    onCheckedChange={c => toggle(m.key, 'view', !!c)}
                  />
                </td>
                <td className="px-2 py-2.5 text-center">
                  <Checkbox
                    disabled={disabled}
                    checked={set.has(permKey(m.key, 'manage'))}
                    onCheckedChange={c => toggle(m.key, 'manage', !!c)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        “Boshqarish” — qo‘shish, tahrirlash va o‘chirish. “Filiallar” va “Rollar” bo‘limlari faqat Direktor va CTO uchun.
      </p>
    </div>
  )
}
