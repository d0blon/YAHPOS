/**
 * Matriz de acceso del plano 2D, alineada con la RLS de la migración 057
 * (`docs/operacion/futuro/floor-plan-2d-mvp-spec.md` §4.5).
 *
 * Es defensa en profundidad (§4.8): la RLS ya filtra por `store_id` y rol, pero la
 * API responde 403 explícito en vez de dejar que PostgREST devuelva 0 filas.
 *
 * Nota (ratificado 2026-12-01): el dueño respondió "owner y admin editan, trabajadores solo ven"
 * (comentario en la tarjeta raíz t_9a2f034d, D-02). La RLS 057, la RPC publish y esta constante usan
 * `['owner','admin']`; `manager` (encargado de turno) queda en solo lectura.
 */
import { roleIn } from '@/lib/constants/roles'

/** Roles con lectura del plano: todo el staff de la tienda activa (§4.5). */
export const FLOOR_PLAN_READ_ROLES = [
  'owner',
  'admin',
  'manager',
  'cashier',
  'warehouse',
  'developer',
] as const

/**
 * Roles con escritura/publicación: decisión D-02 del dueño (2026-12-01) para el staff de la
 * tienda (owner y admin). `developer` se mantiene por el bypass de plataforma de
 * `has_store_role` (§4.6): es acceso de soporte, no un trabajador de la tienda.
 */
export const FLOOR_PLAN_WRITE_ROLES = ['owner', 'admin', 'developer'] as const

export function canReadFloorPlans(role: string | null | undefined): boolean {
  return roleIn(role, FLOOR_PLAN_READ_ROLES)
}

export function canWriteFloorPlans(role: string | null | undefined): boolean {
  return roleIn(role, FLOOR_PLAN_WRITE_ROLES)
}
