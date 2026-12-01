/**
 * Export PDF del plano 2D (decisión D-05, Fase B).
 *
 * El PDF es un documento, no una captura de pantalla: contiene siempre el local
 * **completo** (fondo + fixtures, sin grilla ni selección) con leyenda de sucursal,
 * plano y fecha, y metadatos del proyecto. La imagen es la misma instantánea 2× que
 * produce el PNG (`stage.toDataURL`), recortada al rectángulo del local.
 *
 * Página: A4 horizontal; si el plano quedaría por debajo de 1:100 se usa A3 horizontal
 * para que siga siendo legible al imprimir. En ningún caso se recorta el local: se
 * escala.
 *
 * Punto de intercambio: si el generador vectorial (`renderFloorPlanPdf`, t_86c9b6b6)
 * toma el relevo, solo cambia el cuerpo de `renderFloorPlanPdfFromStage`; la Toolbar y
 * `EditorShell` consumen el mismo `{ stage, room, branchName, planName, fecha } → Blob`.
 */
import type { Stage as KonvaStage } from 'konva/lib/Stage'

import type { Room } from '@/lib/floorplan'
import { useFloorPlanStore } from '@/lib/floorplan/store'

import { roomRectInStage, type StageRect } from './planExport'

export type PdfPageFormat = 'a4' | 'a3'

/** 1 cm = 28.3465 pt (72 pt/in ÷ 2.54 cm/in): única conversión cm → papel. */
export const PT_PER_CM = 28.3465

/** A4/A3 horizontales en puntos PostScript (1 pt = 1/72 in). */
export const PDF_PAGES: Record<PdfPageFormat, { width: number; height: number }> = {
  a4: { width: 841.89, height: 595.28 },
  a3: { width: 1190.55, height: 841.89 },
}

export const PDF_MARGIN_PT = 36
/** Debajo de esta escala (1:100) el plano deja de leerse bien en A4 → A3. */
export const MIN_LEGIBLE_SCALE = 1 / 100

const HEADER_TITLE_Y = 24
const HEADER_SUBTITLE_Y = 39
const HEADER_RULE_Y = 46
const FOOTER_OFFSET_PT = 26
/** Borde superior del área útil: debajo del encabezado, encima del pie. */
export const PDF_PLAN_TOP_PT = 52

export interface PdfAnchor {
  x: number
  y: number
}

export interface PlanPdfLayout {
  format: PdfPageFormat
  pageWidth: number
  pageHeight: number
  /** cm → pt aplicado al plano. 1 = tamaño natural (1:1). */
  scale: number
  /** Caja del plano en pt, centrada en el área útil (origen arriba-izquierda). */
  plan: StageRect
  /** Línea fina bajo el encabezado. */
  rule: { x1: number; y1: number; x2: number; y2: number }
  title: PdfAnchor
  subtitle: PdfAnchor
  badge: PdfAnchor
  footerLeft: PdfAnchor
  footerRight: PdfAnchor
}

type RoomSize = Pick<Room, 'ancho_cm' | 'alto_cm'>

/**
 * Geometría del documento: formato de página, escala y posiciones de la leyenda.
 * Función pura (sin Konva ni jsPDF) para poder testear el encuadre sin navegador.
 */
export function planPdfLayout(room: RoomSize, format?: PdfPageFormat): PlanPdfLayout {
  const chosen = format ?? pickFormat(room)
  const page = PDF_PAGES[chosen]
  const usableWidth = page.width - PDF_MARGIN_PT * 2
  const usableHeight = page.height - FOOTER_OFFSET_PT - PDF_PLAN_TOP_PT

  const naturalWidth = room.ancho_cm * PT_PER_CM
  const naturalHeight = room.alto_cm * PT_PER_CM
  const scale = Math.min(1, usableWidth / naturalWidth, usableHeight / naturalHeight)

  const width = naturalWidth * scale
  const height = naturalHeight * scale

  return {
    format: chosen,
    pageWidth: page.width,
    pageHeight: page.height,
    scale,
    plan: {
      x: (page.width - width) / 2,
      y: PDF_PLAN_TOP_PT + (usableHeight - height) / 2,
      width,
      height,
    },
    rule: {
      x1: PDF_MARGIN_PT,
      y1: HEADER_RULE_Y,
      x2: page.width - PDF_MARGIN_PT,
      y2: HEADER_RULE_Y,
    },
    title: { x: PDF_MARGIN_PT, y: HEADER_TITLE_Y },
    subtitle: { x: PDF_MARGIN_PT, y: HEADER_SUBTITLE_Y },
    badge: { x: page.width - PDF_MARGIN_PT, y: HEADER_TITLE_Y },
    footerLeft: { x: PDF_MARGIN_PT, y: page.height - FOOTER_OFFSET_PT },
    footerRight: { x: page.width - PDF_MARGIN_PT, y: page.height - FOOTER_OFFSET_PT },
  }
}

