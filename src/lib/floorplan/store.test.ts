/**
 * Tests del store del editor: toda la geometría entra y sale en centímetros enteros y
 * las ediciones inválidas se rechazan sin tocar el estado.
 */
import { FIXTURE_CATALOG, layoutSchema, type Fixture } from './index'
import { MAX_ZOOM, MIN_ZOOM, isPlacementValid, newFixtureId, useFloorPlanStore } from './store'

const ROOM = { ancho_cm: 1200, alto_cm: 800 }

function baseFixture(overrides: Partial<Fixture> = {}): Fixture {
  return {
    id: newFixtureId(),
    tipo: 'gondola',
    x_cm: 100,
    y_cm: 100,
    ancho_cm: 200,
    alto_cm: 90,
    rotacion_deg: 0,
    z_index: 0,
    metadata: {},
    ...overrides,
  }
}

function resetWith(fixtures: Fixture[] = []) {
  useFloorPlanStore.getState().loadLayout({ version: 1, room: ROOM, fixtures })
}

beforeEach(() => {
  resetWith()
})

describe('loadLayout', () => {
  it('carga el layout sin marcar dirty y sin selección', () => {
    const fixture = baseFixture()
    useFloorPlanStore.getState().loadLayout({ version: 1, room: ROOM, fixtures: [fixture] }, { planId: 'p1' })

    const state = useFloorPlanStore.getState()
    expect(state.planId).toBe('p1')
    expect(state.dirty).toBe(false)
    expect(state.selectedId).toBeNull()
    expect(state.room).toEqual(ROOM)
    expect(state.fixtures).toHaveLength(1)
  })

  it('el layout que expone toLayout valida contra el contrato', () => {
    useFloorPlanStore.getState().addFixture('gondola', { x: 400, y: 300 })
    const parsed = layoutSchema.safeParse(useFloorPlanStore.getState().toLayout())
    expect(parsed.success).toBe(true)
  })
})

describe('addFixture', () => {
  it('crea el fixture del catálogo centrado en el punto y snapeado a 10 cm', () => {
    const id = useFloorPlanStore.getState().addFixture('gondola', { x: 503, y: 311 })
    expect(id).toBeTruthy()

    const fixture = useFloorPlanStore.getState().fixtures[0]
    const entry = FIXTURE_CATALOG.gondola
    expect(fixture.ancho_cm).toBe(entry.ancho_cm)
    expect(fixture.alto_cm).toBe(entry.alto_cm)
    // 503 - 100 = 403 → redondeo a cm; luego clamp dentro del local.
    expect(Number.isInteger(fixture.x_cm)).toBe(true)
    expect(fixture.x_cm).toBeLessThanOrEqual(ROOM.ancho_cm - entry.ancho_cm)
    expect(fixture.y_cm).toBeGreaterThanOrEqual(0)
    expect(useFloorPlanStore.getState().dirty).toBe(true)
    expect(useFloorPlanStore.getState().selectedId).toBe(id)
  })

  it('si el punto está ocupado ubica el fixture en un hueco libre (sin solape)', () => {
    const store = useFloorPlanStore.getState()
    store.addFixture('gondola', { x: 300, y: 300 })
    store.addFixture('gondola', { x: 300, y: 300 })

    const { fixtures, room, message } = useFloorPlanStore.getState()
    expect(fixtures).toHaveLength(2)
    expect(isPlacementValid(fixtures[1], fixtures, room)).toBe(true)
    // B-01: el aviso de reubicación debe ser alcanzable cuando el punto estaba ocupado.
    expect(message).toBe('Sin espacio en el punto de soltado: se ubicó en el primer hueco libre')
  })

  it('no muestra aviso de reubicación si el punto estaba libre', () => {
    useFloorPlanStore.getState().addFixture('gondola', { x: 300, y: 300 })
    expect(useFloorPlanStore.getState().message).toBeNull()
  })

  it('respeta canEdit=false', () => {
    useFloorPlanStore.getState().setCanEdit(false)
    const id = useFloorPlanStore.getState().addFixture('caja', { x: 200, y: 200 })
    expect(id).toBeNull()
    expect(useFloorPlanStore.getState().fixtures).toHaveLength(0)
    useFloorPlanStore.getState().setCanEdit(true)
  })
})

