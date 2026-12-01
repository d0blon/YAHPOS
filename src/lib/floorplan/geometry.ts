/**
 * Geometría pura del editor de planos: snap, rotación, resize y colisión.
 *
 * Sin React, sin konva y sin DOM: todo se calcula en centímetros enteros y se puede
 * testear con Jest. Contrato en `docs/operacion/futuro/floor-plan-2d-mvp-spec.md` §2.5–§2.6.
 *
 * Convención de coordenadas:
 * - `x_cm`/`y_cm` = esquina superior izquierda del **AABB ya rotado**.
 * - `ancho_cm`/`alto_cm` = dimensiones locales, **sin rotación** (no se intercambian al rotar).
 */
import {
  COLLISION_TOLERANCE_CM,
  GRID_CM,
  MIN_FIXTURE_CM,
  aabb,
  effectiveSize,
  type Fixture,
  type Layout,
  type Rotation,
  type Room,
  layoutSchema,
} from './types'

export type RotateDirection = 'cw' | 'ccw'

export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

const HANDLES: readonly Handle[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']

/** Rectángulo alineado a los ejes en cm; `w`/`h` siempre positivos. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface GeometryIssue {
  fixtureId: string
  code: 'OUT_OF_ROOM'
  message: string
}

export interface CollisionPair {
  a: string
  b: string
}

export interface LayoutIssue {
  path: string
  message: string
}

export type LayoutValidation =
  | { success: true; layout: Layout; issues: [] }
  | { success: false; layout: null; issues: LayoutIssue[] }

/** Redondeo canónico al persistir: 0.5 → 1. */
export function roundCm(cm: number): number {
  return Math.round(cm)
}

/** Snap a grilla, hacia arriba o hacia abajo según el más cercano (0.5 sube). */
export function snapToGrid(cm: number, gridCm: number = GRID_CM): number {
  if (!Number.isFinite(cm)) throw new RangeError('snapToGrid: el valor debe ser finito')
  if (!Number.isFinite(gridCm) || gridCm <= 0) throw new RangeError('snapToGrid: la grilla debe ser > 0')
  return Math.round(cm / gridCm) * gridCm
}

/**
 * Snap de **arrastre**: encaja solo la posición del AABB a la grilla.
 *
 * No toca `ancho_cm`/`alto_cm`: el contrato permite dimensiones que no son múltiplos de
 * 10 cm y arrastrar no debe redimensionar. Para snapear el borde al soltar un resize se
 * usa `resize(fixture, handle, deltaCm, gridCm)`.
 * No se usa al rotar (§2.5: `rotate90` no aplica snap).
 */
export function snapFixture(fixture: Fixture, gridCm: number = GRID_CM): Fixture {
  return {
    ...fixture,
    x_cm: snapToGrid(fixture.x_cm, gridCm),
    y_cm: snapToGrid(fixture.y_cm, gridCm),
  }
}

/**
 * Rota 90° conservando el **centro del AABB** (§2.6).
 *
 * No intercambia `ancho_cm`/`alto_cm`: solo cambia `rotacion_deg` y recalcula `x_cm`/`y_cm`
 * con el tamaño efectivo nuevo. No aplica snap; redondea a cm entero.
 */
export function rotate90(fixture: Fixture, dir: RotateDirection = 'cw'): Fixture {
  const { w, h } = effectiveSize(fixture)
  const cx = fixture.x_cm + w / 2
  const cy = fixture.y_cm + h / 2

  const step = dir === 'cw' ? 90 : -90
  const rotation = (((fixture.rotacion_deg + step) % 360) + 360) % 360
  const next = rotation as Rotation

  const nextSize = effectiveSize({
    ancho_cm: fixture.ancho_cm,
    alto_cm: fixture.alto_cm,
    rotacion_deg: next,
  })

  return {
    ...fixture,
    rotacion_deg: next,
    x_cm: Math.round(cx - nextSize.w / 2),
    y_cm: Math.round(cy - nextSize.h / 2),
  }
}

/**
 * Redimensiona desde uno de los 8 handles del AABB.
 *
 * - El borde arrastrado se mueve `deltaCm`; la esquina/eje opuesto queda fijo.
 * - Mínimo 10 cm en los ejes que se mueven (el opuesto no se toca).
 * - `deltaCm` se redondea a cm entero; si se pasa `gridCm`, el borde se snapea a grilla
 *   (útil al soltar; durante el arrastre se omite para que no salte).
 * - Las dimensiones locales se re-derivan del AABB: en 90/270 el ancho efectivo es `alto_cm`.
 */
export function resize(
  fixture: Fixture,
  handle: Handle,
  deltaCm: number,
  gridCm?: number,
): Fixture {
  if (!HANDLES.includes(handle)) {
    throw new RangeError(`resize: handle inválido "${String(handle)}"`)
  }
  if (!Number.isFinite(deltaCm)) throw new RangeError('resize: deltaCm debe ser finito')

  const box = aabb(fixture)
  const delta = roundCm(deltaCm)

  const movesWest = handle === 'w' || handle === 'nw' || handle === 'sw'
  const movesEast = handle === 'e' || handle === 'ne' || handle === 'se'
  const movesNorth = handle === 'n' || handle === 'ne' || handle === 'nw'
  const movesSouth = handle === 's' || handle === 'se' || handle === 'sw'

  const edge = (value: number) => (gridCm === undefined ? value : snapToGrid(value, gridCm))

  let left = box.x
  let right = box.x + box.w
  let top = box.y
  let bottom = box.y + box.h

  if (movesWest) left = edge(left + delta)
  if (movesEast) right = edge(right + delta)
  if (movesNorth) top = edge(top + delta)
  if (movesSouth) bottom = edge(bottom + delta)

  // El mínimo se aplica empujando el borde móvil, nunca la esquina fija.
  const minWidth = MIN_FIXTURE_CM
  const minHeight = MIN_FIXTURE_CM
  if (movesWest && right - left < minWidth) left = right - minWidth
  if (movesEast && right - left < minWidth) right = left + minWidth
  if (movesNorth && bottom - top < minHeight) top = bottom - minHeight
  if (movesSouth && bottom - top < minHeight) bottom = top + minHeight

  const w = right - left
  const h = bottom - top
  const swap = fixture.rotacion_deg === 90 || fixture.rotacion_deg === 270

  return {
    ...fixture,
    x_cm: roundCm(left),
    y_cm: roundCm(top),
    ancho_cm: swap ? h : w,
    alto_cm: swap ? w : h,
  }
}

/**
 * Solape de dos rectángulos AABB.
 *
 * Tolerancia de 1 cm: tocarse borde con borde (solape 0) **no** es colisión y un solape
 * menor a 1 cm también se considera contacto; 1 cm o más sí colisiona (§2.5, §6.9).
 */
export function overlaps(a: Rect, b: Rect, toleranceCm: number = COLLISION_TOLERANCE_CM): boolean {
  const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return overlapX > 0 && overlapY > 0 && overlapX >= toleranceCm && overlapY >= toleranceCm
}

/** Colisión entre fixtures usando el AABB rotado (nunca `ancho_cm`/`alto_cm` crudos). */
export function collides(a: Fixture, b: Fixture, toleranceCm: number = COLLISION_TOLERANCE_CM): boolean {
  return overlaps(aabb(a), aabb(b), toleranceCm)
}

/**
 * Última barrera geométrica: mete el AABB en `[0, room]` sin cambiar dimensiones ni rotación.
 * Si el fixture es más grande que el local, se ancla en 0 y `checkGeometry` reporta el exceso.
 */
export function clampToRoom(fixture: Fixture, room: Room): Fixture {
  const { w, h } = effectiveSize(fixture)
  const maxX = Math.max(0, room.ancho_cm - w)
  const maxY = Math.max(0, room.alto_cm - h)

  return {
    ...fixture,
    x_cm: Math.min(Math.max(0, roundCm(fixture.x_cm)), maxX),
    y_cm: Math.min(Math.max(0, roundCm(fixture.y_cm)), maxY),
  }
}

/** AABB del fixture dentro del local, sin recortar. */
export function isInsideRoom(fixture: Fixture, room: Room): boolean {
  const { w, h } = effectiveSize(fixture)
  return (
    fixture.x_cm >= 0 &&
    fixture.y_cm >= 0 &&
    fixture.x_cm + w <= room.ancho_cm &&
    fixture.y_cm + h <= room.alto_cm
  )
}

/** Fixtures cuyo AABB se sale del local (422 al guardar, §5.5). */
export function checkGeometry(layout: Pick<Layout, 'room' | 'fixtures'>): GeometryIssue[] {
  const issues: GeometryIssue[] = []
  for (const fixture of layout.fixtures) {
    if (isInsideRoom(fixture, layout.room)) continue
    const { w, h } = effectiveSize(fixture)
    issues.push({
      fixtureId: fixture.id,
      code: 'OUT_OF_ROOM',
      message: `el fixture se sale del local: ocupa (${fixture.x_cm}, ${fixture.y_cm}) ${w}×${h} cm en un local de ${layout.room.ancho_cm}×${layout.room.alto_cm} cm`,
    })
  }
  return issues
}

/** Pares de fixtures que se solapan (solo obligatorio al publicar, §5.5). */
export function findCollisions(layout: Pick<Layout, 'fixtures'>): CollisionPair[] {
  const pairs: CollisionPair[] = []
  const boxes = layout.fixtures.map((fixture) => ({ id: fixture.id, rect: aabb(fixture) }))

  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      if (overlaps(boxes[i].rect, boxes[j].rect)) {
        pairs.push({ a: boxes[i].id, b: boxes[j].id })
      }
    }
  }
  return pairs
}

/** Validación del contrato completo (forma + ids únicos + metadata) con zod. */
export function validateLayout(input: unknown): LayoutValidation {
  const parsed = layoutSchema.safeParse(input)
  if (parsed.success) {
    return { success: true, layout: parsed.data, issues: [] }
  }
  return {
    success: false,
    layout: null,
    issues: parsed.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  }
}
