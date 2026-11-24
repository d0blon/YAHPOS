import { createClient } from '@/lib/supabase'
import { NextResponse } from 'next/server'
import { roleIn } from '@/lib/constants/roles'

/**
 * Matriz de permisos por operación (hallazgos A-01…A-08).
 * Fuente única: cualquier ruta con método != GET debe declarar `roles`.
 */
/** Configuración, datos maestros, inventario, logo (A-01, A-07). */
export const MANAGEMENT_ROLES = ['owner', 'admin', 'manager'] as const
/** Staff que opera el POS: caja, órdenes, lectura de configuración operativa. */
export const STAFF_ROLES = ['owner', 'admin', 'manager', 'cashier'] as const
/** Verificación de identidad de cliente (M-07 / customers/verify). */
export const IDENTITY_VERIFICATION_ROLES = ['owner', 'admin', 'manager', 'cashier'] as const

export function apiError(message: string, status: number = 400) {
  return NextResponse.json({ error: message }, { status })
}

function newErrorId(): string {
  const cryptoRef = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
  const raw = cryptoRef?.randomUUID?.() ?? Math.random().toString(36).slice(2)
  return `err_${raw.replace(/-/g, '').slice(0, 12)}`
}

/**
 * Error interno opaco (M-06): el detalle queda solo en el log del servidor y el
 * cliente recibe un mensaje genérico con un `errorId` para correlacionar.
 */
export function internalError(scope: string, error: unknown, message = 'Error interno del servidor') {
  const errorId = newErrorId()
  console.error(`[${scope}] ${errorId}:`, error)
  return NextResponse.json({ error: message, errorId }, { status: 500 })
}

export type WithAuthOptions = {
  /** Roles permitidos. Si se omite, solo se exige sesión + tienda (compatibilidad). */
  roles?: readonly string[]
}

export async function withAuth(options: WithAuthOptions = {}) {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) {
    return { error: apiError('No autorizado', 401), supabase }
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('store_id, role')
    .eq('id', user.id)
    .single()

  if (!profile?.store_id) {
    return { error: apiError('Perfil sin tienda', 403), supabase }
  }

  // Autorización intra-tenant: sesión + tienda NO bastan. Un `customer` pertenece
  // a la tienda, así que sin este gate podía ejecutar acciones de staff.
  if (options.roles && options.roles.length > 0 && !roleIn(profile.role, options.roles)) {
    return {
      error: apiError('Prohibido: tu rol no tiene permiso para esta operación', 403),
      supabase,
    }
  }

  return { user, profile, supabase, storeId: profile.store_id, role: profile.role }
}

export function requireStoreAccess(
  profile: { store_id: string | null },
  targetStoreId: string
) {
  return profile.store_id === targetStoreId
}
