/**
 * Piezas compartidas por la exportación del plano (PNG §6.6 y PDF D-05).
 *
 * Exportar es una operación de **solo lectura**: nunca toca el layout, solo la cámara
 * y la visibilidad de las capas auxiliares (grilla y selección), y ambas cosas se
 * restauran siempre en `finally`. Centralizarlo acá evita que PNG y PDF se
 * desincronicen en el nombre del archivo o en el encuadre.
 */
import type { Stage as KonvaStage } from 'konva/lib/Stage'

import { MAX_ZOOM, MIN_ZOOM, useFloorPlanStore } from '@/lib/floorplan/store'

import { cmToPx } from './planRender'

export type PlanExportFormat = 'png' | 'pdf'

/** Aire alrededor del local al encuadrar: el mismo que usa `fitToView`. */
const EXPORT_PADDING_PX = 32

export interface StageRect {
  x: number
  y: number
  width: number
  height: number
}

export interface ExportCamera {
  zoom: number
  pan: { x: number; y: number }
}

/**
 * `plano-<sucursal>-<YYYYMMDD>.<ext>`: única fuente del nombre descargado.
 * El PNG y el PDF comparten slug y estampa para que dos exportaciones del mismo día
 * del mismo local solo se distingan por la extensión.
 */
export function planExportFileName(
  branchName: string,
  format: PlanExportFormat,
  now: Date = new Date(),
): string {
  return `plano-${slugifyBranch(branchName)}-${stampDate(now)}.${format}`
}

/** Minúsculas sin acentos ni símbolos; nunca deja el nombre vacío. */
export function slugifyBranch(value: string): string {
  return (
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'sucursal'
  )
}

/** Estampa compacta de la fecha local: 20261201. */
export function stampDate(now: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
}

/**
 * Rectángulo del local en coordenadas del stage. `pan` es el origen del local en px
 * de pantalla (`Group x={pan.x}` en `FloorPlanCanvas`), así que el rect sale directo
 * de la cámara y sirve tanto para recortar la instantánea como para testear el encuadre.
 */
export function roomRectInStage(
  room: { ancho_cm: number; alto_cm: number },
  camera: ExportCamera,
): StageRect {
  return {
    x: camera.pan.x,
    y: camera.pan.y,
    width: cmToPx(room.ancho_cm, camera.zoom),
    height: cmToPx(room.alto_cm, camera.zoom),
  }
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

export interface ExportStageOptions {
  /**
   * PDF: el documento tiene que contener el local **completo**, así que la cámara se
   * encuadra en el local siempre (aunque ya entre en el viewport) y así la instantánea
   * sale centrada y con la mayor resolución posible. El PNG conserva su comportamiento
   * histórico: solo encuadra si el local se salía.
   */
  alwaysFit?: boolean
}

/**
 * Prepara el stage para exportar y restaura todo al terminar: oculta grilla y
 * selección (§6.6) y, si hace falta, encuadra el local esperando dos frames a que
 * Konva redibuje. Devuelve lo que produzca `task`.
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
