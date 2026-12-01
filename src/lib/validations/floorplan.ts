/**
 * Envelopes de request de la API de planos (`docs/operacion/futuro/floor-plan-2d-mvp-spec.md` §5.2).
 *
 * El contrato del layout NO se redeclara acá: se importa `layoutSchema` de
 * `src/lib/floorplan/types.ts` (única definición, §2.9). Este archivo solo envuelve
 * ese schema en los payloads de crear/guardar/publicar y en el query de la lista.
 */
import { z } from 'zod'

import { layoutSchema } from '@/lib/floorplan/types'

const uuid = z.string().uuid()
const name = z.string().trim().min(1).max(80)

/** `GET /api/floor-plans?branch_id=<uuid>` (§5.1). */
export const floorPlanListQuerySchema = z
  .object({
    branch_id: uuid,
  })
  .strict()

/** `POST /api/floor-plans` (§5.2). Si falta `layout` se usa el DEFAULT válido de la DB. */
export const createFloorPlanSchema = z
  .object({
    branch_id: uuid,
    name: name.default('Plano principal'),
    layout: layoutSchema.optional(),
  })
  .strict()

/** `PATCH /api/floor-plans/[id]` (§5.2). `expected_version` es obligatorio (§5.4). */
export const saveFloorPlanSchema = z
  .object({
    name: name.optional(),
    layout: layoutSchema,
    expected_version: z.number().int().positive(),
  })
  .strict()

/** `POST /api/floor-plans/[id]/publish` (§5.2). */
export const publishFloorPlanSchema = z
  .object({
    expected_version: z.number().int().positive(),
  })
  .strict()

/** Params dinámicos de `/api/floor-plans/[id]`. */
export const floorPlanIdParamsSchema = z.object({ id: uuid })

export type FloorPlanListQuery = z.infer<typeof floorPlanListQuerySchema>
export type CreateFloorPlanPayload = z.infer<typeof createFloorPlanSchema>
export type SaveFloorPlanPayload = z.infer<typeof saveFloorPlanSchema>
export type PublishFloorPlanPayload = z.infer<typeof publishFloorPlanSchema>
