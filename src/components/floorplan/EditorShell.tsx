'use client'

/**
 * Layout del editor: toolbar, catálogo, canvas y propiedades, más los atajos de teclado.
 *
 * Este componente es el único que conoce el adapter de persistencia; el canvas y el
 * inspector solo mutan el store (siempre en cm).
 *
 * Estados de guardado (§5.4): dirty → guardando → guardado/error. Un 409 de versión
 * abre un aviso con "Recargar plano" (nunca se reintenta solo) y un 403 deja el aviso
 * de permiso visible sin romper la vista de lectura.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Stage as KonvaStage } from 'konva/lib/Stage'
import { AlertTriangle, ShieldAlert } from 'lucide-react'
import { toast } from 'sonner'

import { MAX_ZOOM, MIN_ZOOM, useFloorPlanStore } from '@/lib/floorplan/store'
import { PlanPersistenceError, type PlanPersistence } from '@/lib/floorplan/persistence'
import { Button } from '@/components/ui/button'

import { FixtureSidebar } from './FixtureSidebar'
import { FloorPlanCanvas, type FloorPlanCanvasRef } from './FloorPlanCanvas'
import { Inspector } from './Inspector'
import { cmToPx } from './planRender'
import { StatusBar } from './StatusBar'
import { Toolbar } from './Toolbar'

interface EditorShellProps {
  planId: string
  persistence: PlanPersistence
  /** Recarga desde el servidor descartando los cambios locales (409/permiso). */
  onReloadPlan: () => void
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

