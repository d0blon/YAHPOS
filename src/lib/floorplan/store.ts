'use client'

/**
 * Estado del editor de planos 2D (zustand).
 *
 * Regla dura del contrato (§6.4): **la geometría vive solo en centímetros enteros**.
 * `zoom` (px/cm) y `pan` (px de viewport) son estado de cámara: existen para pintar y para
 * convertir eventos, nunca se mezclan con `x_cm`/`y_cm`/`ancho_cm`/`alto_cm`.
 *
 * Todas las mutaciones geométricas pasan por el módulo puro `geometry.ts`
 * (`snapToGrid`, `rotate90`, `resize`, `collides`, `clampToRoom`) y son **rechazadas**
 * si dejan el plano en un estado inválido (solape o fuera del local): el editor nunca
 * persiste una edición inválida, aunque el borrador pueda tener solapes históricos.
 */
import { create } from 'zustand'

import { DEFAULT_ROOM, FIXTURE_CATALOG } from './constants'
import {
  clampToRoom,
  collides,
  isInsideRoom,
  resize,
  rotate90,
  roundCm,
  snapToGrid,
  type Handle,
  type RotateDirection,
} from './geometry'
import {
  GRID_CM,
  MAX_FIXTURES,
  MAX_Z_INDEX,
  type Fixture,
  type FixtureType,
  type Layout,
  type Room,
} from './types'
import type { PlanStatus } from './persistence'

/** Límites de cámara en px/cm (solo render). */
export const MIN_ZOOM = 0.05
export const MAX_ZOOM = 5

export type SavingState = 'idle' | 'saving' | 'saved' | 'error'

export interface PanOffset {
  x: number
  y: number
}

export interface DocumentMeta {
  planId: string
  planName: string
  branchName: string
  planVersion: number
  /** `draft` hasta que la API confirma la publicación (RPC 057). */
  planStatus: PlanStatus
}

export interface EditorState extends DocumentMeta {
  room: Room
  fixtures: Fixture[]
  selectedId: string | null
  /** px por cm. Solo render. */
  zoom: number
  /** Desplazamiento del viewport en px de pantalla. Solo render. */
  pan: PanOffset
  dirty: boolean
  saving: SavingState
  canEdit: boolean
  /** Último rechazo de edición, para la barra de estado. */
  message: string | null
  initialized: boolean

  loadLayout: (layout: Layout, meta?: Partial<DocumentMeta> & { canEdit?: boolean }) => void
  reset: (meta?: Partial<DocumentMeta>) => void
  setRoom: (room: Room) => void
  addFixture: (tipo: FixtureType, atCm: { x: number; y: number }) => string | null
  /** Única puerta de entrada para una edición ya calculada (mover/rotar/redimensionar). */
  applyFixture: (next: Fixture) => boolean
  moveFixture: (id: string, xCm: number, yCm: number) => boolean
  rotate: (id: string, dir?: RotateDirection) => boolean
  resize: (id: string, handle: Handle, deltaCm: number, gridCm?: number) => boolean
  remove: (id: string) => void
  select: (id: string | null) => void
  setZoom: (zoom: number) => void
  setPan: (pan: PanOffset) => void
  setSaving: (saving: SavingState) => void
  setCanEdit: (canEdit: boolean) => void
  markSaved: (version?: number) => void
  /** Consagra la publicación (draft → published) sin recargar el plano. */
  markPublished: (version?: number) => void
  setMessage: (message: string | null) => void
  toLayout: () => Layout
}

/** UUID v4; `crypto.randomUUID` no existe en todos los entornos de test. */
export function newFixtureId(): string {
  const cryptoObj = globalThis.crypto
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID()
  }
  let out = ''
  for (let i = 0; i < 36; i += 1) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      out += '-'
    } else if (i === 14) {
      out += '4'
    } else if (i === 19) {
      out += '89ab'[Math.floor(Math.random() * 4)]
    } else {
      out += '0123456789abcdef'[Math.floor(Math.random() * 16)]
    }
  }
  return out
}

/**
 * Un fixture es colocable si su AABB entra en el local y no solapa a otro.
 * Se usa tanto al crear como al mover/rotar/redimensionar (rechazo, no corrección).
 */
export function isPlacementValid(fixture: Fixture, fixtures: Fixture[], room: Room): boolean {
  if (!isInsideRoom(fixture, room)) return false
  return !fixtures.some((other) => other.id !== fixture.id && collides(other, fixture))
}

const DEFAULTS: DocumentMeta = {
  planId: 'demo',
  planName: 'Plano sin título',
  branchName: 'Sucursal',
  planVersion: 0,
  planStatus: 'draft',
}