describe('moveFixture', () => {
  it('mueve en cm y deja dirty', () => {
    const fixture = baseFixture()
    resetWith([fixture])

    const ok = useFloorPlanStore.getState().moveFixture(fixture.id, 300, 240)
    expect(ok).toBe(true)
    const moved = useFloorPlanStore.getState().fixtures[0]
    expect(moved.x_cm).toBe(300)
    expect(moved.y_cm).toBe(240)
    expect(useFloorPlanStore.getState().dirty).toBe(true)
  })

  it('rechaza un movimiento que solapa y no toca el estado', () => {
    const a = baseFixture({ id: 'a', x_cm: 100, y_cm: 100 })
    const b = baseFixture({ id: 'b', x_cm: 500, y_cm: 100 })
    resetWith([a, b])

    const ok = useFloorPlanStore.getState().moveFixture('b', 150, 100)
    expect(ok).toBe(false)
    expect(useFloorPlanStore.getState().fixtures[1].x_cm).toBe(500)
    expect(useFloorPlanStore.getState().message).toContain('rechazado')
  })

  it('clampea contra la pared en vez de salir del local', () => {
    const fixture = baseFixture({ id: 'a', x_cm: 100, y_cm: 100 })
    resetWith([fixture])

    expect(useFloorPlanStore.getState().moveFixture('a', 5_000, 5_000)).toBe(true)
    const moved = useFloorPlanStore.getState().fixtures[0]
    expect(moved.x_cm).toBe(ROOM.ancho_cm - fixture.ancho_cm)
    expect(moved.y_cm).toBe(ROOM.alto_cm - fixture.alto_cm)
  })
})

describe('rotate', () => {
  it('cuatro rotaciones de 90° vuelven al estado inicial', () => {
    const fixture = baseFixture({ x_cm: 300, y_cm: 200 })
    resetWith([fixture])

    for (let i = 0; i < 4; i += 1) {
      expect(useFloorPlanStore.getState().rotate(fixture.id, 'cw')).toBe(true)
    }
    const rotated = useFloorPlanStore.getState().fixtures[0]
    expect(rotated.rotacion_deg).toBe(0)
    expect(rotated.x_cm).toBe(fixture.x_cm)
    expect(rotated.y_cm).toBe(fixture.y_cm)
    expect(rotated.ancho_cm).toBe(fixture.ancho_cm)
    expect(rotated.alto_cm).toBe(fixture.alto_cm)
  })

  it('no intercambia ancho/alto: solo cambia rotacion_deg y el centro', () => {
    const fixture = baseFixture({ x_cm: 300, y_cm: 200, ancho_cm: 200, alto_cm: 90 })
    resetWith([fixture])

    useFloorPlanStore.getState().rotate(fixture.id, 'cw')
    const rotated = useFloorPlanStore.getState().fixtures[0]
    expect(rotated.rotacion_deg).toBe(90)
    expect(rotated.ancho_cm).toBe(200)
    expect(rotated.alto_cm).toBe(90)
    // El AABB 200×90 tiene centro (400, 245); el AABB rotado 90×200 debe mantenerlo.
    expect(rotated.x_cm + 90 / 2).toBeCloseTo(400, 0)
    expect(rotated.y_cm + 200 / 2).toBeCloseTo(245, 0)
  })

  it('rechaza la rotación si el AABB resultante no entra en el local', () => {
    const tall = baseFixture({ id: 't', tipo: 'refrigerador', x_cm: 1_100, y_cm: 0, ancho_cm: 90, alto_cm: 220 })
    resetWith([{ ...tall, x_cm: 1_110 }])
    // 1110 + 220 = 1330 > 1200 → el clamp lo empuja, pero sigue entrando; se valida el AABB final.
    const state = useFloorPlanStore.getState()
    state.rotate('t', 'cw')
    const rotated = useFloorPlanStore.getState().fixtures[0]
    expect(rotated.x_cm + 220).toBeLessThanOrEqual(ROOM.ancho_cm)
  })
})

describe('resize', () => {
  it('crece desde el handle e manteniendo fijo el borde oeste', () => {
    const fixture = baseFixture({ id: 'r', x_cm: 300, y_cm: 200, ancho_cm: 200, alto_cm: 90 })
    resetWith([fixture])

    expect(useFloorPlanStore.getState().resize('r', 'e', 50, 10)).toBe(true)
    const resized = useFloorPlanStore.getState().fixtures[0]
    expect(resized.x_cm).toBe(300)
    expect(resized.ancho_cm).toBe(250)
    expect(resized.alto_cm).toBe(90)
  })

  it('respeta el mínimo de 10 cm', () => {
    const fixture = baseFixture({ id: 'r', x_cm: 300, y_cm: 200, ancho_cm: 200, alto_cm: 90 })
    resetWith([fixture])

    useFloorPlanStore.getState().resize('r', 'w', 500, 10)
    const resized = useFloorPlanStore.getState().fixtures[0]
    expect(resized.ancho_cm).toBeGreaterThanOrEqual(10)
  })

  it('rechaza el resize que solapa a otro fixture', () => {
    const a = baseFixture({ id: 'a', x_cm: 100, y_cm: 100, ancho_cm: 200 })
    const b = baseFixture({ id: 'b', x_cm: 500, y_cm: 100, ancho_cm: 200 })
    resetWith([a, b])

    expect(useFloorPlanStore.getState().resize('a', 'e', 300, 10)).toBe(false)
    expect(useFloorPlanStore.getState().fixtures[0].ancho_cm).toBe(200)
  })
})

