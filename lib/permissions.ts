// =====================================================================
// RUXSATLAR TIZIMI (klient va serverda bir xil ishlatiladi)
// ---------------------------------------------------------------------
// Har bir bo'lim (module) uchun ikki daraja bor:
//   <module>.view   — bo'limni ko'rish
//   <module>.manage — qo'shish / tahrirlash / o'chirish
// Director va CTO — super admin: har doim hamma ruxsat + barcha filiallar.
// =====================================================================

export const SUPER_ADMIN_ROLES = ['director', 'cto'] as const

export type PermissionAction = 'view' | 'manage'

export interface ModuleDef {
  key: string
  label: string
  href: string
  description: string
  /** faqat director/cto uchun (ruxsat berib bo'lmaydi) */
  superOnly?: boolean
  /** menyuda ko'rsatilmaydi (sahifa ochiq qoladi) */
  hideInNav?: boolean
}

export const MODULES: ModuleDef[] = [
  { key: 'dashboard', label: 'Bosh sahifa', href: '/dashboard', description: 'Asosiy statistika' },
  { key: 'performance', label: 'Samaradorlik', href: '/dashboard/performance', description: 'Xodimlar samaradorligi' },
  { key: 'employees', label: 'Xodimlar', href: '/dashboard/employees', description: "Xodimlar ro'yxati" },
  { key: 'users', label: 'Foydalanuvchilar', href: '/admin/users', description: 'Akkaunt yaratish va tahrirlash' },
  { key: 'books', label: "O'quv anjomlari", href: '/dashboard/books', description: 'Kitob, daftar va boshqa sotuvlar' },
  { key: 'tasks', label: 'Vazifalar', href: '/dashboard/tasks', description: 'Vazifalar boshqaruvi' },
  { key: 'attendance', label: 'Attendance', href: '/dashboard/attendance', description: 'Kim keldi, kim kech qoldi' },
  { key: 'salary', label: 'Maosh', href: '/dashboard/salary', description: 'Maosh va jarimalar' },
  { key: 'budget', label: 'Byudjet', href: '/dashboard/budget', description: "Byudjet so'rovlari" },
  { key: 'support', label: "Qo'llab-quvvatlash", href: '/dashboard/support', description: 'Muammo yuborish' },
  { key: 'kpi', label: 'KPI', href: '/dashboard/kpi', description: "KPI ko'rsatkichlari", hideInNav: true },
  { key: 'about', label: 'Platforma haqida', href: '/dashboard/about', description: "Ma'lumot" },
  { key: 'branches', label: 'Filiallar', href: '/dashboard/branches', description: 'Filiallarni boshqarish', superOnly: true },
  { key: 'roles', label: 'Rollar va ruxsatlar', href: '/dashboard/roles', description: 'Rol yaratish, ruxsat berish', superOnly: true },
]

/** Har kim uchun ochiq sahifalar (ruxsat tekshirilmaydi) */
export const ALWAYS_ALLOWED_PATHS = ['/dashboard/profile', '/dashboard/settings']

export function isSuperAdminRole(role?: string | null): boolean {
  return !!role && (SUPER_ADMIN_ROLES as readonly string[]).includes(role)
}

export function permKey(module: string, action: PermissionAction = 'view') {
  return `${module}.${action}`
}

/** Foydalanuvchining amaldagi ruxsatlari */
export function resolvePermissions(
  role: string | null | undefined,
  rolePermissions: string[] | null | undefined,
  customPermissions: string[] | null | undefined
): string[] {
  if (isSuperAdminRole(role)) {
    return MODULES.flatMap(m => [permKey(m.key, 'view'), permKey(m.key, 'manage')])
  }
  const base = Array.isArray(customPermissions) ? customPermissions : rolePermissions || []
  const superOnly = new Set(MODULES.filter(m => m.superOnly).map(m => m.key))
  const set = new Set<string>()
  for (const p of base) {
    const [mod, action] = p.split('.')
    if (!mod || superOnly.has(mod)) continue
    set.add(p)
    // manage bor bo'lsa view ham bo'lishi shart
    if (action === 'manage') set.add(permKey(mod, 'view'))
  }
  return Array.from(set)
}

export function hasPermission(perms: string[], module: string, action: PermissionAction = 'view') {
  return perms.includes(permKey(module, action))
}

/** Sahifa yo'lidan bo'lim kalitini topish (eng uzun mos keluvchi) */
export function moduleForPath(pathname: string): ModuleDef | null {
  if (ALWAYS_ALLOWED_PATHS.some(p => pathname.startsWith(p))) return null
  // eski director/attendance sahifasi
  if (pathname.startsWith('/dashboard/director/attendance')) {
    return MODULES.find(m => m.key === 'attendance') || null
  }
  let best: ModuleDef | null = null
  for (const m of MODULES) {
    const match = m.href === '/dashboard' ? pathname === '/dashboard' : pathname === m.href || pathname.startsWith(m.href + '/')
    if (match && (!best || m.href.length > best.href.length)) best = m
  }
  return best
}

/** Barcha ruxsatlar ro'yxati (validatsiya uchun) */
export const ALL_PERMISSIONS = MODULES.filter(m => !m.superOnly).flatMap(m => [
  permKey(m.key, 'view'),
  permKey(m.key, 'manage'),
])

export function sanitizePermissions(input: unknown): string[] {
  if (!Array.isArray(input)) return []
  const allowed = new Set(ALL_PERMISSIONS)
  return Array.from(new Set(input.filter((p): p is string => typeof p === 'string' && allowed.has(p))))
}

export const DEFAULT_ROLE_LABELS: Record<string, string> = {
  director: 'Direktor',
  cto: 'CTO',
  academic_director: 'Akademik direktor',
  academic_manager: 'Akademik menejer',
  marketing_manager: 'Marketing menejer',
  administrator: 'Administrator',
  teacher: "O'qituvchi",
}

/** Yangi rol kalitini nomidan yasash: "Qabul bo'limi" -> "qabul_bolimi" */
export function slugifyRoleKey(name: string) {
  return name
    .toLowerCase()
    .replace(/[ʻʼ'`‘’]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40)
}

/**
 * Migratsiya (006) hali ishga tushirilmagan bo'lsa ishlatiladigan zaxira
 * ruxsatlar — avvalgi menyu bilan bir xil, sayt buzilmasligi uchun.
 */
const STAFF_DEFAULT = ['dashboard.view', 'tasks.view', 'tasks.manage', 'salary.view', 'budget.view', 'budget.manage', 'support.view', 'support.manage', 'about.view']
export const LEGACY_ROLE_PERMISSIONS: Record<string, string[]> = {
  academic_director: STAFF_DEFAULT,
  academic_manager: STAFF_DEFAULT,
  marketing_manager: STAFF_DEFAULT,
  administrator: [...STAFF_DEFAULT, 'books.view', 'books.manage'],
  teacher: ['dashboard.view', 'tasks.view', 'support.view', 'support.manage', 'about.view'],
}
