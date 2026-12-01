/**
 * `POST /api/floor-plans/[id]/publish` (§5.1, §3.7).
 *
 * Pre-chequea visibilidad y versión bajo RLS para responder 404/409 explícitos y
 * luego llama a la RPC `publish_store_floor_plan` (SECURITY INVOKER, migración 057),
 * que desmarca el publicado anterior y marca este en una sola transacción.
 */
import { NextResponse } from 'next/server'

import { internalError, withAuth } from '@/lib/api-utils'
import { canWriteFloorPlans } from '@/lib/floorplan/access'
import { checkGeometry, findCollisions } from '@/lib/floorplan/geometry'
import {
  collisionDetails,
  geometryDetails,
  isPayloadTooLarge,
  isUniqueViolation,
  payloadTooLarge,
  planError,
} from '@/lib/floorplan/http'
import { layoutSchema } from '@/lib/floorplan/types'
import { floorPlanIdParamsSchema, publishFloorPlanSchema } from '@/lib/validations/floorplan'
import { parseBody, parseParams } from '@/lib/validations/http'

export const dynamic = 'force-dynamic'

interface PublishRouteContext {
  params: Promise<{ id: string }>
}

export async function POST(request: Request, context: PublishRouteContext) {
  try {
    const auth = await withAuth()
    if (auth.error) return auth.error

    if (!canWriteFloorPlans(auth.profile.role)) {
      return planError(403, 'FORBIDDEN', 'No tienes permiso para publicar este plano')
    }

    if (isPayloadTooLarge(request)) return payloadTooLarge()

    const parsedParams = parseParams(await context.params, floorPlanIdParamsSchema)
    if ('error' in parsedParams) return parsedParams.error

    const parsedBody = await parseBody(request, publishFloorPlanSchema)
    if ('error' in parsedBody) return parsedBody.error

    const planId = parsedParams.data.id
    const expectedVersion = parsedBody.data.expected_version

    const { data: plan, error: readError } = await auth.supabase
      .from('store_floor_plans')
      .select('*')
      .eq('id', planId)
      .eq('store_id', auth.storeId)
      .maybeSingle()

    if (readError) throw readError
    if (!plan) return planError(404, 'NOT_FOUND', 'Plano no encontrado')

    if (plan.version !== expectedVersion) {
      return planError(
        409,
        'VERSION_CONFLICT',
        'Otra sesión guardó cambios en este plano. Recárgalo para continuar.',
        { current_version: plan.version },
      )
    }

    // El layout guardado viene de la DB: se revalida antes de publicar (§5.5).
    const parsedLayout = layoutSchema.safeParse(plan.layout)
    if (!parsedLayout.success) {
      return planError(422, 'GEOMETRY_INVALID', 'El layout guardado no cumple el contrato', {
        details: parsedLayout.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          code: 'INVALID_LAYOUT',
          message: issue.message,
        })),
      })
    }

    const geometry = checkGeometry(parsedLayout.data)
    if (geometry.length > 0) {
      return planError(422, 'GEOMETRY_INVALID', 'El layout tiene fixtures fuera del local', {
        details: geometryDetails(geometry),
      })
    }

    const collisions = findCollisions(parsedLayout.data)
    if (collisions.length > 0) {
      return planError(422, 'GEOMETRY_INVALID', 'No se puede publicar un plano con solapes', {
        details: collisionDetails(collisions),
      })
    }

    const { data: published, error: rpcError } = await auth.supabase.rpc('publish_store_floor_plan', {
      p_plan_id: planId,
      p_expected_version: expectedVersion,
    })

    if (rpcError) {
      const code = (rpcError as { code?: string }).code
      if (code === '42501') {
        return planError(403, 'FORBIDDEN', 'No tienes permiso para publicar este plano')
      }
      if (code === 'P0002') {
        return planError(
          409,
          'VERSION_CONFLICT',
          'Otra sesión modificó el plano. Recárgalo para continuar.',
        )
      }
      if (isUniqueViolation(rpcError)) {
        return planError(409, 'VERSION_CONFLICT', 'Otra sesión publicó un plano de esta sucursal')
      }
      throw rpcError
    }

    return NextResponse.json({ plan: published })
  } catch (error) {
    return internalError('floor-plans.[id].publish.POST', error)
  }
}
