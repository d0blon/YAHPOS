/**
 * Tests de la geometría del plano: funciones puras, sin konva ni DOM.
 * Casos del contrato §6.9 de `floor-plan-2d-mvp-spec.md`.
 */
import {
  COLLISION_TOLERANCE_CM,
  DEFAULT_ROOM,
  FIXTURE_CATALOG,
} from './index'
import {
  aabb,
  effectiveSize,
  fixtureSchema,
  layoutSchema,
  type Fixture,
  type FixtureType,
  type Layout,
  type Room,
} from './types'
import {
  checkGeometry,
  clampToRoom,
  collides,
  findCollisions,
  isInsideRoom,
  overlaps,
  resize,
  rotate90,
  roundCm,
  snapFixture,
  snapToGrid,
  validateLayout,
  type Handle,
} from './geometry'
import * as api from './index'

const IDS = {
  gondola: '6f1c2a9e-3b7d-4c5a-9e21-8d4f0b6a1c33',
  refrigerador: 'b2e8d4f1-7a3c-4e9b-8c15-2f6a9d0e4b77',
  caja: 'c9a4e6b2-1f8d-4b3a-a7c6-5e0d2b9f8a11',
  extra: '3f7b1c2d-4e5f-4a6b-8c9d-0e1f2a3b4c5d',
} as const

function fx(over: Partial<Fixture> = {}): Fixture {
  return {
    id: IDS.gondola,
    tipo: 'gondola',
    x_cm: 0,
    y_cm: 0,
    ancho_cm: 100,
    alto_cm: 50,
    rotacion_deg: 0,
    z_index: 0,
    metadata: {},
    ...over,
  }
}

const room = (ancho_cm = 1000, alto_cm = 800): Room => ({ ancho_cm, alto_cm })

describe('API pública del barrel', () => {
  it('expone las funciones y tipos que consume el editor', () => {
    expect(typeof api.snapToGrid).toBe('function')
    expect(typeof api.snapFixture).toBe('function')
    expect(typeof api.rotate90).toBe('function')
    expect(typeof api.resize).toBe('function')
    expect(typeof api.collides).toBe('function')
    expect(typeof api.clampToRoom).toBe('function')
    expect(typeof api.validateLayout).toBe('function')
    expect(typeof api.checkGeometry).toBe('function')
    expect(typeof api.findCollisions).toBe('function')
    expect(api.layoutSchema).toBeDefined()
    expect(api.DEFAULT_ROOM).toEqual({ ancho_cm: 1000, alto_cm: 1000 })
  })

  it('el catálogo cubre los 6 tipos con dimensiones válidas', () => {
    const tipos: FixtureType[] = ['gondola', 'refrigerador', 'caja', 'estante', 'isla', 'otro']
    for (const tipo of tipos) {
      const entry = FIXTURE_CATALOG[tipo]
      expect(entry.ancho_cm).toBeGreaterThanOrEqual(10)
      expect(entry.alto_cm).toBeGreaterThanOrEqual(10)
      expect(entry.etiqueta.length).toBeGreaterThan(0)
    }
  })
})

describe('effectiveSize / aabb (swap solo al calcular la huella)', () => {
  it('intercambia ejes solo en 90 y 270', () => {
    const base = { ancho_cm: 100, alto_cm: 180 }
    expect(effectiveSize({ ...base, rotacion_deg: 0 })).toEqual({ w: 100, h: 180 })
    expect(effectiveSize({ ...base, rotacion_deg: 90 })).toEqual({ w: 180, h: 100 })
    expect(effectiveSize({ ...base, rotacion_deg: 180 })).toEqual({ w: 100, h: 180 })
    expect(effectiveSize({ ...base, rotacion_deg: 270 })).toEqual({ w: 180, h: 100 })
  })

  it('el AABB del ejemplo C-01 (rot 90) mide 180×100 en (120,660)', () => {
    const caja = fx({ id: IDS.caja, tipo: 'caja', x_cm: 120, y_cm: 660, ancho_cm: 100, alto_cm: 180, rotacion_deg: 90 })
    expect(aabb(caja)).toEqual({ x: 120, y: 660, w: 180, h: 100 })
  })
})