/**
 * Serializa un fixture en el orden de claves del contrato (§2.2).
 *
 * `JSON.stringify` depende del orden de inserción: sin esto un fixture creado en el
 * editor viaja con `ancho_cm`/`alto_cm` antes que `x_cm`/`y_cm` y el round-trip
 * guardar→recargar no devuelve el mismo JSON byte a byte (§13). El orden de acá
 * tiene que coincidir con el de `fixtureSchema` en `types.ts`.
 */
export function toLayoutFixture(fixture: Fixture): Fixture {
  return {
    id: fixture.id,
    tipo: fixture.tipo,
    x_cm: roundCm(fixture.x_cm),
    y_cm: roundCm(fixture.y_cm),
    ancho_cm: roundCm(fixture.ancho_cm),
    alto_cm: roundCm(fixture.alto_cm),
    rotacion_deg: fixture.rotacion_deg,
    z_index: fixture.z_index,
    metadata: { ...fixture.metadata },
  }
}

/**
 * Primer hueco libre de la grilla, en orden de filas desde el origen.
 * Evita que soltar un fixture encima de otro lo deje "pegado" en un estado imposible.
 */
function findFreeSpot(
  base: Omit<Fixture, 'x_cm' | 'y_cm'>,
  fixtures: Fixture[],
  room: Room,
): Fixture | null {
  const { w, h } = { w: base.ancho_cm, h: base.alto_cm }
  const maxX = room.ancho_cm - w
  const maxY = room.alto_cm - h
  for (let y = 0; y <= maxY; y += GRID_CM) {
    for (let x = 0; x <= maxX; x += GRID_CM) {
      const candidate: Fixture = { ...base, x_cm: x, y_cm: y }
      if (isPlacementValid(candidate, fixtures, room)) return candidate
    }
  }
  return null
}

