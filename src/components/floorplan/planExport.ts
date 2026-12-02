/**
 * Envoltorio de la exportación del plano (§6.6).
 *
 * El nombre/fecha del archivo y el dibujo del PDF viven donde corresponde:
 * `planRender.ts` (`planExportFileName`, `exportDateStamp`) y `planRenderPdf.ts`
 * (`renderFloorPlanPdf`). Acá queda solo lo que necesita el `Stage` de Konva: ocultar
 * grilla y selección, encuadrar el local sin romper la vista y disparar la descarga.
 */
import type { Stage as KonvaStage } from 'konva/lib/Stage'

import { MAX_ZOOM, MIN_ZOOM, useFloorPlanStore } from '@/lib/floorplan/store'

import { cmToPx } from './planRender'

/** Aire alrededor del local al encuadrar: el mismo que usa `fitToView`. */
const EXPORT_PADDING_PX = 32

export interface ExportCamera {
  zoom: number
  pan: { x: number; y: number }
}

/** Descarga un `data:`/`blob:` URL con `<a download>` (§6.6). */
export function downloadUrl(url: string, fileName: string): void {
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

/** Descarga un `Blob` liberando la URL temporal cuando el navegador ya la tomó. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  try {
    downloadUrl(url, fileName)
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }
}

export interface ExportStageOptions {
  /**
   * Encuadra el local aunque ya entre en el viewport. El PNG no lo usa: conserva el
   * comportamiento histórico de solo ajustar si el local se salía.
   */
  alwaysFit?: boolean
}

/**
 * Prepara el stage para el export PNG y restaura todo al terminar: oculta grilla y
 * selección (§6.6) y, si hace falta, encuadra el local esperando dos frames a que Konva
 * redibuje. Devuelve lo que produzca `task`.
 */
export async function withExportStage<T>(
  stage: KonvaStage,
  task: () => T | Promise<T>,
  options: ExportStageOptions = {},
): Promise<T> {
  const store = useFloorPlanStore.getState()
  const previous: ExportCamera = { zoom: store.zoom, pan: { ...store.pan } }
  const refitted = fitCameraForExport(stage, store.room, previous, options.alwaysFit === true)

  const gridLayer = stage.findOne('#grid-layer')
  const selectionLayer = stage.findOne('#selection-layer')
  const gridVisible = gridLayer?.visible() ?? false
  const selectionVisible = selectionLayer?.visible() ?? false

  gridLayer?.visible(false)
  selectionLayer?.visible(false)

  try {
    if (refitted) await waitForRedraw()
    return await task()
  } finally {
    if (refitted) {
      store.setZoom(previous.zoom)
      store.setPan(previous.pan)
    }
    gridLayer?.visible(gridVisible)
    selectionLayer?.visible(selectionVisible)
    stage.batchDraw()
  }
}

/** Encuadra el local en el stage. Devuelve `true` si movió la cámara. */
function fitCameraForExport(
  stage: KonvaStage,
  room: { ancho_cm: number; alto_cm: number },
  previous: ExportCamera,
  alwaysFit: boolean,
): boolean {
  const stageWidth = stage.width()
  const stageHeight = stage.height()
  if (stageWidth < 2 || stageHeight < 2) return false

  const overflows =
    cmToPx(room.ancho_cm, previous.zoom) > stageWidth - EXPORT_PADDING_PX ||
    cmToPx(room.alto_cm, previous.zoom) > stageHeight - EXPORT_PADDING_PX
  if (!overflows && !alwaysFit) return false

  const fitZoom = Math.min(
    MAX_ZOOM,
    Math.max(
      MIN_ZOOM,
      Math.min(
        (stageWidth - EXPORT_PADDING_PX) / room.ancho_cm,
        (stageHeight - EXPORT_PADDING_PX) / room.alto_cm,
      ),
    ),
  )

  const store = useFloorPlanStore.getState()
  store.setZoom(fitZoom)
  store.setPan({
    x: (stageWidth - cmToPx(room.ancho_cm, fitZoom)) / 2,
    y: (stageHeight - cmToPx(room.alto_cm, fitZoom)) / 2,
  })
  return true
}

function waitForRedraw(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })
}