export function EditorShell({ planId, persistence, onReloadPlan }: EditorShellProps) {
  const stageRef = useRef<KonvaStage | null>(null)
  const canvasRef = useRef<FloorPlanCanvasRef | null>(null)
  const [versionConflict, setVersionConflict] = useState<{ currentVersion?: number } | null>(null)
  const [permissionError, setPermissionError] = useState<string | null>(null)
  const [publishing, setPublishing] = useState(false)
  const [publishNotice, setPublishNotice] = useState<{ message: string; details: string[] } | null>(null)

  const planName = useFloorPlanStore((state) => state.planName)
  const branchName = useFloorPlanStore((state) => state.branchName)
  const zoom = useFloorPlanStore((state) => state.zoom)
  const dirty = useFloorPlanStore((state) => state.dirty)
  const saving = useFloorPlanStore((state) => state.saving)
  const canEdit = useFloorPlanStore((state) => state.canEdit)
  const planStatus = useFloorPlanStore((state) => state.planStatus)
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
    setVersionConflict(null)
    setPermissionError(null)
    setPublishNotice(null)
    try {
      const result = await persistence.savePlan(planId, store.toLayout(), store.planVersion)
      useFloorPlanStore.getState().markSaved(result.version)
      toast.success('Plano guardado')
    } catch (error) {
      const state = useFloorPlanStore.getState()
      state.setSaving('error')

      if (error instanceof PlanPersistenceError) {
        if (error.code === 'VERSION_CONFLICT') {
          setVersionConflict({ currentVersion: error.currentVersion })
          toast.error('Otra sesión guardó cambios en este plano')
          return
        }
        if (error.code === 'FORBIDDEN' || error.code === 'UNAUTHORIZED') {
          setPermissionError(error.message)
          toast.error(error.message)
          return
        }
        if (error.code === 'GEOMETRY_INVALID') {
          const detail = error.details[0]?.message
          state.setMessage(detail ? `Guardado rechazado: ${detail}` : 'Guardado rechazado: geometría inválida')
          toast.error('El plano tiene fixtures fuera del local')
          return
        }
        toast.error(error.message)
        return
      }

      toast.error('No se pudo guardar el plano')
    }
  }, [persistence, planId])

  const handlePublish = useCallback(async () => {
    const store = useFloorPlanStore.getState()
    if (!store.canEdit || publishing) return
    if (store.dirty) {
      toast.error('Guarda los cambios antes de publicar')
      return
    }

    setPublishing(true)
    setVersionConflict(null)
    setPermissionError(null)
    setPublishNotice(null)

    try {
      const result = await persistence.publishPlan(planId, store.planVersion)
      useFloorPlanStore.getState().markPublished(result.version)
      toast.success('Plano publicado')
    } catch (error) {
      if (error instanceof PlanPersistenceError) {
        if (error.code === 'VERSION_CONFLICT') {
          setVersionConflict({ currentVersion: error.currentVersion })
          toast.error('Otra sesión modificó el plano')
          return
        }
        if (error.code === 'FORBIDDEN' || error.code === 'UNAUTHORIZED') {
          setPermissionError(error.message)
          toast.error(error.message)
          return
        }
        if (error.code === 'GEOMETRY_INVALID') {
          setPublishNotice({
            message: error.message,
            details: error.details.map((detail) => detail.message).slice(0, 6),
          })
          toast.error('No se puede publicar un plano con solapes o fuera del local')
          return
        }
        toast.error(error.message)
        return
      }

      toast.error('No se pudo publicar el plano')
    } finally {
      setPublishing(false)
    }
  }, [persistence, planId, publishing])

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

  // T-12: guardado manual; si hay cambios sin guardar se avisa al cerrar/recargar.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!useFloorPlanStore.getState().dirty) return
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  return (
    <div className="flex h-[calc(100dvh-10rem)] min-h-[560px] flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0b0b10] shadow-2xl">
      <Toolbar
        planName={planName}
        branchName={branchName}
        zoom={zoom}
        dirty={dirty}
        saving={saving}
        publishing={publishing}
        planStatus={planStatus}
        canEdit={canEdit}
        hasSelection={selectedFixture !== null}
        onSave={() => void handleSave()}
        onPublish={() => void handlePublish()}
        onExport={handleExport}
        onRotate={handleRotate}
        onDelete={handleDelete}
        onFit={() => canvasRef.current?.fitToView()}
        onZoomIn={() => canvasRef.current?.zoomBy(1.2)}
        onZoomOut={() => canvasRef.current?.zoomBy(1 / 1.2)}
      />

      {versionConflict && (
        <div
          role="alert"
          data-testid="plan-conflict-banner"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-200"
        >
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="size-3.5 shrink-0" />
            Otra sesión guardó cambios en este plano
            {versionConflict.currentVersion ? ` (versión ${versionConflict.currentVersion})` : ''}. Recarga para
            continuar; tus cambios locales sin guardar se descartan.
          </span>
          <span className="flex items-center gap-2">
            <Button variant="glass" size="sm" onClick={onReloadPlan}>
              Recargar plano
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setVersionConflict(null)}>
              Seguir editando
            </Button>
          </span>
        </div>
      )}

      {permissionError && (
        <div
          role="alert"
          data-testid="plan-permission-banner"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-200"
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="size-3.5 shrink-0" />
            {permissionError} · Puedes seguir viendo el plano, pero no guardar cambios.
          </span>
          <Button variant="glass" size="sm" onClick={onReloadPlan}>
            Recargar
          </Button>
        </div>
      )}

      {publishNotice && (
        <div
          role="alert"
          data-testid="plan-publish-banner"
          className="flex flex-wrap items-start justify-between gap-2 border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-200"
        >
          <div className="flex min-w-0 flex-col gap-1">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <AlertTriangle className="size-3.5 shrink-0" />
              {publishNotice.message}
            </span>
            {publishNotice.details.length > 0 && (
              <ul className="list-inside list-disc space-y-0.5 text-red-300">
                {publishNotice.details.map((detail, index) => (
                  <li key={`${index}-${detail}`}>{detail}</li>
                ))}
              </ul>
            )}
          </div>
          <Button variant="ghost" size="sm" onClick={() => setPublishNotice(null)}>
            Cerrar
          </Button>
        </div>
      )}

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