describe('snapToGrid', () => {
  it('snapea hacia arriba y hacia abajo al más cercano', () => {
    expect(snapToGrid(14)).toBe(10)
    expect(snapToGrid(16)).toBe(20)
    expect(snapToGrid(15)).toBe(20)
    expect(snapToGrid(4)).toBe(0)
    expect(snapToGrid(0)).toBe(0)
    expect(snapToGrid(-14)).toBe(-10)
    expect(snapToGrid(125)).toBe(130)
  })

  it('acepta grillas personalizadas', () => {
    expect(snapToGrid(125, 25)).toBe(125)
    expect(snapToGrid(112, 25)).toBe(100)
    expect(snapToGrid(113, 25)).toBe(125)
  })

  it('rechaza grillas inválidas y valores no finitos', () => {
    expect(() => snapToGrid(10, 0)).toThrow(RangeError)
    expect(() => snapToGrid(10, -5)).toThrow(RangeError)
    expect(() => snapToGrid(Number.NaN)).toThrow(RangeError)
  })

  it('roundCm redondea 0.5 hacia arriba', () => {
    expect(roundCm(10.4)).toBe(10)
    expect(roundCm(10.5)).toBe(11)
    expect(roundCm(-10.5)).toBe(-10)
  })
})

describe('snapFixture', () => {
  it('encaja la posición a la grilla', () => {
    const snapped = snapFixture(fx({ x_cm: 13, y_cm: 27 }))
    expect(snapped.x_cm).toBe(10)
    expect(snapped.y_cm).toBe(30)
  })

  it('no toca las dimensiones locales (pueden no ser múltiplos de 10)', () => {
    const snapped = snapFixture(fx({ x_cm: 13, y_cm: 27, ancho_cm: 97, alto_cm: 44 }))
    expect(snapped.ancho_cm).toBe(97)
    expect(snapped.alto_cm).toBe(44)
  })

  it('no toca rotación, id ni metadata', () => {
    const original = fx({ id: IDS.caja, x_cm: 11, rotacion_deg: 90, metadata: { codigo: 'C-01' } })
    const snapped = snapFixture(original)
    expect(snapped.rotacion_deg).toBe(90)
    expect(snapped.id).toBe(IDS.caja)
    expect(snapped.metadata).toEqual({ codigo: 'C-01' })
  })
})

describe('rotate90', () => {
  const start = fx({ x_cm: 500, y_cm: 300, ancho_cm: 400, alto_cm: 90 })
  const centro = { cx: 700, cy: 345 }

  it('0 → 90 → 180 → 270 → 0 vuelve exactamente al estado inicial', () => {
    const paso1 = rotate90(start, 'cw')
    const paso2 = rotate90(paso1, 'cw')
    const paso3 = rotate90(paso2, 'cw')
    const paso4 = rotate90(paso3, 'cw')

    expect([paso1.rotacion_deg, paso2.rotacion_deg, paso3.rotacion_deg, paso4.rotacion_deg]).toEqual([90, 180, 270, 0])
    expect(paso4).toEqual(start)
    expect(aabb(paso4)).toEqual(aabb(start))
  })

  it('cada paso conserva el centro del AABB (±1 cm por redondeo)', () => {
    let actual = start
    for (let i = 0; i < 4; i += 1) {
      actual = rotate90(actual, 'cw')
      const box = aabb(actual)
      expect(Math.abs(box.x + box.w / 2 - centro.cx)).toBeLessThanOrEqual(1)
      expect(Math.abs(box.y + box.h / 2 - centro.cy)).toBeLessThanOrEqual(1)
    }
  })

  it('no intercambia ancho_cm/alto_cm: solo cambia rotacion_deg y x/y', () => {
    const paso = rotate90(start, 'cw')
    expect(paso.ancho_cm).toBe(400)
    expect(paso.alto_cm).toBe(90)
    expect(paso.rotacion_deg).toBe(90)
    expect({ x: paso.x_cm, y: paso.y_cm }).toEqual({ x: 655, y: 145 })
    expect(aabb(paso)).toEqual({ x: 655, y: 145, w: 90, h: 400 })
  })

  it('ccw deshace cw y 0 → 270 → 180 → 90 → 0 también cierra', () => {
    expect(rotate90(rotate90(start, 'cw'), 'ccw')).toEqual(start)
    let actual = start
    for (let i = 0; i < 4; i += 1) actual = rotate90(actual, 'ccw')
    expect(actual).toEqual(start)
  })

  it('sin dirección explícita rota en sentido horario', () => {
    expect(rotate90(start)).toEqual(rotate90(start, 'cw'))
    expect(rotate90(start).rotacion_deg).toBe(90)
  })

  it('conserva id, tipo, z_index y metadata', () => {
    const original = fx({ id: IDS.caja, tipo: 'caja', z_index: 7, metadata: { codigo: 'C-01' } })
    const rotated = rotate90(original, 'cw')
    expect(rotated.id).toBe(IDS.caja)
    expect(rotated.tipo).toBe('caja')
    expect(rotated.z_index).toBe(7)
    expect(rotated.metadata).toEqual({ codigo: 'C-01' })
  })
})

