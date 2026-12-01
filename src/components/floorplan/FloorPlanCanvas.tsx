'use client'

/**
 * Stage de Konva con grilla, fixtures y selección.
 *
 * - `zoom` se aplica **solo acá**: cada coordenada del estado (cm) se multiplica por
 *   `zoom` al pintar (`cmToPx`) y se divide al leer un evento (`pxToCm`).
 * - Zoom con wheel centrado en el puntero; pan con botón medio o barra espaciadora.
 * - Arrastrar/mover/redimensionar trabajan sobre un `ghost` en cm y recién se confirman en
 *   `pointerup`, con `snapToGrid` + `clampToRoom` + validación de solape. Si el resultado
 *   es inválido el gesto se descarta y la figura vuelve a su último estado válido.
 */
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref, type RefObject } from 'react'
import type { KonvaEventObject } from 'konva/lib/Node'
import type { Stage as KonvaStage } from 'konva/lib/Stage'
import { Group, Layer, Rect, Stage } from 'react-konva'

import {
  GRID_CM,
  FIXTURE_CATALOG,
  clampToRoom,
  collides,
  isInsideRoom,
  resize,
  roundCm,
  snapFixture,
  type Fixture,
  type FixtureType,
  type Handle,
} from '@/lib/floorplan'

import { FixtureShape } from './FixtureShape'
import { GridLayer, type VisibleWindowCm } from './GridLayer'
import { SelectionFrame } from './SelectionFrame'
import { FIXTURE_DND_MIME, PLAN_COLORS, cmToPx, scaleBarFor } from './planRender'
import { MAX_ZOOM, MIN_ZOOM, useFloorPlanStore, type PanOffset } from '@/lib/floorplan/store'

export interface FloorPlanCanvasRef {
  fitToView: () => void
  zoomBy: (factor: number) => void
}

interface FloorPlanCanvasProps {
  stageRef: Ref<KonvaStage>
  ref?: Ref<FloorPlanCanvasRef>
}

type Session =
  | { kind: 'pan'; screenStart: { x: number; y: number }; panStart: PanOffset }
  | { kind: 'move'; id: string; pointerStartCm: { x: number; y: number }; fixtureStart: Fixture }
  | {
      kind: 'resize'
      id: string
      handle: Handle
      pointerStartCm: { x: number; y: number }
      fixtureStart: Fixture
    }

const FIT_PADDING_PX = 56

function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
  )
}

/** Aplica el delta de un handle respetando ejes independientes (el módulo toma un escalar). */
function resizePreview(snapshot: Fixture, handle: Handle, dx: number, dy: number, gridCm?: number): Fixture {
  let next = snapshot
  const horizontal = handle.includes('e') ? 'e' : handle.includes('w') ? 'w' : null
  const vertical = handle.includes('s') ? 's' : handle.includes('n') ? 'n' : null
  if (horizontal) next = resize(next, horizontal, dx, gridCm)
  if (vertical) next = resize(next, vertical, dy, gridCm)
  return next
}

function invalidCandidate(fixture: Fixture, fixtures: Fixture[], room: { ancho_cm: number; alto_cm: number }): boolean {
  if (!isInsideRoom(fixture, room)) return true
  return fixtures.some((other) => other.id !== fixture.id && collides(other, fixture))
}

