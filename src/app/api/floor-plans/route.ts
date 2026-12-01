/**
 * `GET /api/floor-plans?branch_id=` y `POST /api/floor-plans`
 * (`docs/operacion/futuro/floor-plan-2d-mvp-spec.md` §5.1-§5.5).
 *
 * La sesión se resuelve con `withAuth()` y se escribe con **el cliente de la
 * sesión** (RLS activa). Nunca se usa `service_role` en estas rutas.
 */
import { NextResponse } from 'next/server'

import { internalError, withAuth } from '@/lib/api-utils'
import { canReadFloorPlans, canWriteFloorPlans } from '@/lib/floorplan/access'
import { DEFAULT_ROOM } from '@/lib/floorplan/constants'
import { checkGeometry } from '@/lib/floorplan/geometry'
import {
  branchBelongsToStore,
  geometryDetails,
  isPayloadTooLarge,
  isUniqueViolation,
  payloadTooLarge,
  planError,
} from '@/lib/floorplan/http'
import type { Layout } from '@/lib/floorplan/types'
import { createFloorPlanSchema, floorPlanListQuerySchema } from '@/lib/validations/floorplan'
import { parseBody, parseQuery } from '@/lib/validations/http'

export const dynamic = 'force-dynamic'

/** Columnas del resumen; `layout` solo viaja en el detalle (§5.1). */
const PLAN_SUMMARY_COLUMNS =
  'id, store_id, branch_id, name, status, version, updated_at, updated_by, published_at'

export async function GET(request: Request) {
  try {
    const auth = await withAuth()
    if (auth.error) return auth.error

    if (!canReadFloorPlans(auth.profile.role)) {
      return planError(403, 'FORBIDDEN', 'No tienes permiso para ver los planos de esta tienda')
    }

    const parsed = parseQuery(request, floorPlanListQuerySchema)
    if ('error' in parsed) return parsed.error

    const branchId = parsed.data.branch_id
    if (!(await branchBelongsToStore(auth.supabase, branchId, auth.storeId))) {
      return planError(404, 'NOT_FOUND', 'Sucursal no encontrada en tu tienda')
    }

    const { data, error } = await auth.supabase
      .from('store_floor_plans')
      .select(PLAN_SUMMARY_COLUMNS)
      .eq('store_id', auth.storeId)
      .eq('branch_id', branchId)
      // 'published' > 'draft': el publicado queda primero (D-03, §5.1).
      .order('status', { ascending: false })
      .order('updated_at', { ascending: false })

    if (error) throw error

    const plans = data ?? []
    const preferred = plans.find((plan) => plan.status === 'published') ?? plans[0] ?? null

    return NextResponse.json({ plans, preferred_plan_id: preferred?.id ?? null })
  } catch (error) {
    return internalError('floor-plans.GET', error)
  }
}

export async function POST(request: Request) {
  try {
    const auth = await withAuth()
    if (auth.error) return auth.error

    if (!canWriteFloorPlans(auth.profile.role)) {
      return planError(403, 'FORBIDDEN', 'No tienes permiso para crear planos')
    }

    if (isPayloadTooLarge(request)) return payloadTooLarge()

    const parsed = await parseBody(request, createFloorPlanSchema)
    if ('error' in parsed) return parsed.error

    const { branch_id: branchId, name } = parsed.data
    const layout: Layout = parsed.data.layout ?? {
      version: 1,
      room: { ...DEFAULT_ROOM },
      fixtures: [],
    }

    const geometry = checkGeometry(layout)
    if (geometry.length > 0) {
      return planError(422, 'GEOMETRY_INVALID', 'El layout tiene fixtures fuera del local', {
        details: geometryDetails(geometry),
      })
    }

    const { data: branch, error: branchError } = await auth.supabase
      .from('branches')
      .select('id, name')
      .eq('id', branchId)
      .eq('store_id', auth.storeId)
      .maybeSingle()

    if (branchError) throw branchError
    if (!branch) return planError(404, 'NOT_FOUND', 'Sucursal no encontrada en tu tienda')

    const { data: plan, error } = await auth.supabase
      .from('store_floor_plans')
      .insert({
        store_id: auth.storeId,
        branch_id: branchId,
        name,
        layout,
        created_by: auth.user.id,
        updated_by: auth.user.id,
      })
      .select('*')
      .single()

    if (error) {
      if (isUniqueViolation(error)) {
        return planError(409, 'DUPLICATE_NAME', 'Ya existe un plano con ese nombre en la sucursal')
      }
      throw error
    }

    return NextResponse.json({ plan, branch, can_edit: true }, { status: 201 })
  } catch (error) {
    return internalError('floor-plans.POST', error)
  }
}