describe('resize: 8 handles con la esquina opuesta fija', () => {
  const base = fx({ x_cm: 100, y_cm: 100, ancho_cm: 200, alto_cm: 100 })

  const casos: Array<{
    handle: Handle
    delta: number
    esperado: { x_cm: number; y_cm: number; ancho_cm: number; alto_cm: number }
    fijo: string
  }> = [
    { handle: 'e', delta: 50, esperado: { x_cm: 100, y_cm: 100, ancho_cm: 250, alto_cm: 100 }, fijo: 'borde oeste en x=100' },
    { handle: 'w', delta: 50, esperado: { x_cm: 150, y_cm: 100, ancho_cm: 150, alto_cm: 100 }, fijo: 'borde este en x=300' },
    { handle: 's', delta: 30, esperado: { x_cm: 100, y_cm: 100, ancho_cm: 200, alto_cm: 130 }, fijo: 'borde norte en y=100' },
    { handle: 'n', delta: 30, esperado: { x_cm: 100, y_cm: 130, ancho_cm: 200, alto_cm: 70 }, fijo: 'borde sur en y=200' },
    { handle: 'ne', delta: 20, esperado: { x_cm: 100, y_cm: 120, ancho_cm: 220, alto_cm: 80 }, fijo: 'esquina suroeste (100,200)' },
    { handle: 'nw', delta: 20, esperado: { x_cm: 120, y_cm: 120, ancho_cm: 180, alto_cm: 80 }, fijo: 'esquina sureste (300,200)' },
    { handle: 'se', delta: 20, esperado: { x_cm: 100, y_cm: 100, ancho_cm: 220, alto_cm: 120 }, fijo: 'esquina noroeste (100,100)' },
    { handle: 'sw', delta: 20, esperado: { x_cm: 120, y_cm: 100, ancho_cm: 180, alto_cm: 120 }, fijo: 'esquina noreste (300,100)' },
  ]

  it.each(casos)('handle $handle mueve solo su borde ($fijo)', ({ handle, delta, esperado }) => {
    const result = resize(base, handle, delta)
    expect({ x_cm: result.x_cm, y_cm: result.y_cm, ancho_cm: result.ancho_cm, alto_cm: result.alto_cm }).toEqual(esperado)
  })

  it('respeta el mínimo de 10 cm empujando el borde móvil (oeste)', () => {
    const result = resize(base, 'w', 500)
    expect(result.x_cm).toBe(290)
    expect(result.ancho_cm).toBe(10)
  })

  it('respeta el mínimo de 10 cm empujando el borde móvil (este)', () => {
    const result = resize(base, 'e', -500)
    expect(result.x_cm).toBe(100)
    expect(result.ancho_cm).toBe(10)
  })

  it('respeta el mínimo vertical en norte y sur', () => {
    expect(resize(base, 'n', 500).alto_cm).toBe(10)
    expect(resize(base, 'n', 500).y_cm).toBe(190)
    expect(resize(base, 's', -500).alto_cm).toBe(10)
    expect(resize(base, 's', -500).y_cm).toBe(100)
  })

  it('redondea deltaCm a cm entero', () => {
    const result = resize(base, 'e', 10.6)
    expect(result.ancho_cm).toBe(211)
  })

  it('puede snapear el borde móvil a grilla al soltar', () => {
    expect(resize(base, 'e', 14, 10).ancho_cm).toBe(210)
    expect(resize(base, 'e', 6, 10).ancho_cm).toBe(210)
    expect(resize(base, 'e', -14, 10).ancho_cm).toBe(190)
  })

  it('rechaza handles y deltas inválidos', () => {
    expect(() => resize(base, 'x' as Handle, 10)).toThrow(RangeError)
    expect(() => resize(base, 'e', Number.NaN)).toThrow(RangeError)
  })

  it('en 90° re-deriva el par local: el ancho del AABB es alto_cm', () => {
    const rotada = fx({ x_cm: 100, y_cm: 100, ancho_cm: 200, alto_cm: 100, rotacion_deg: 90 })
    expect(aabb(rotada)).toEqual({ x: 100, y: 100, w: 100, h: 200 })

    const este = resize(rotada, 'e', 50)
    expect({ x_cm: este.x_cm, y_cm: este.y_cm, ancho_cm: este.ancho_cm, alto_cm: este.alto_cm }).toEqual({
      x_cm: 100,
      y_cm: 100,
      ancho_cm: 200,
      alto_cm: 150,
    })

    const sur = resize(rotada, 's', 30)
    expect(sur.ancho_cm).toBe(230)
    expect(sur.alto_cm).toBe(100)
    expect(sur.y_cm).toBe(100)

    const norte = resize(rotada, 'n', 40)
    expect(norte.ancho_cm).toBe(160)
    expect(norte.y_cm).toBe(140)
  })
})

