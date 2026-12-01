/**
 * Matriz de acceso del plano 2D, alineada con la RLS de la migración 057
 * (`docs/operacion/futuro/floor-plan-2d-mvp-spec.md` §4.5).
 *
 * Es defensa en profundidad (§4.8): la RLS ya filtra por `store_id` y rol, pero la
 * API responde 403 explícito en vez de dejar que PostgREST devuelva 0 filas.
 *
 * Nota: el dueño respondió "owner y admin editan, trabajadores solo ven"
 * (comentario en la tarjeta raíz t_9a2f034d). La RLS 057 ya está escrita con
 * `owner/admin/manager`; se mantiene esa matriz para no contradecir la migración
 * aprobada. Cambiarla exige migración + esta constante en el mismo cambio.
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

/** Roles con escritura/publicación: misma matriz que la policy FOR ALL de 057. */
export const FLOOR_PLAN_WRITE_ROLES = ['owner', 'admin', 'manager'] as const

export function canReadFloorPlans(role: string | null | undefined): boolean {
  return roleIn(role, FLOOR_PLAN_READ_ROLES)
}

export function canWriteFloorPlans(role: string | null | undefined): boolean {
  return roleIn(role, FLOOR_PLAN_WRITE_ROLES)
}