export function FloorPlanCanvas({ stageRef, ref }: FloorPlanCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const sessionRef = useRef<Session | null>(null)
  const coordRef = useRef<HTMLDivElement | null>(null)
  const spaceRef = useRef(false)
  const fittedRef = useRef(false)

  const [size, setSize] = useState({ width: 0, height: 0 })
  const [ghost, setGhost] = useState<Fixture | null>(null)
  const [spaceDown, setSpaceDown] = useState(false)
  const [panning, setPanning] = useState(false)

  const room = useFloorPlanStore((state) => state.room)
  const fixtures = useFloorPlanStore((state) => state.fixtures)
  const selectedId = useFloorPlanStore((state) => state.selectedId)
  const zoom = useFloorPlanStore((state) => state.zoom)
  const pan = useFloorPlanStore((state) => state.pan)
  const canEdit = useFloorPlanStore((state) => state.canEdit)

  const getStage = useCallback((): KonvaStage | null => {
    const stageHolder = stageRef as RefObject<KonvaStage | null>
    return stageHolder?.current ?? null
  }, [stageRef])

  /** Punto del puntero (clientX/Y) en cm del plano, con el pan y el zoom actuales. */
  const screenToCm = useCallback(
    (clientX: number, clientY: number) => {
      const stage = getStage()
      const { pan: currentPan, zoom: currentZoom } = useFloorPlanStore.getState()
      if (!stage || currentZoom === 0) return { x: 0, y: 0 }
      const rect = stage.container().getBoundingClientRect()
      return {
        x: (clientX - rect.left - currentPan.x) / currentZoom,
        y: (clientY - rect.top - currentPan.y) / currentZoom,
      }
    },
    [getStage],
  )

  const fitToView = useCallback(() => {
    const store = useFloorPlanStore.getState()
    const el = containerRef.current
    if (!el) return
    const width = el.clientWidth
    const height = el.clientHeight
    if (width < 2 || height < 2) return

    const scale = Math.min(
      (width - FIT_PADDING_PX) / store.room.ancho_cm,
      (height - FIT_PADDING_PX) / store.room.alto_cm,
    )
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale))
    store.setZoom(nextZoom)
    store.setPan({
      x: (width - cmToPx(store.room.ancho_cm, nextZoom)) / 2,
      y: (height - cmToPx(store.room.alto_cm, nextZoom)) / 2,
    })
  }, [])

  /** Zoom manteniendo fijo un punto de la pantalla (por defecto, el centro). */
  const zoomAt = useCallback((screenX: number, screenY: number, factor: number) => {
    const store = useFloorPlanStore.getState()
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, store.zoom * factor))
    if (nextZoom === store.zoom) return
    const cmX = (screenX - store.pan.x) / store.zoom
    const cmY = (screenY - store.pan.y) / store.zoom
    store.setZoom(nextZoom)
    store.setPan({ x: screenX - cmX * nextZoom, y: screenY - cmY * nextZoom })
  }, [])

  const zoomBy = useCallback(
    (factor: number) => {
      const el = containerRef.current
      if (!el) return
      zoomAt(el.clientWidth / 2, el.clientHeight / 2, factor)
    },
    [zoomAt],
  )

  useImperativeHandle(ref, () => ({ fitToView, zoomBy }), [fitToView, zoomBy])

  // Tamaño del contenedor (el canvas nunca se persiste).
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (!rect) return
      setSize({ width: Math.max(1, Math.floor(rect.width)), height: Math.max(1, Math.floor(rect.height)) })
      if (!fittedRef.current && rect.width > FIT_PADDING_PX && rect.height > FIT_PADDING_PX) {
        fittedRef.current = true
        fitToView()
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [fitToView])

  // Barra espaciadora = pan temporal.
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code === 'Space' && !isEditableTarget(event.target)) {
        spaceRef.current = true
        setSpaceDown(true)
        event.preventDefault()
      }
    }
    const up = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        spaceRef.current = false
        setSpaceDown(false)
      }
    }
    const reset = () => {
      spaceRef.current = false
      setSpaceDown(false)
      sessionRef.current = null
      setGhost(null)
      setPanning(false)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', reset)
    }
  }, [])

  // Sesión de arrastre: los eventos viven en window para no perder el gesto fuera del canvas.
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const session = sessionRef.current
      if (!session) return
      const store = useFloorPlanStore.getState()

      if (session.kind === 'pan') {
        store.setPan({
          x: session.panStart.x + (event.clientX - session.screenStart.x),
          y: session.panStart.y + (event.clientY - session.screenStart.y),
        })
        return
      }

      const cm = screenToCm(event.clientX, event.clientY)
      const dx = cm.x - session.pointerStartCm.x
      const dy = cm.y - session.pointerStartCm.y

      if (session.kind === 'move') {
        setGhost({
          ...session.fixtureStart,
          x_cm: roundCm(session.fixtureStart.x_cm + dx),
          y_cm: roundCm(session.fixtureStart.y_cm + dy),
        })
        return
      }

      setGhost(resizePreview(session.fixtureStart, session.handle, dx, dy))
    }

    const onUp = (event: PointerEvent) => {
      const session = sessionRef.current
      sessionRef.current = null
      setGhost(null)

      if (!session) return
      const store = useFloorPlanStore.getState()

      if (session.kind === 'pan') {
        setPanning(false)
        const stage = getStage()
        if (stage) stage.container().style.cursor = spaceRef.current ? 'grab' : 'default'
        return
      }
      if (!store.canEdit) return

      const cm = screenToCm(event.clientX, event.clientY)
      const dx = cm.x - session.pointerStartCm.x
      const dy = cm.y - session.pointerStartCm.y

      if (session.kind === 'move') {
        const raw: Fixture = {
          ...session.fixtureStart,
          x_cm: roundCm(session.fixtureStart.x_cm + dx),
          y_cm: roundCm(session.fixtureStart.y_cm + dy),
        }
        // §6.5: snap al soltar, clamp a las paredes y recién ahí se valida.
        const snapped = clampToRoom(snapFixture(raw, GRID_CM), store.room)
        store.applyFixture(snapped)
        return
      }

      const snapped = resizePreview(session.fixtureStart, session.handle, dx, dy, GRID_CM)
      store.applyFixture(clampToRoom(snapped, store.room))
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [getStage, screenToCm])

  const beginPan = useCallback(
    (event: KonvaEventObject<PointerEvent>) => {
      event.evt.preventDefault()
      const store = useFloorPlanStore.getState()
      sessionRef.current = {
        kind: 'pan',
        screenStart: { x: event.evt.clientX, y: event.evt.clientY },
        panStart: { ...store.pan },
      }
      setPanning(true)
      const stage = getStage()
      if (stage) stage.container().style.cursor = 'grabbing'
    },
    [getStage],
  )

  const handleFixturePointerDown = useCallback(
    (event: KonvaEventObject<PointerEvent>, id: string) => {
      event.cancelBubble = true
      event.evt.preventDefault()
      const store = useFloorPlanStore.getState()

      if (event.evt.button === 1 || spaceRef.current) {
        beginPan(event)
        return
      }
      if (event.evt.button !== 0) return

      store.select(id)
      if (!store.canEdit) return
      const fixture = store.fixtures.find((item) => item.id === id)
      if (!fixture) return

      sessionRef.current = {
        kind: 'move',
        id,
        pointerStartCm: screenToCm(event.evt.clientX, event.evt.clientY),
        fixtureStart: fixture,
      }
      setGhost(fixture)
    },
    [beginPan, screenToCm],
  )

  const handleHandlePointerDown = useCallback(
    (handle: Handle, event: KonvaEventObject<PointerEvent>) => {
      event.cancelBubble = true
      event.evt.preventDefault()
      const store = useFloorPlanStore.getState()
      if (!store.canEdit || !store.selectedId) return
      const fixture = store.fixtures.find((item) => item.id === store.selectedId)
      if (!fixture) return

      sessionRef.current = {
        kind: 'resize',
        id: fixture.id,
        handle,
        pointerStartCm: screenToCm(event.evt.clientX, event.evt.clientY),
        fixtureStart: fixture,
      }
      setGhost(fixture)
    },
    [screenToCm],
  )

  const handleStagePointerDown = useCallback(
    (event: KonvaEventObject<PointerEvent>) => {
      if (event.evt.button === 1 || spaceRef.current) {
        beginPan(event)
        return
      }
      if (event.evt.button !== 0) return
      if (event.target === event.target.getStage()) {
        useFloorPlanStore.getState().select(null)
      }
    },
    [beginPan],
  )

  const handleRoomPointerDown = useCallback((event: KonvaEventObject<PointerEvent>) => {
    if (event.evt.button !== 0) return
    useFloorPlanStore.getState().select(null)
  }, [])

  const handleWheel = useCallback(
    (event: KonvaEventObject<WheelEvent>) => {
      event.evt.preventDefault()
      const pointer = getStage()?.getPointerPosition()
      if (!pointer) return
      // Zoom centrado en el puntero: el cm bajo el cursor no se mueve.
      zoomAt(pointer.x, pointer.y, event.evt.deltaY > 0 ? 1 / 1.12 : 1.12)
    },
    [getStage, zoomAt],
  )

  const handleStagePointerMove = useCallback(
    (event: KonvaEventObject<PointerEvent>) => {
      if (sessionRef.current) return
      const cm = screenToCm(event.evt.clientX, event.evt.clientY)
      if (coordRef.current) {
        coordRef.current.textContent = `${Math.round(cm.x)}, ${Math.round(cm.y)} cm`
      }
    },
    [screenToCm],
  )

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault()
      const tipo = event.dataTransfer.getData(FIXTURE_DND_MIME) as FixtureType
      if (!tipo || !FIXTURE_CATALOG[tipo]) return
      const cm = screenToCm(event.clientX, event.clientY)
      useFloorPlanStore.getState().addFixture(tipo, cm)
    },
    [screenToCm],
  )

  const visible: VisibleWindowCm = useMemo(
    () => ({
      x0: (0 - pan.x) / zoom,
      y0: (0 - pan.y) / zoom,
      x1: (size.width - pan.x) / zoom,
      y1: (size.height - pan.y) / zoom,
    }),
    [pan.x, pan.y, zoom, size.width, size.height],
  )

  const selectedFixture = useMemo(() => {
    if (!selectedId) return null
    const base = fixtures.find((fixture) => fixture.id === selectedId)
    if (!base) return null
    return ghost && ghost.id === selectedId ? ghost : base
  }, [fixtures, selectedId, ghost])

  const invalidIds = useMemo(() => {
    const ids = new Set<string>()
    if (!ghost) return ids
    if (invalidCandidate(ghost, fixtures, room)) ids.add(ghost.id)
    return ids
  }, [ghost, fixtures, room])

  const roomWidthPx = cmToPx(room.ancho_cm, zoom)
  const roomHeightPx = cmToPx(room.alto_cm, zoom)
  const scaleBar = useMemo(() => scaleBarFor(zoom), [zoom])

  const cursor = panning ? 'grabbing' : spaceDown ? 'grab' : 'default'

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden bg-[#0b0b10]"
      style={{ cursor }}
      onDragOver={(event) => {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
      }}
      onDrop={handleDrop}
    >
      {size.width > 1 && size.height > 1 && (
        <Stage
          ref={stageRef}
          width={size.width}
          height={size.height}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onWheel={handleWheel}
          onContextMenu={(event) => event.evt.preventDefault()}
        >
          <Layer>
            <Group x={pan.x} y={pan.y}>
              <Rect
                name="room-bg"
                x={0}
                y={0}
                width={roomWidthPx}
                height={roomHeightPx}
                fill={PLAN_COLORS.roomFill}
                stroke={PLAN_COLORS.roomStroke}
                strokeWidth={2}
                shadowColor={PLAN_COLORS.roomShadow}
                shadowBlur={24}
                shadowOpacity={0.55}
                onPointerDown={handleRoomPointerDown}
              />
            </Group>
          </Layer>

          <Layer id="grid-layer" listening={false}>
            <Group x={pan.x} y={pan.y}>
              <GridLayer room={room} zoom={zoom} visible={visible} />
            </Group>
          </Layer>

          <Layer id="fixture-layer">
            <Group x={pan.x} y={pan.y}>
              {fixtures.map((fixture) => {
                const display = ghost && ghost.id === fixture.id ? ghost : fixture
                return (
                  <FixtureShape
                    key={fixture.id}
                    fixture={display}
                    zoom={zoom}
                    selected={fixture.id === selectedId}
                    invalid={invalidIds.has(fixture.id)}
                    canEdit={canEdit}
                    onPointerDown={handleFixturePointerDown}
                  />
                )
              })}
            </Group>
          </Layer>

          <Layer id="selection-layer" listening={canEdit}>
            <Group x={pan.x} y={pan.y}>
              {selectedFixture && (
                <SelectionFrame
                  fixture={selectedFixture}
                  zoom={zoom}
                  invalid={invalidIds.has(selectedFixture.id)}
                  canEdit={canEdit}
                  onHandlePointerDown={handleHandlePointerDown}
                />
              )}
            </Group>
          </Layer>
        </Stage>
      )}

      <div
        ref={coordRef}
        className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/60 px-2 py-1 font-mono text-[11px] text-zinc-300"
      >
        0, 0 cm
      </div>

      <div className="pointer-events-none absolute bottom-2 right-2 rounded bg-black/60 px-2 py-1 text-[11px] text-zinc-300">
        {spaceDown ? 'Pan activo: arrastra con el mouse' : 'Rueda = zoom · botón medio o Espacio = pan'}
      </div>

      {/* Indicador de escala en cm: siempre visible, aunque la regla del plano quede fuera. */}
      <div className="pointer-events-none absolute bottom-9 left-1/2 flex -translate-x-1/2 flex-col items-center gap-0.5">
        <span className="rounded bg-black/60 px-1.5 font-mono text-[10px] text-zinc-300">{scaleBar.label}</span>
        <div
          className="h-1.5 border-x-2 border-b-2 border-zinc-300"
          style={{ width: `${Math.max(8, scaleBar.px)}px` }}
        />
      </div>

      {fixtures.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <p className="rounded-lg border border-white/10 bg-black/50 px-4 py-3 text-sm text-zinc-300">
            Plano vacío: arrastra un fixture desde el panel izquierdo.
          </p>
        </div>
      )}
    </div>
  )
}