describe('collides: AABB rotado, borde con borde no es colisión', () => {
  const base = fx({ x_cm: 0, y_cm: 0, ancho_cm: 100, alto_cm: 100 })
  const otro = (x: number, y: number, ancho = 100, alto = 100) =>
    fx({ id: IDS.refrigerador, x_cm: x, y_cm: y, ancho_cm: ancho, alto_cm: alto })

  it('tocarse borde con borde (4 lados) NO es colisión', () => {
    expect(collides(base, otro(100, 0))).toBe(false)
    expect(collides(base, otro(0, 100))).toBe(false)
    expect(collides(base, otro(-100, 0))).toBe(false)
    expect(collides(base, otro(0, -100))).toBe(false)
    expect(collides(base, otro(100, 100))).toBe(false)
  })

  it('1 cm de solape SÍ es colisión', () => {
    expect(collides(base, otro(99, 0))).toBe(true)
    expect(collides(base, otro(0, 99))).toBe(true)
    expect(collides(base, otro(99, 99))).toBe(true)
  })

  it('menos de 1 cm de solape se considera contacto (tolerancia)', () => {
    expect(collides(base, otro(99.5, 0))).toBe(false)
    expect(collides(base, otro(99.5, 99.5))).toBe(false)
  })

  it('contención total colisiona', () => {
    expect(collides(base, otro(20, 20, 10, 10))).toBe(true)
  })

  it('usa el AABB efectivo cuando el fixture está a 90°', () => {
    const rotada = fx({ x_cm: 0, y_cm: 0, ancho_cm: 40, alto_cm: 200, rotacion_deg: 90 })
    expect(aabb(rotada)).toEqual({ x: 0, y: 0, w: 200, h: 40 })

    // Sin aplicar el swap, el fixture de 40 cm de ancho no llegaría a x=150.
    expect(collides(rotada, otro(150, 10, 20, 20))).toBe(true)
    expect(collides(fx({ x_cm: 0, y_cm: 0, ancho_cm: 40, alto_cm: 200 }), otro(150, 10, 20, 20))).toBe(false)

    // Fuera del AABB rotado por 10 cm.
    expect(collides(rotada, otro(210, 10, 20, 20))).toBe(false)
  })

  it('overlaps acepta rectángulos sueltos y tolerancia explícita', () => {
    const a = { x: 0, y: 0, w: 10, h: 10 }
    expect(overlaps(a, { x: 10, y: 0, w: 10, h: 10 })).toBe(false)
    expect(overlaps(a, { x: 9, y: 0, w: 10, h: 10 })).toBe(true)
    expect(overlaps(a, { x: 9, y: 0, w: 10, h: 10 }, 0.5)).toBe(true)
    expect(COLLISION_TOLERANCE_CM).toBe(1)
  })
})

describe('clampToRoom', () => {
  const local = room(1000, 800)

  it('ancla en 0 cuando el fixture se sale por arriba/izquierda', () => {
    const result = clampToRoom(fx({ x_cm: -50, y_cm: -20 }), local)
    expect({ x: result.x_cm, y: result.y_cm }).toEqual({ x: 0, y: 0 })
  })

  it('ancla contra la pared derecha e inferior', () => {
    const result = clampToRoom(fx({ x_cm: 900, y_cm: 750, ancho_cm: 200, alto_cm: 100 }), local)
    expect({ x: result.x_cm, y: result.y_cm }).toEqual({ x: 800, y: 700 })
  })

  it('usa el AABB rotado: 90° deja 100×200 cm de huella', () => {
    const rotada = fx({ x_cm: 950, y_cm: 650, ancho_cm: 200, alto_cm: 100, rotacion_deg: 90 })
    const result = clampToRoom(rotada, local)
    expect({ x: result.x_cm, y: result.y_cm }).toEqual({ x: 900, y: 600 })
  })

  it('no mueve dimensiones ni rotación', () => {
    const original = fx({ x_cm: 5000, ancho_cm: 200, alto_cm: 100, rotacion_deg: 90 })
    const result = clampToRoom(original, local)
    expect(result.ancho_cm).toBe(200)
    expect(result.alto_cm).toBe(100)
    expect(result.rotacion_deg).toBe(90)
  })

  it('si el fixture es más grande que el local, ancla en 0 (checkGeometry lo reporta)', () => {
    const gigante = fx({ x_cm: 300, y_cm: 10, ancho_cm: 1200, alto_cm: 100 })
    const result = clampToRoom(gigante, room(1000, 800))
    expect(result.x_cm).toBe(0)
    expect(isInsideRoom(result, room(1000, 800))).toBe(false)
  })

  it('redondea posiciones fraccionarias', () => {
    const result = clampToRoom(fx({ x_cm: 100.6, y_cm: 200.4 }), local)
    expect({ x: result.x_cm, y: result.y_cm }).toEqual({ x: 101, y: 200 })
  })
})