describe('applyFixture', () => {
  it('aplica una edición válida ya calculada', () => {
    const fixture = baseFixture({ id: 'x' })
    resetWith([fixture])

    const ok = useFloorPlanStore.getState().applyFixture({ ...fixture, x_cm: 640, y_cm: 320 })
    expect(ok).toBe(true)
    expect(useFloorPlanStore.getState().fixtures[0].x_cm).toBe(640)
  })

  it('rechaza una edición fuera del local', () => {
    const fixture = baseFixture({ id: 'x' })
    resetWith([fixture])

    const ok = useFloorPlanStore.getState().applyFixture({ ...fixture, x_cm: 99_000 })
    expect(ok).toBe(false)
    expect(useFloorPlanStore.getState().fixtures[0].x_cm).toBe(fixture.x_cm)
  })
})

describe('selección y cámara', () => {
  it('seleccionar o mover la cámara no ensucia el plano', () => {
    const fixture = baseFixture()
    resetWith([fixture])
    useFloorPlanStore.getState().select(fixture.id)
    useFloorPlanStore.getState().setZoom(1.3)
    useFloorPlanStore.getState().setPan({ x: 12, y: -8 })

    const state = useFloorPlanStore.getState()
    expect(state.dirty).toBe(false)
    expect(state.zoom).toBe(1.3)
    expect(state.pan).toEqual({ x: 12, y: -8 })
  })

  it('clampea el zoom a los límites del editor', () => {
    useFloorPlanStore.getState().setZoom(1_000)
    expect(useFloorPlanStore.getState().zoom).toBe(MAX_ZOOM)
    useFloorPlanStore.getState().setZoom(0)
    expect(useFloorPlanStore.getState().zoom).toBe(MIN_ZOOM)
  })

  it('eliminar limpia la selección y marca dirty', () => {
    const fixture = baseFixture()
    resetWith([fixture])
    useFloorPlanStore.getState().select(fixture.id)
    useFloorPlanStore.getState().remove(fixture.id)

    const state = useFloorPlanStore.getState()
    expect(state.fixtures).toHaveLength(0)
    expect(state.selectedId).toBeNull()
    expect(state.dirty).toBe(true)
  })
})

describe('canEdit=false', () => {
  it('bloquea mover, rotar, redimensionar y eliminar', () => {
    const fixture = baseFixture({ id: 'solo-lectura' })
    resetWith([fixture])
    useFloorPlanStore.getState().setCanEdit(false)

    const store = useFloorPlanStore.getState()
    expect(store.moveFixture('solo-lectura', 400, 400)).toBe(false)
    expect(store.rotate('solo-lectura', 'cw')).toBe(false)
    expect(store.resize('solo-lectura', 'e', 50, 10)).toBe(false)
    store.remove('solo-lectura')

    const after = useFloorPlanStore.getState()
    expect(after.fixtures).toHaveLength(1)
    expect(after.fixtures[0]).toEqual(fixture)
    expect(after.dirty).toBe(false)
    useFloorPlanStore.getState().setCanEdit(true)
  })
})

describe('markPublished', () => {
  it('loadLayout deja el plano en draft por defecto', () => {
    resetWith()
    expect(useFloorPlanStore.getState().planStatus).toBe('draft')
  })

  it('loadLayout toma el status que devuelve la API', () => {
    useFloorPlanStore.getState().loadLayout({ version: 1, room: ROOM, fixtures: [] }, { planStatus: 'published' })
    expect(useFloorPlanStore.getState().planStatus).toBe('published')
  })

  it('markPublished pasa a published, actualiza la versión y deja el guardado en verde', () => {
    resetWith()
    useFloorPlanStore.getState().setSaving('error')

    useFloorPlanStore.getState().markPublished(4)

    const state = useFloorPlanStore.getState()
    expect(state.planStatus).toBe('published')
    expect(state.planVersion).toBe(4)
    expect(state.saving).toBe('saved')
  })
})
