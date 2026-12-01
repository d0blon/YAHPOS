'use client'

/**
 * Layout del editor: toolbar, catálogo, canvas y propiedades, más los atajos de teclado.
 *
 * Este componente es el único que conoce el adapter de persistencia; el canvas y el
 * inspector solo mutan el store (siempre en cm).
 */
import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { Stage as KonvaStage } from 'konva/lib/Stage'
import { toast } from 'sonner'

import { MAX_ZOOM, MIN_ZOOM, useFloorPlanStore } from '@/lib/floorplan/store'
import type { PlanPersistence } from '@/lib/floorplan/persistenceStub'

import { FixtureSidebar } from './FixtureSidebar'
import { FloorPlanCanvas, type FloorPlanCanvasRef } from './FloorPlanCanvas'
import { Inspector } from './Inspector'
import { cmToPx } from './planRender'
import { StatusBar } from './StatusBar'
import { Toolbar } from './Toolbar'

interface EditorShellProps {
  planId: string
  persistence: PlanPersistence
}

function slugify(value: string): string {
  return (
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'sucursal'
  )
}

function todayStamp(): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
}

function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
  )
}

export function EditorShell({ planId, persistence }: EditorShellProps) {
  const stageRef = useRef<KonvaStage | null>(null)
  const canvasRef = useRef<FloorPlanCanvasRef | null>(null)

  const planName = useFloorPlanStore((state) => state.planName)
  const branchName = useFloorPlanStore((state) => state.branchName)
  const zoom = useFloorPlanStore((state) => state.zoom)
  const dirty = useFloorPlanStore((state) => state.dirty)
  const saving = useFloorPlanStore((state) => state.saving)
  const canEdit = useFloorPlanStore((state) => state.canEdit)
  const selectedId = useFloorPlanStore((state) => state.selectedId)
  const fixtures = useFloorPlanStore((state) => state.fixtures)

  const selectedFixture = useMemo(
    () => fixtures.find((fixture) => fixture.id === selectedId) ?? null,
    [fixtures, selectedId],
  )

  const inspectorKey = selectedFixture
    ? [
        selectedFixture.id,
        selectedFixture.tipo,
        selectedFixture.x_cm,
        selectedFixture.y_cm,
        selectedFixture.ancho_cm,
        selectedFixture.alto_cm,
        selectedFixture.rotacion_deg,
      ].join(':')
    : 'empty'

  const handleSave = useCallback(async () => {
    const store = useFloorPlanStore.getState()
    if (!store.canEdit || store.saving === 'saving') return
    store.setSaving('saving')
    try {
      const result = await persistence.savePlan(planId, store.toLayout(), store.planVersion)
      useFloorPlanStore.getState().markSaved(result.version)
      toast.success('Plano guardado')
    } catch {
      useFloorPlanStore.getState().setSaving('error')
      toast.error('No se pudo guardar el plano')
    }
  }, [persistence, planId])

  const handleExport = useCallback(async () => {
    const stage = stageRef.current
    if (!stage) return

    const store = useFloorPlanStore.getState()
    const previous = { zoom: store.zoom, pan: { ...store.pan } }
    const stageWidth = stage.width()
    const stageHeight = stage.height()
    const roomWidthPx = store.room.ancho_cm * previous.zoom
    const roomHeightPx = store.room.alto_cm * previous.zoom
    const needsFit = roomWidthPx > stageWidth - 32 || roomHeightPx > stageHeight - 32

    // §6.6: la grilla y la selección no van al PNG; se restauran siempre.
    const gridLayer = stage.findOne('#grid-layer')
    const selectionLayer = stage.findOne('#selection-layer')
    const gridVisible = gridLayer?.visible() ?? false
    const selectionVisible = selectionLayer?.visible() ?? false

    gridLayer?.visible(false)
    selectionLayer?.visible(false)

    try {
      if (needsFit) {
        // Si el local no entra en el viewport, el PNG se tomaba recortado: se ajusta
        // la cámara al local por dos frames y se restaura al terminar.
        const fitZoom = Math.min(
          MAX_ZOOM,
          Math.max(MIN_ZOOM, Math.min((stageWidth - 32) / store.room.ancho_cm, (stageHeight - 32) / store.room.alto_cm)),
        )
        store.setZoom(fitZoom)
        store.setPan({
          x: (stageWidth - cmToPx(store.room.ancho_cm, fitZoom)) / 2,
          y: (stageHeight - cmToPx(store.room.alto_cm, fitZoom)) / 2,
        })
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      }

      const dataUrl = stage.toDataURL({ pixelRatio: 2 })
      const link = document.createElement('a')
      link.href = dataUrl
      link.download = `plano-${slugify(branchName)}-${todayStamp()}.png`
      document.body.appendChild(link)
      link.click()
      link.remove()
      toast.success('PNG exportado')
    } finally {
      if (needsFit) {
        store.setZoom(previous.zoom)
        store.setPan(previous.pan)
      }
      gridLayer?.visible(gridVisible)
      selectionLayer?.visible(selectionVisible)
      stage.batchDraw()
    }
  }, [branchName])

  const handleRotate = useCallback(() => {
    const store = useFloorPlanStore.getState()
    if (store.selectedId) store.rotate(store.selectedId, 'cw')
  }, [])

  const handleDelete = useCallback(() => {
    const store = useFloorPlanStore.getState()
    if (store.selectedId) store.remove(store.selectedId)
  }, [])

  // Atajos: R rota, Supr elimina, Esc deselecciona, +/- zoom, 0 ajusta.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) return
      const store = useFloorPlanStore.getState()

      if (event.key === 'r' || event.key === 'R') {
        if (!store.selectedId) return
        event.preventDefault()
        store.rotate(store.selectedId, 'cw')
        return
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (!store.selectedId) return
        event.preventDefault()
        store.remove(store.selectedId)
        return
      }
      if (event.key === 'Escape') {
        store.select(null)
        return
      }
      if (event.key === '+' || event.key === '=') {
        event.preventDefault()
        canvasRef.current?.zoomBy(1.2)
        return
      }
      if (event.key === '-' || event.key === '_') {
        event.preventDefault()
        canvasRef.current?.zoomBy(1 / 1.2)
        return
      }
      if (event.key === '0') {
        event.preventDefault()
        canvasRef.current?.fitToView()
        return
      }
      if ((event.key === 's' || event.key === 'S') && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        void handleSave()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleSave])

  return (
    <div className="flex h-[calc(100dvh-10rem)] min-h-[560px] flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0b0b10] shadow-2xl">
      <Toolbar
        planName={planName}
        branchName={branchName}
        zoom={zoom}
        dirty={dirty}
        saving={saving}
        canEdit={canEdit}
        hasSelection={selectedFixture !== null}
        onSave={() => void handleSave()}
        onExport={handleExport}
        onRotate={handleRotate}
        onDelete={handleDelete}
        onFit={() => canvasRef.current?.fitToView()}
        onZoomIn={() => canvasRef.current?.zoomBy(1.2)}
        onZoomOut={() => canvasRef.current?.zoomBy(1 / 1.2)}
      />

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <FixtureSidebar canEdit={canEdit} />
        <div className="relative min-h-[320px] flex-1">
          <FloorPlanCanvas ref={canvasRef} stageRef={stageRef} />
        </div>
        <Inspector key={inspectorKey} fixture={selectedFixture} canEdit={canEdit} />
      </div>

      <StatusBar />
    </div>
  )
}