describe('checkGeometry / findCollisions', () => {
  it('acepta un layout dentro del local', () => {
    const layout = {
      room: room(1200, 800),
      fixtures: [fx({ x_cm: 120, y_cm: 140, ancho_cm: 400, alto_cm: 90 })],
    }
    expect(checkGeometry(layout)).toEqual([])
  })

  it('reporta el fixture que se sale por la derecha usando el AABB rotado', () => {
    const layout = {
      room: room(500, 500),
      fixtures: [fx({ x_cm: 400, y_cm: 0, ancho_cm: 40, alto_cm: 200, rotacion_deg: 90 })],
    }
    const issues = checkGeometry(layout)
    expect(issues).toHaveLength(1)
    expect(issues[0].fixtureId).toBe(IDS.gondola)
    expect(issues[0].code).toBe('OUT_OF_ROOM')
  })

  it('encuentra el par que se solapa y no reporta el que está lejos', () => {
    const layout = {
      fixtures: [
        fx({ x_cm: 0, y_cm: 0, ancho_cm: 100, alto_cm: 100 }),
        fx({ id: IDS.refrigerador, x_cm: 99, y_cm: 0, ancho_cm: 100, alto_cm: 100 }),
        fx({ id: IDS.caja, x_cm: 400, y_cm: 400, ancho_cm: 100, alto_cm: 100 }),
      ],
    }
    expect(findCollisions(layout)).toEqual([{ a: IDS.gondola, b: IDS.refrigerador }])
  })

  it('borde con borde no genera par de colisión', () => {
    const layout = {
      fixtures: [
        fx({ x_cm: 0, y_cm: 0, ancho_cm: 100, alto_cm: 100 }),
        fx({ id: IDS.refrigerador, x_cm: 100, y_cm: 0, ancho_cm: 100, alto_cm: 100 }),
      ],
    }
    expect(findCollisions(layout)).toEqual([])
  })
})

