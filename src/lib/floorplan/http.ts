/**
 * Utilidades de servidor compartidas por las rutas de `/api/floor-plans`.
 *
 * Solo lo importan route handlers (usa `NextResponse`). El contrato de errores es
 * el de `docs/operacion/futuro/floor-plan-2d-mvp-spec.md` §5.3: `{ error, code }`
 * y, cuando aplica, `details` por fixture o `current_version` para el 409.
 */
import { NextResponse } from 'next/server'

import type { withAuth } from '@/lib/api-utils'

import type { CollisionPair, GeometryIssue } from './geometry'

/** Cliente Supabase de la sesión (RLS activa), tal como lo devuelve `withAuth()`. */
export type SessionSupabase = Awaited<ReturnType<typeof withAuth>>['supabase']

export type FloorPlanErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VERSION_CONFLICT'
  | 'DUPLICATE_NAME'
  | 'PAYLOAD_TOO_LARGE'
  | 'GEOMETRY_INVALID'
  | 'INTERNAL_ERROR'

export function planError(
  status: number,
  code: FloorPlanErrorCode,
  message: string,
  extra?: Record<string, unknown>,
) {
  return NextResponse.json({ error: message, code, ...extra }, { status })
}

/**
 * Revalida `branch_id` contra la tienda de la sesión antes de leer o escribir
 * (§5.5 punto 3). La RLS no relaciona `branch_id` con `store_id`; la FK compuesta
 * de 057 lo impide en la DB, pero acá se responde 404 explícito.
 */
export async function branchBelongsToStore(
  supabase: SessionSupabase,
  branchId: string,
  storeId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('branches')
    .select('id')
    .eq('id', branchId)
    .eq('store_id', storeId)
    .maybeSingle()

  if (error) throw error
  return Boolean(data)
}

/** `details` del 422 para fixtures fuera del local (§5.3). */
export function geometryDetails(issues: GeometryIssue[]) {
  return issues.map((issue) => ({
    fixture_id: issue.fixtureId,
    code: issue.code,
    message: issue.message,
  }))
}

/** `details` del 422 al publicar con solapes (§5.3). */
export function collisionDetails(pairs: CollisionPair[]) {
  return pairs.map((pair) => ({
    fixture_id: pair.a,
    code: 'COLLISION',
    message: `el fixture se solapa con ${pair.b}`,
  }))
}

/** PostgREST devuelve `23505` en choques del único `(store_id, branch_id, name)`. */
export function isUniqueViolation(error: { code?: string } | null | undefined): boolean {
  return error?.code === '23505'
}

/** §5.3: cuerpos de más de 1 MiB se rechazan con 413 antes de parsear. */
export const MAX_FLOOR_PLAN_BODY_BYTES = 1024 * 1024

export function isPayloadTooLarge(request: Request): boolean {
  const header = request.headers.get('content-length')
  if (!header) return false
  const length = Number(header)
  return Number.isFinite(length) && length > MAX_FLOOR_PLAN_BODY_BYTES
}

export function payloadTooLarge() {
  return planError(413, 'PAYLOAD_TOO_LARGE', 'El layout supera el máximo de 1 MiB')
}
