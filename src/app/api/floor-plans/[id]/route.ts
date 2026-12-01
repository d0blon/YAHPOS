/**
 * `GET`, `PATCH` y `DELETE` de `/api/floor-plans/[id]`
 * (`docs/operacion/futuro/floor-plan-2d-mvp-spec.md` §5.1-§5.5).
 *
 * Versionado optimista: `PATCH` exige `expected_version` y filtra el UPDATE por
 * `version`; el trigger de 057 sube `version` en +1. Si el UPDATE no toca filas se
 * distingue 404 (el plano ya no es visible) de 409 (otra sesión guardó antes).
 */
import { NextResponse } from 'next/server'

import { internalError, withAuth } from '@/lib/api-utils'
import { canReadFloorPlans, canWriteFloorPlans } from '@/lib/floorplan/access'
import { checkGeometry } from '@/lib/floorplan/geometry'
import {
  geometryDetails,
  isPayloadTooLarge,
  isUniqueViolation,
  payloadTooLarge,
  planError,
} from '@/lib/floorplan/http'
import { floorPlanIdParamsSchema, saveFloorPlanSchema } from '@/lib/validations/floorplan'
import { parseBody, parseParams } from '@/lib/validations/http'

export const dynamic = 'force-dynamic'

interface PlanRouteContext {
  params: Promise<{ id: string }>
}

export async function GET(_request: Request, context: PlanRouteContext) {
  try {
    const auth = await withAuth()
    if (auth.error) return auth.error

    if (!canReadFloorPlans(auth.profile.role)) {
      return planError(403, 'FORBIDDEN', 'No tienes permiso para ver este plano')
    }

    const parsed = parseParams(await context.params, floorPlanIdParamsSchema)
    if ('error' in parsed) return parsed.error

    const { data: plan, error } = await auth.supabase
      .from('store_floor_plans')
      .select('*')
      .eq('id', parsed.data.id)
      .eq('store_id', auth.storeId)
      .maybeSingle()

    if (error) throw error
    if (!plan) return planError(404, 'NOT_FOUND', 'Plano no encontrado')

    const { data: branch, error: branchError } = await auth.supabase
      .from('branches')
      .select('id, name')
      .eq('id', plan.branch_id)
      .maybeSingle()

    if (branchError) throw branchError

    return NextResponse.json({
      plan,
      branch: branch ?? { id: plan.branch_id, name: 'Sucursal' },
      can_edit: canWriteFloorPlans(auth.profile.role),
    })
  } catch (error) {
    return internalError('floor-plans.[id].GET', error)
  }
}

export async function PATCH(request: Request, context: PlanRouteContext) {
  try {
    const auth = await withAuth()
    if (auth.error) return auth.error

    if (!canWriteFloorPlans(auth.profile.role)) {
      return planError(403, 'FORBIDDEN', 'No tienes permiso para guardar este plano')
    }

    if (isPayloadTooLarge(request)) return payloadTooLarge()

    const parsedParams = parseParams(await context.params, floorPlanIdParamsSchema)
    if ('error' in parsedParams) return parsedParams.error

    const parsedBody = await parseBody(request, saveFloorPlanSchema)
    if ('error' in parsedBody) return parsedBody.error

    const { layout, name, expected_version: expectedVersion } = parsedBody.data

    const geometry = checkGeometry(layout)
    if (geometry.length > 0) {
      return planError(422, 'GEOMETRY_INVALID', 'El layout tiene fixtures fuera del local', {
        details: geometryDetails(geometry),
      })
    }

    const planId = parsedParams.data.id

    // 404 vs 409: primero se comprueba visibilidad bajo RLS.
    const { data: existing, error: readError } = await auth.supabase
      .from('store_floor_plans')
      .select('id, version')
      .eq('id', planId)
      .eq('store_id', auth.storeId)
      .maybeSingle()

    if (readError) throw readError
    if (!existing) return planError(404, 'NOT_FOUND', 'Plano no encontrado')

    const patch: Record<string, unknown> = { layout, updated_by: auth.user.id }
    if (name) patch.name = name

    const { data: updated, error: updateError } = await auth.supabase
      .from('store_floor_plans')
      .update(patch)
      .eq('id', planId)
      .eq('store_id', auth.storeId)
      .eq('version', expectedVersion)
      .select('*')
      .maybeSingle()

    if (updateError) {
      if (isUniqueViolation(updateError)) {
        return planError(409, 'DUPLICATE_NAME', 'Ya existe un plano con ese nombre en la sucursal')
      }
      throw updateError
    }

    if (!updated) {
      const { data: current, error: currentError } = await auth.supabase
        .from('store_floor_plans')
        .select('version')
        .eq('id', planId)
        .eq('store_id', auth.storeId)
        .maybeSingle()

      if (currentError) throw currentError
      if (!current) return planError(404, 'NOT_FOUND', 'Plano no encontrado')

      return planError(
        409,
        'VERSION_CONFLICT',
        'Otra sesión guardó cambios en este plano. Recárgalo para continuar.',
        { current_version: current.version },
      )
    }

    return NextResponse.json({ plan: updated })
  } catch (error) {
    return internalError('floor-plans.[id].PATCH', error)
  }
}

export async function DELETE(_request: Request, context: PlanRouteContext) {
  try {
    const auth = await withAuth()
    if (auth.error) return auth.error

    if (!canWriteFloorPlans(auth.profile.role)) {
      return planError(403, 'FORBIDDEN', 'No tienes permiso para borrar este plano')
    }

    const parsed = parseParams(await context.params, floorPlanIdParamsSchema)
    if ('error' in parsed) return parsed.error

    const { data, error } = await auth.supabase
      .from('store_floor_plans')
      .delete()
      .eq('id', parsed.data.id)
      .eq('store_id', auth.storeId)
      .select('id')
      .maybeSingle()

    if (error) throw error
    if (!data) return planError(404, 'NOT_FOUND', 'Plano no encontrado')

    return new NextResponse(null, { status: 204 })
  } catch (error) {
    return internalError('floor-plans.[id].DELETE', error)
  }
}