/** A4 salvo que el plano exija una escala menor a 1:100 (entonces A3). */
function pickFormat(room: RoomSize): PdfPageFormat {
  return fitScale(room, 'a4') >= MIN_LEGIBLE_SCALE ? 'a4' : 'a3'
}

function fitScale(room: RoomSize, format: PdfPageFormat): number {
  const page = PDF_PAGES[format]
  return Math.min(
    1,
    (page.width - PDF_MARGIN_PT * 2) / (room.ancho_cm * PT_PER_CM),
    (page.height - FOOTER_OFFSET_PT - PDF_PLAN_TOP_PT) / (room.alto_cm * PT_PER_CM),
  )
}

/** `1:1` en tamaño natural, `1:73` cuando el documento reduce. */
export function scaleLabel(scale: number): string {
  if (!Number.isFinite(scale) || scale <= 0) return '—'
  if (scale >= 1) return '1:1'
  return `1:${Math.round(1 / scale)}`
}

/** Fecha legible de la leyenda: 01-12-2026. */
export function formatPlanDate(fecha: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(fecha.getDate())}-${pad(fecha.getMonth() + 1)}-${fecha.getFullYear()}`
}

export interface PlanPdfInput {
  stage: KonvaStage
  room: RoomSize
  branchName: string
  planName: string
  fecha?: Date
}

/**
 * Genera el PDF y lo devuelve como `Blob`. El stage tiene que venir ya limpio y con el
 * local encuadrado (`withExportStage(..., { alwaysFit: true })`): acá solo se recorta
 * la instantánea al rectángulo del local para que el documento no lleve aire de sobra.
 */
export async function renderFloorPlanPdfFromStage({
  stage,
  room,
  branchName,
  planName,
  fecha = new Date(),
}: PlanPdfInput): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const layout = planPdfLayout(room)
  const camera = useFloorPlanStore.getState()
  const rect = roomRectInStage(room, { zoom: camera.zoom, pan: camera.pan })
  const snapshot = stage.toDataURL({ ...rect, pixelRatio: 2 })

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: [layout.pageWidth, layout.pageHeight],
    compress: true,
  })

  doc.setProperties({
    title: `${planName} — ${branchName}`,
    subject: `Plano 2D de sala de ventas · ${branchName} · ${formatPlanDate(fecha)}`,
    author: 'YAHPOS!',
    creator: 'YAHPOS! · Editor de planos 2D',
    keywords: `plano 2D, ${branchName}, ${formatPlanDate(fecha)}`,
  })

  doc.addImage(snapshot, 'PNG', layout.plan.x, layout.plan.y, layout.plan.width, layout.plan.height)

  doc.setTextColor(15, 23, 42)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.text(planName.trim() || 'Plano de sala', layout.title.x, layout.title.y)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(71, 85, 105)
  doc.text(branchName.trim() || 'Sucursal', layout.subtitle.x, layout.subtitle.y)
  doc.text('Plano 2D', layout.badge.x, layout.badge.y, { align: 'right' })

  doc.setDrawColor(203, 213, 225)
  doc.setLineWidth(0.5)
  doc.line(layout.rule.x1, layout.rule.y1, layout.rule.x2, layout.rule.y2)

  doc.setFontSize(8)
  doc.text(
    `${formatPlanDate(fecha)} · Escala ${scaleLabel(layout.scale)}`,
    layout.footerLeft.x,
    layout.footerLeft.y,
  )
  doc.text('YAHPOS! · Editor de planos 2D', layout.footerRight.x, layout.footerRight.y, {
    align: 'right',
  })

  return doc.output('blob')
}
