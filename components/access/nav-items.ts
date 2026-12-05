import {
  LayoutDashboard,
  Users,
  UserCog,
  BookOpen,
  ListTodo,
  Info,
  UserCheck,
  Wallet,
  DollarSign,
  LifeBuoy,
  User,
  Settings,
  BarChart3,
  TrendingUp,
  Building2,
  ShieldCheck,
} from 'lucide-react'
import { MODULES } from '@/lib/permissions'

export interface NavEntry {
  key: string
  label: string
  href: string
  icon: React.ElementType
  /** ruxsat tekshirilmaydigan (har kimga) */
  always?: boolean
}

const ICONS: Record<string, React.ElementType> = {
  dashboard: LayoutDashboard,
  performance: BarChart3,
  employees: Users,
  users: UserCog,
  books: BookOpen,
  tasks: ListTodo,
  about: Info,
  attendance: UserCheck,
  salary: Wallet,
  budget: DollarSign,
  support: LifeBuoy,
  kpi: TrendingUp,
  branches: Building2,
  roles: ShieldCheck,
}

// Menyu tartibi (avvalgi sidebar bilan bir xil + yangi bo'limlar)
const ORDER = [
  'dashboard', 'performance', 'employees', 'users', 'branches', 'roles', 'books', 'tasks',
  'about', 'attendance', 'salary', 'budget', 'support', 'kpi',
]

export function buildNav(can: (module: string) => boolean): NavEntry[] {
  const items: NavEntry[] = ORDER.map(k => MODULES.find(m => m.key === k)!)
    .filter(m => m && !m.hideInNav && can(m.key))
    .map(m => ({ key: m.key, label: m.label, href: m.href, icon: ICONS[m.key] || Info }))

  items.push(
    { key: 'profile', label: 'Profil', href: '/dashboard/profile', icon: User, always: true },
    { key: 'settings', label: 'Sozlamalar', href: '/dashboard/settings', icon: Settings, always: true }
  )
  return items
}

export function isNavActive(pathname: string, href: string) {
  return pathname === href || (href !== '/dashboard' && pathname.startsWith(href))
}