export const useFloorPlanStore = create<EditorState>((set, get) => ({
  ...DEFAULTS,
  room: { ...DEFAULT_ROOM },
  fixtures: [],
  selectedId: null,
  zoom: 0.5,
  pan: { x: 0, y: 0 },
  dirty: false,
  saving: 'idle',
  canEdit: true,
  message: null,
  initialized: false,

  loadLayout: (layout, meta) =>
    set({
      ...DEFAULTS,
      ...meta,
      room: { ...layout.room },
      fixtures: layout.fixtures.map((fixture) => ({ ...fixture })),
      selectedId: null,
      dirty: false,
      saving: 'idle',
      message: null,
      initialized: true,
    }),

  reset: (meta) =>
    set({
      ...DEFAULTS,
      ...meta,
      room: { ...DEFAULT_ROOM },
      fixtures: [],
      selectedId: null,
      dirty: false,
      saving: 'idle',
      message: null,
      initialized: true,
    }),

  setRoom: (room) => {
    if (!get().canEdit) return
    set({ room: { ...room }, dirty: true })
  },

  addFixture: (tipo, atCm) => {
    const state = get()
    if (!state.canEdit) return null
    if (state.fixtures.length >= MAX_FIXTURES) {
      set({ message: `Máximo ${MAX_FIXTURES} fixtures por plano` })
      return null
    }

    const catalogEntry = FIXTURE_CATALOG[tipo]
    if (!catalogEntry) return null

    const nextZ = Math.min(
      MAX_Z_INDEX,
      state.fixtures.reduce((max, fixture) => Math.max(max, fixture.z_index), -1) + 1,
    )

    const base: Omit<Fixture, 'x_cm' | 'y_cm'> = {
      id: newFixtureId(),
      tipo,
      ancho_cm: catalogEntry.ancho_cm,
      alto_cm: catalogEntry.alto_cm,
      rotacion_deg: 0,
      z_index: nextZ,
      metadata: {},
    }

    const wanted = clampToRoom(
      {
        ...base,
        x_cm: snapToGrid(roundCm(atCm.x - catalogEntry.ancho_cm / 2), GRID_CM),
        y_cm: snapToGrid(roundCm(atCm.y - catalogEntry.alto_cm / 2), GRID_CM),
      },
      state.room,
    )

    const placed = isPlacementValid(wanted, state.fixtures, state.room)
      ? wanted
      : findFreeSpot(base, state.fixtures, state.room)

    if (!placed) {
      set({ message: 'No hay espacio libre para ese fixture en el local' })
      return null
    }

    set((current) => ({
      fixtures: [...current.fixtures, placed],
      selectedId: placed.id,
      dirty: true,
      message:
        placed.x_cm === wanted.x_cm && placed.y_cm === wanted.y_cm
          ? null
          : 'Sin espacio en el punto de soltado: se ubicó en el primer hueco libre',
    }))
    return placed.id
  },

  applyFixture: (next) => {
    const state = get()
    if (!state.canEdit) return false
    if (!state.fixtures.some((item) => item.id === next.id)) return false

    const candidate: Fixture = {
      ...next,
      x_cm: roundCm(next.x_cm),
      y_cm: roundCm(next.y_cm),
      ancho_cm: roundCm(next.ancho_cm),
      alto_cm: roundCm(next.alto_cm),
    }

    if (!isPlacementValid(candidate, state.fixtures, state.room)) {
      set({ message: 'Edición rechazada: el fixture se solapa o no entra en el local' })
      return false
    }

    set((current) => ({
      fixtures: current.fixtures.map((item) => (item.id === candidate.id ? candidate : item)),
      dirty: true,
      message: null,
    }))
    return true
  },

  moveFixture: (id, xCm, yCm) => {
    const state = get()
    if (!state.canEdit) return false
    const fixture = state.fixtures.find((item) => item.id === id)
    if (!fixture) return false

    const candidate = clampToRoom({ ...fixture, x_cm: roundCm(xCm), y_cm: roundCm(yCm) }, state.room)
    if (!isPlacementValid(candidate, state.fixtures, state.room)) {
      set({ message: 'Movimiento rechazado: el fixture se solapa o no entra en el local' })
      return false
    }

    set((current) => ({
      fixtures: current.fixtures.map((item) => (item.id === id ? candidate : item)),
      dirty: true,
      message: null,
    }))
    return true
  },

  rotate: (id, dir = 'cw') => {
    const state = get()
    if (!state.canEdit) return false
    const fixture = state.fixtures.find((item) => item.id === id)
    if (!fixture) return false

    const candidate = clampToRoom(rotate90(fixture, dir), state.room)
    if (!isPlacementValid(candidate, state.fixtures, state.room)) {
      set({ message: 'Rotación rechazada: el fixture se solapa al girar' })
      return false
    }

    set((current) => ({
      fixtures: current.fixtures.map((item) => (item.id === id ? candidate : item)),
      dirty: true,
      message: null,
    }))
    return true
  },

  resize: (id, handle, deltaCm, gridCm = GRID_CM) => {
    const state = get()
    if (!state.canEdit) return false
    const fixture = state.fixtures.find((item) => item.id === id)
    if (!fixture) return false

    const candidate = clampToRoom(resize(fixture, handle, deltaCm, gridCm), state.room)
    if (!isPlacementValid(candidate, state.fixtures, state.room)) {
      set({ message: 'Redimensión rechazada: el fixture se solapa o no entra en el local' })
      return false
    }

    set((current) => ({
      fixtures: current.fixtures.map((item) => (item.id === id ? candidate : item)),
      dirty: true,
      message: null,
    }))
    return true
  },

  remove: (id) => {
    if (!get().canEdit) return
    set((state) => ({
      fixtures: state.fixtures.filter((fixture) => fixture.id !== id),
      selectedId: state.selectedId === id ? null : state.selectedId,
      dirty: true,
      message: null,
    }))
  },

  select: (id) => set({ selectedId: id }),

  setZoom: (zoom) =>
    set({ zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number.isFinite(zoom) ? zoom : MIN_ZOOM)) }),

  setPan: (pan) => set({ pan: { x: pan.x, y: pan.y } }),

  setSaving: (saving) => set({ saving }),

  setCanEdit: (canEdit) => set({ canEdit }),

  markSaved: (version) =>
    set((state) => ({
      dirty: false,
      saving: 'saved',
      planVersion: version ?? state.planVersion,
    })),

  markPublished: (version) =>
    set((state) => ({
      planStatus: 'published',
      saving: 'saved',
      planVersion: version ?? state.planVersion,
    })),

  setMessage: (message) => set({ message }),

  toLayout: () => {
    const { room, fixtures } = get()
    return {
      version: 1,
      room: { ancho_cm: room.ancho_cm, alto_cm: room.alto_cm },
      fixtures: fixtures.map(toLayoutFixture),
    }
  },
}))

/** Snapshot sin cámara: lo único que se puede guardar o validar contra el contrato. */
export function selectLayout(state: EditorState): Layout {
  return {
    version: 1,
    room: { ancho_cm: state.room.ancho_cm, alto_cm: state.room.alto_cm },
    fixtures: state.fixtures.map(toLayoutFixture),
  }
}