describe('validateLayout (zod)', () => {
  const layoutEjemplo = {
    version: 1,
    room: { ancho_cm: 1200, alto_cm: 800 },
    fixtures: [
      {
        id: IDS.gondola,
        tipo: 'gondola',
        x_cm: 120,
        y_cm: 140,
        ancho_cm: 400,
        alto_cm: 90,
        rotacion_deg: 0,
        z_index: 0,
        metadata: { codigo: 'G-01', etiqueta: 'Góndola central 1' },
      },
      {
        id: IDS.refrigerador,
        tipo: 'refrigerador',
        x_cm: 980,
        y_cm: 120,
        ancho_cm: 90,
        alto_cm: 220,
        rotacion_deg: 0,
        z_index: 1,
        metadata: { codigo: 'R-01' },
      },
      {
        id: IDS.caja,
        tipo: 'caja',
        x_cm: 120,
        y_cm: 660,
        ancho_cm: 100,
        alto_cm: 180,
        rotacion_deg: 90,
        z_index: 2,
        metadata: { codigo: 'C-01' },
      },
    ],
  } satisfies Layout

  it('acepta el layout de ejemplo de 3 fixtures', () => {
    const result = validateLayout(layoutEjemplo)
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.layout.fixtures).toHaveLength(3)
      expect(result.layout.fixtures[2].rotacion_deg).toBe(90)
      expect(result.issues).toEqual([])
    }
  })

  it('acepta el plano vacío canónico', () => {
    const result = validateLayout({ version: 1, room: { ancho_cm: 1000, alto_cm: 1000 }, fixtures: [] })
    expect(result.success).toBe(true)
  })

  it('aplica default {} cuando falta metadata', () => {
    const sinMetadata = {
      ...layoutEjemplo,
      fixtures: [{ ...layoutEjemplo.fixtures[0], metadata: undefined }],
    }
    const result = validateLayout(sinMetadata)
    expect(result.success).toBe(true)
    if (result.success) expect(result.layout.fixtures[0].metadata).toEqual({})
  })

  it('rechaza version distinta de 1', () => {
    const result = validateLayout({ ...layoutEjemplo, version: 2 })
    expect(result.success).toBe(false)
    if (!result.success) expect(result.issues.some((i) => i.path === 'version')).toBe(true)
  })

  it('rechaza tipo fuera del catálogo', () => {
    const result = validateLayout({
      ...layoutEjemplo,
      fixtures: [{ ...layoutEjemplo.fixtures[0], tipo: 'muro' }],
    })
    expect(result.success).toBe(false)
  })

  it('rechaza rotación fuera de {0,90,180,270}', () => {
    const result = validateLayout({
      ...layoutEjemplo,
      fixtures: [{ ...layoutEjemplo.fixtures[0], rotacion_deg: 45 }],
    })
    expect(result.success).toBe(false)
  })

  it('rechaza id duplicado', () => {
    const result = validateLayout({
      ...layoutEjemplo,
      fixtures: [layoutEjemplo.fixtures[0], { ...layoutEjemplo.fixtures[1], id: IDS.gondola }],
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.issues.map((i) => i.message)).toContain('id duplicado en el layout')
    }
  })

  it('rechaza id que no es UUID', () => {
    const result = validateLayout({
      ...layoutEjemplo,
      fixtures: [{ ...layoutEjemplo.fixtures[0], id: 'no-es-uuid' }],
    })
    expect(result.success).toBe(false)
  })

  it('rechaza dimensión menor a 10 cm', () => {
    const result = validateLayout({
      ...layoutEjemplo,
      fixtures: [{ ...layoutEjemplo.fixtures[0], ancho_cm: 9 }],
    })
    expect(result.success).toBe(false)
  })

  it('rechaza coordenadas negativas', () => {
    const result = validateLayout({
      ...layoutEjemplo,
      fixtures: [{ ...layoutEjemplo.fixtures[0], x_cm: -1 }],
    })
    expect(result.success).toBe(false)
  })

  it('rechaza metadata de más de 2048 caracteres', () => {
    const result = validateLayout({
      ...layoutEjemplo,
      fixtures: [{ ...layoutEjemplo.fixtures[0], metadata: { nota: 'x'.repeat(2049) } }],
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.issues.some((i) => i.path.includes('metadata'))).toBe(true)
    }
  })

  it('rechaza claves extra en el root y en room (objetos cerrados)', () => {
    expect(validateLayout({ ...layoutEjemplo, extra: true }).success).toBe(false)
    expect(
      validateLayout({ ...layoutEjemplo, room: { ancho_cm: 1200, alto_cm: 800, width_cm: 1200 } }).success,
    ).toBe(false)
  })

  it('rechaza room ausente y fixture sin dimensiones', () => {
    expect(validateLayout({ version: 1, fixtures: [] }).success).toBe(false)
    const sinAncho = {
      ...layoutEjemplo,
      fixtures: [{ ...layoutEjemplo.fixtures[0], ancho_cm: undefined }],
    }
    expect(validateLayout(sinAncho).success).toBe(false)
  })

  it('rechaza más de 300 fixtures', () => {
    const fixtures = Array.from({ length: 301 }, (_, i) => ({
      ...layoutEjemplo.fixtures[0],
      id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    }))
    expect(validateLayout({ ...layoutEjemplo, fixtures }).success).toBe(false)
  })

  it('el esquema no valida geometría: eso lo hace checkGeometry', () => {
    const fuera = {
      ...layoutEjemplo,
      fixtures: [{ ...layoutEjemplo.fixtures[0], x_cm: 1100 }],
    }
    expect(layoutSchema.safeParse(fuera).success).toBe(true)
    expect(checkGeometry(fuera)).toHaveLength(1)
  })

  it('fixtureSchema exige los campos obligatorios', () => {
    expect(fixtureSchema.safeParse({ tipo: 'otro' }).success).toBe(false)
    expect(fixtureSchema.safeParse(fx()).success).toBe(true)
    expect(DEFAULT_ROOM.ancho_cm).toBeGreaterThanOrEqual(100)
  })
})
