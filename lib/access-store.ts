'use client'

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createClient } from '@/lib/supabase/client'
import { tx } from '@/lib/i18n-core'
import {
  isSuperAdminRole,
  resolvePermissions,
  hasPermission,
  LEGACY_ROLE_PERMISSIONS,
  DEFAULT_ROLE_LABELS,
  type PermissionAction,
} from '@/lib/permissions'

export interface Branch {
  id: string
  name: string
  address?: string | null
  phone?: string | null
  work_start_time?: string | null
  late_grace_minutes?: number | null
  is_active?: boolean
  is_main?: boolean
  created_at?: string
}

export interface RoleRow {
  key: string
  name: string
  description?: string | null
  permissions: string[]
  is_system?: boolean
}

export interface AccessProfile {
  id: string
  name: string
  email?: string | null
  role: string
  branch_id?: string | null
  custom_permissions?: string[] | null
  avatar_url?: string | null
}

interface AccessState {
  loaded: boolean
  loading: boolean
  profile: AccessProfile | null
  permissions: string[]
  isSuperAdmin: boolean
  branches: Branch[]
  roles: RoleRow[]
  /** 'all' (faqat super admin) yoki filial id */
  activeBranchId: string
  /** migratsiya (006) ishga tushirilganmi */
  branchesEnabled: boolean

  load: (force?: boolean) => Promise<void>
  reloadMeta: () => Promise<void>
  setActiveBranch: (id: string) => void
  reset: () => void
}

/** created_at ustuni bo'lmagan eski bazalarda ham ishlashi uchun: avval tartib bilan, xato bo'lsa tartibsiz */
async function selectOrdered(table: 'roles' | 'branches') {
  const supabase = createClient()
  const res = await supabase.from(table).select('*').order('created_at', { ascending: true })
  if (!res.error) return res
  return supabase.from(table).select('*')
}

let inflight: Promise<void> | null = null

/** Filial ID lari har doim string (bazada uuid yoki son bo'lishi mumkin) */
const normBranches = (rows: any[] | null | undefined): Branch[] =>
  (rows || []).map(b => ({ ...b, id: String(b.id) }))

export const useAccessStore = create<AccessState>()(
  persist(
    (set, get) => ({
      loaded: false,
      loading: false,
      profile: null,
      permissions: [],
      isSuperAdmin: false,
      branches: [],
      roles: [],
      activeBranchId: 'all',
      branchesEnabled: false,

      load: async (force = false) => {
        if (inflight) return inflight

        inflight = (async () => {
          set({ loading: true })
          try {
            const supabase = createClient()
            const { data: { session } } = await supabase.auth.getSession()
            const authUser = session?.user
            if (!authUser) {
              set({ profile: null, permissions: [], isSuperAdmin: false, loaded: true })
              return
            }
            // allaqachon shu user uchun yuklangan bo'lsa — qayta so'rov yubormaymiz
            if (!force && get().loaded && get().profile?.id === authUser.id) return

            const [{ data: profile }, rolesRes, branchesRes] = await Promise.all([
              supabase.from('profiles').select('*').eq('id', authUser.id).maybeSingle(),
              selectOrdered('roles'),
              selectOrdered('branches'),
            ])

            const role = String(profile?.role || 'administrator')
            const rolesOk = !rolesRes.error
            const roles: RoleRow[] = rolesOk
              ? (rolesRes.data || []) as RoleRow[]
              : Object.keys(DEFAULT_ROLE_LABELS).map(k => ({
                  key: k,
                  name: DEFAULT_ROLE_LABELS[k],
                  permissions: LEGACY_ROLE_PERMISSIONS[k] || [],
                  is_system: true,
                }))

            const roleRow = roles.find(r => r.key === role)
            const rolePerms = roleRow?.permissions ?? LEGACY_ROLE_PERMISSIONS[role] ?? []
            const superAdmin = isSuperAdminRole(role)
            const branches = branchesRes.error ? [] : normBranches(branchesRes.data)

            const accessProfile: AccessProfile | null = profile
              ? {
                  id: profile.id,
                  name: profile.name,
                  email: profile.email,
                  role,
                  branch_id: profile.branch_id != null ? String(profile.branch_id) : null,
                  custom_permissions: profile.custom_permissions ?? null,
                  avatar_url: profile.avatar_url ?? null,
                }
              : null

            // Filial tanlovi: oddiy xodim — faqat o'z filiali
            let activeBranchId = get().activeBranchId
            if (!superAdmin) {
              activeBranchId = accessProfile?.branch_id || 'all'
            } else if (activeBranchId !== 'all' && !branches.some(b => b.id === activeBranchId)) {
              activeBranchId = 'all'
            }

            set({
              profile: accessProfile,
              permissions: resolvePermissions(role, rolePerms, accessProfile?.custom_permissions),
              isSuperAdmin: superAdmin,
              roles,
              branches,
              branchesEnabled: !branchesRes.error,
              activeBranchId,
              loaded: true,
            })
          } catch (e) {
            console.error('[access] load error', e)
            set({ loaded: true })
          } finally {
            set({ loading: false })
            inflight = null
          }
        })()
        return inflight
      },

      reloadMeta: async () => {
        const [rolesRes, branchesRes] = await Promise.all([selectOrdered('roles'), selectOrdered('branches')])
        set({
          ...(rolesRes.error ? {} : { roles: (rolesRes.data || []) as RoleRow[] }),
          ...(branchesRes.error ? {} : { branches: normBranches(branchesRes.data), branchesEnabled: true }),
        })
      },

      setActiveBranch: (id: string) => {
        if (!get().isSuperAdmin) return
        set({ activeBranchId: id })
      },

      reset: () =>
        set({
          loaded: false,
          profile: null,
          permissions: [],
          isSuperAdmin: false,
          roles: [],
          branches: [],
          activeBranchId: 'all',
        }),
    }),
    {
      name: 'mx-access',
      partialize: s => ({ activeBranchId: s.activeBranchId }),
    }
  )
)

/** Komponentlar uchun qulay hook */
export function useAccess() {
  const state = useAccessStore()
  return {
    ...state,
    can: (module: string, action: PermissionAction = 'view') => hasPermission(state.permissions, module, action),
    roleLabel: (key?: string | null) => {
      if (!key) return ''
      return tx(state.roles.find(r => r.key === key)?.name || DEFAULT_ROLE_LABELS[key] || key)
    },
    branchName: (id?: string | null) => {
      if (!id) return '—'
      return tx(state.branches.find(b => b.id === String(id))?.name || '—')
    },
    /** so'rovlarga qo'shiladigan filial filtri (null = filtr yo'q) */
    branchFilter: state.activeBranchId && state.activeBranchId !== 'all' ? String(state.activeBranchId) : null,
  }
}

/** Store tashqarisidan (masalan lib/store.ts) joriy filial filtri */
export function getActiveBranchFilter(): string | null {
  const { activeBranchId, isSuperAdmin, profile } = useAccessStore.getState()
  if (!isSuperAdmin) return profile?.branch_id || null
  return activeBranchId && activeBranchId !== 'all' ? activeBranchId : null
}

/** API so'rovlari uchun Authorization header */
export async function authHeaders(): Promise<Record<string, string>> {
  const supabase = createClient()
  const { data: { session } } = await supabase.auth.getSession()
  return {
    'Content-Type': 'application/json',
    ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
  }
}
