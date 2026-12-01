/**
 * Contrato del layout del plano 2D (centímetros enteros).
 *
 * Única definición del esquema: servidor y cliente importan este mismo archivo
 * (spec `docs/operacion/futuro/floor-plan-2d-mvp-spec.md` §2.9).
 *
 * Reglas que este archivo NO valida por diseño (§2.9):
 * - que el AABB quede dentro del local → `checkGeometry()` en `geometry.ts`;
 * - que no haya solapes → `findCollisions()` en `geometry.ts`.
 * Un borrador a medio editar puede solaparse; solo se exige al publicar.
 */
import { z } from 'zod'

export const FIXTURE_TYPES = ['gondola', 'refrigerador', 'caja', 'estante', 'isla', 'otro'] as const
export type FixtureType = (typeof FIXTURE_TYPES)[number]

export const ROTATIONS = [0, 90, 180, 270] as const
export type Rotation = (typeof ROTATIONS)[number]

/** Grilla fija del MVP en cm; es una ayuda de edición, no se persiste. */
export const GRID_CM = 10
export const MIN_FIXTURE_CM = 10
export const MIN_ROOM_CM = 100
export const MAX_ROOM_CM = 10_000
export const MAX_FIXTURES = 300
export const MAX_METADATA_BYTES = 2_048
export const MAX_Z_INDEX = 9_999
/** Solape mínimo (cm) para considerar colisión: 0 cm (borde con borde) no colisiona. */
export const COLLISION_TOLERANCE_CM = 1

const cm = (min: number, max = MAX_ROOM_CM) =>
  z.number().int('Debe ser un entero en centímetros').min(min).max(max)

export const rotationSchema = z.union([
  z.literal(0),
  z.literal(90),
  z.literal(180),
  z.literal(270),
])

export const roomSchema = z
  .object({
    ancho_cm: cm(MIN_ROOM_CM),
    alto_cm: cm(MIN_ROOM_CM),
  })
  .strict()

export const fixtureSchema = z
  .object({
    id: z.string().uuid(),
    tipo: z.enum(FIXTURE_TYPES),
    x_cm: cm(0),
    y_cm: cm(0),
    ancho_cm: cm(MIN_FIXTURE_CM),
    alto_cm: cm(MIN_FIXTURE_CM),
    rotacion_deg: rotationSchema,
    z_index: z.number().int().min(0).max(MAX_Z_INDEX),
    metadata: z.record(z.string(), z.unknown()).default({}),
  })
  .strict()

export type Fixture = z.infer<typeof fixtureSchema>
export type Room = z.infer<typeof roomSchema>

/**
 * Dimensiones del AABB efectivo: en 90/270 se intercambian los ejes.
 * Rotar no cambia `ancho_cm`/`alto_cm`; el swap ocurre solo al calcular la huella.
 */
export function effectiveSize(f: Pick<Fixture, 'ancho_cm' | 'alto_cm' | 'rotacion_deg'>) {
  const swap = f.rotacion_deg === 90 || f.rotacion_deg === 270
  return { w: swap ? f.alto_cm : f.ancho_cm, h: swap ? f.ancho_cm : f.alto_cm }
}

/** AABB del fixture ya rotado. `x_cm`/`y_cm` son su esquina superior izquierda. */
export function aabb(f: Fixture) {
  const { w, h } = effectiveSize(f)
  return { x: f.x_cm, y: f.y_cm, w, h }
}

export const layoutSchema = z
  .object({
    version: z.literal(1),
    room: roomSchema,
    fixtures: z.array(fixtureSchema).max(MAX_FIXTURES),
  })
  .strict()
  .superRefine((layout, ctx) => {
    const ids = new Set<string>()
    layout.fixtures.forEach((f, i) => {
      if (ids.has(f.id)) {
        ctx.addIssue({ code: 'custom', path: ['fixtures', i, 'id'], message: 'id duplicado en el layout' })
      }
      ids.add(f.id)

      // El contrato (§2.9) mide la serialización de `metadata` en caracteres.
      if (JSON.stringify(f.metadata).length > MAX_METADATA_BYTES) {
        ctx.addIssue({
          code: 'custom',
          path: ['fixtures', i, 'metadata'],
          message: `metadata supera ${MAX_METADATA_BYTES} bytes`,
        })
      }
    })
  })

export type Layout = z.infer<typeof layoutSchema>
