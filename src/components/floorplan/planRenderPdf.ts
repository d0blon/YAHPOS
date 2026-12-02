/**
 * Export **PDF** del plano 2D (decisión D-05, Fase B).
 *
 * Dibuja exactamente el mismo contenido que el export PNG (§6.6): fondo del local +
 * fixtures, **sin grilla, sin selección y sin handles**. La diferencia es el medio: el PNG
 * rasteriza el `Stage` de Konva (`stage.toDataURL`), mientras que acá se dibuja con jsPDF
 * en coordenadas del contrato (centímetros). Por eso la función es pura —no toca DOM,
 * Konva ni la cámara— y el resultado es vectorial: se imprime nítido a cualquier tamaño.
 *
 * Consecuencia de ser pura: no hay ajuste temporal de cámara que replicar. El PNG lo
 * necesita porque captura lo que se ve en el viewport; acá el encuadre se calcula con el
 * tamaño del local y la hoja, así que el plano **nunca** se recorta y la lógica de cámara
 * (`EditorShell.handleExport`) sigue siendo la única del proyecto.
 *
 * Escala: A4 horizontal por defecto. Si el local quedaría por debajo de
 * `PDF_MIN_SCALE_PT_PER_CM` (ilegible al imprimir) se usa A3 horizontal. En ambos casos el
 * factor se calcula para contener el local completo dentro del área útil.
 */
import { jsPDF } from 'jspdf'

import { FIXTURE_CATALOG, effectiveSize, type Fixture, type Room } from '@/lib/floorplan'

import {
  FIXTURE_PALETTE,
  PLAN_COLORS,
  exportDateLabel,
  exportDateStamp,
  fixtureLabel,
  planExportFileName,
} from './planRender'

/** 1 cm = 72/2.54 pt. Única conversión cm→pt del export impreso. */
export const CM_TO_PT = 28.3465

export type PdfPageFormat = 'A4' | 'A3'

export interface PdfPageSizePt {
  widthPt: number
  heightPt: number
}

/**
 * Tamaños de hoja **horizontal** en puntos PostScript (1 pt = 1/72 in). A4 = 297 × 210 mm,
 * A3 = 420 × 297 mm. Se declaran acá y no se derivan de jsPDF para poder testearlos.
 */
export const PDF_PAGE_SIZES_PT: Record<PdfPageFormat, PdfPageSizePt> = {
  A4: { widthPt: 841.89, heightPt: 595.28 },
  A3: { widthPt: 1190.55, heightPt: 841.89 },
}

/** Margen de la hoja, en pt (12,7 mm). */
export const PDF_MARGIN_PT = 36

/** Banda superior (sucursal + nombre del plano), en pt. */
export const PDF_HEADER_PT = 40

/** Banda inferior (leyenda fecha + escala), en pt. */
export const PDF_FOOTER_PT = 30

/**
 * Escala mínima aceptable en A4: 0,2 pt por cm ≈ 1:142 en papel. Bajo ese valor un fixture
 * mínimo (10 cm) mide 2 pt y la etiqueta no se lee, así que el plano pasa a A3.
 */
export const PDF_MIN_SCALE_PT_PER_CM = 0.2

/** Tope de ampliación: un local chico no se estira más de 1:11 (evita planos gigantes). */
export const PDF_MAX_SCALE_PT_PER_CM = 2.5

export interface PdfRectPt {
  xPt: number
  yPt: number
  widthPt: number
  heightPt: number
}

export interface PdfPointPt {
  xPt: number
  yPt: number
}

export interface PlanPointCm {
  x: number
  y: number
}

export interface PdfPageLayout {
  format: PdfPageFormat
  /** Tamaño total de la hoja, en pt. */
  widthPt: number
  heightPt: number
  marginPt: number
  /** Rectángulo donde se dibuja el local (ya centrado en el área útil). */
  content: PdfRectPt
  /** Escala aplicada: cm del plano → pt de papel. */
  scalePtPerCm: number
  /** Denominador de la escala impresa: `1:<scaleDenominator>`. */
  scaleDenominator: number
}

/** cm → pt de papel. */
export function cmToPt(cm: number): number {
  return cm * CM_TO_PT
}

function usableArea(size: PdfPageSizePt, marginPt: number): { widthPt: number; heightPt: number } {
  return {
    widthPt: size.widthPt - 2 * marginPt,
    heightPt: size.heightPt - 2 * marginPt - PDF_HEADER_PT - PDF_FOOTER_PT,
  }
}

function fitScale(size: PdfPageSizePt, room: Pick<Room, 'ancho_cm' | 'alto_cm'>, marginPt: number): number {
  const usable = usableArea(size, marginPt)
  return Math.min(usable.widthPt / room.ancho_cm, usable.heightPt / room.alto_cm)
}

/**
 * Elige hoja y escala para el local. A4 horizontal salvo que la escala resultante quede por
 * debajo del mínimo legible; nunca recorta (si ni A3 alcanza el mínimo, igual se dibuja el
 * local completo con la escala que entre).
 */
export function pdfPageLayout(
  room: Pick<Room, 'ancho_cm' | 'alto_cm'>,
  options: { marginPt?: number; forceFormat?: PdfPageFormat } = {},
): PdfPageLayout {
  if (!(room.ancho_cm > 0) || !(room.alto_cm > 0)) {
    throw new Error(`Local sin dimensiones válidas: ${room.ancho_cm} × ${room.alto_cm} cm`)
  }

  const marginPt = options.marginPt ?? PDF_MARGIN_PT
  const format: PdfPageFormat =
    options.forceFormat ?? (fitScale(PDF_PAGE_SIZES_PT.A4, room, marginPt) < PDF_MIN_SCALE_PT_PER_CM ? 'A3' : 'A4')
  const size = PDF_PAGE_SIZES_PT[format]
  const usable = usableArea(size, marginPt)
  const scalePtPerCm = Math.min(fitScale(size, room, marginPt), PDF_MAX_SCALE_PT_PER_CM)
  const widthPt = room.ancho_cm * scalePtPerCm
  const heightPt = room.alto_cm * scalePtPerCm

  return {
    format,
    widthPt: size.widthPt,
    heightPt: size.heightPt,
    marginPt,
    content: {
      xPt: marginPt + (usable.widthPt - widthPt) / 2,
      yPt: marginPt + PDF_HEADER_PT + (usable.heightPt - heightPt) / 2,
      widthPt,
      heightPt,
    },
    scalePtPerCm,
    scaleDenominator: Math.round(CM_TO_PT / scalePtPerCm),
  }
}

/**
 * Las cuatro esquinas del fixture ya rotado, en cm del plano.
 *
 * Es la misma transformación que `FixtureShape`: el grupo se ancla en la esquina del AABB
 * y el rectángulo (`ancho_cm` × `alto_cm`, **sin swap**) gira alrededor del centro del AABB.
 * Para 0/90/180/270 el resultado coincide con el AABB de `effectiveSize`.
 */
export function fixtureOutlineCm(fixture: Fixture): PlanPointCm[] {
  const { w, h } = effectiveSize(fixture)
  const centerX = fixture.x_cm + w / 2
  const centerY = fixture.y_cm + h / 2
  const radians = (fixture.rotacion_deg * Math.PI) / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const halfWidth = fixture.ancho_cm / 2
  const halfHeight = fixture.alto_cm / 2
  const localCorners: Array<[number, number]> = [
    [-halfWidth, -halfHeight],
    [halfWidth, -halfHeight],
    [halfWidth, halfHeight],
    [-halfWidth, halfHeight],
  ]

  return localCorners.map(([dx, dy]) => ({
    x: centerX + dx * cos - dy * sin,
    y: centerY + dx * sin + dy * cos,
  }))
}

/** Esquinas del fixture en pt de página, listas para dibujar. */
export function fixtureOutlinePt(fixture: Fixture, layout: PdfPageLayout): PdfPointPt[] {
  return fixtureOutlineCm(fixture).map((point) => planPointToPage(point, layout))
}

/** Punto en cm del plano → pt de la hoja (origen = esquina del local). */
export function planPointToPage(point: PlanPointCm, layout: PdfPageLayout): PdfPointPt {
  return {
    xPt: layout.content.xPt + point.x * layout.scalePtPerCm,
    yPt: layout.content.yPt + point.y * layout.scalePtPerCm,
  }
}

export type RgbTuple = [number, number, number]

/**
 * Color CSS de la paleta → RGB para jsPDF, aplanando el alfa sobre el fondo (papel).
 * Soporta `#rgb`, `#rrggbb`, `rgb()`, `rgba()`, `hsl()` y `hsla()`, que es todo lo que
 * usa `FIXTURE_PALETTE` / `PLAN_COLORS`. Un color no reconocido es un error de programación
 * (la paleta es nuestra), así que falla en vez de imprimir negro.
 */
export function cssColorToRgb(color: string, background: RgbTuple = [255, 255, 255]): RgbTuple {
  const parsed = parseCssColor(color)
  if (!parsed) throw new Error(`Color no soportado en el export PDF: ${color}`)
  const { rgb, alpha } = parsed
  if (alpha >= 1) return rgb
  return [
    Math.round(rgb[0] * alpha + background[0] * (1 - alpha)),
    Math.round(rgb[1] * alpha + background[1] * (1 - alpha)),
    Math.round(rgb[2] * alpha + background[2] * (1 - alpha)),
  ]
}

function parseCssColor(color: string): { rgb: RgbTuple; alpha: number } | null {
  const value = color.trim().toLowerCase()

  if (value.startsWith('#')) {
    const hex = value.slice(1)
    const expand = (chunk: string) => parseInt(chunk.length === 1 ? chunk + chunk : chunk, 16)
    if (hex.length === 3 || hex.length === 6) {
      const step = hex.length / 3
      return {
        rgb: [expand(hex.slice(0, step)), expand(hex.slice(step, step * 2)), expand(hex.slice(step * 2))],
        alpha: 1,
      }
    }
    return null
  }

  const match = /^(hsla?|rgba?)\(([^)]*)\)$/.exec(value)
  if (!match) return null
  const [, fn, body] = match
  const parts = body
    .split(/[\s,/]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
  if (parts.length < 3) return null

  const alphaPart = parts[3]
  const alphaRaw = alphaPart === undefined ? 1 : parseFloat(alphaPart)
  const alpha = clamp01(alphaPart?.endsWith('%') ? alphaRaw / 100 : alphaRaw)
  if (Number.isNaN(alpha)) return null

  if (fn.startsWith('rgb')) {
    const channel = (part: string) => {
      const numeric = parseFloat(part)
      return Math.round(clamp255(part.endsWith('%') ? (numeric / 100) * 255 : numeric))
    }
    const rgb: RgbTuple = [channel(parts[0]), channel(parts[1]), channel(parts[2])]
    return rgb.some((component) => Number.isNaN(component)) ? null : { rgb, alpha }
  }

  const hue = parseFloat(parts[0])
  const saturation = clamp01(parseFloat(parts[1]) / 100)
  const lightness = clamp01(parseFloat(parts[2]) / 100)
  if ([hue, saturation, lightness].some((component) => Number.isNaN(component))) return null
  return { rgb: hslToRgb(hue, saturation, lightness), alpha }
}

function clamp01(value: number): number {
  if (Number.isNaN(value)) return Number.NaN
  return Math.min(1, Math.max(0, value))
}

function clamp255(value: number): number {
  return Math.min(255, Math.max(0, value))
}

function hslToRgb(hue: number, saturation: number, lightness: number): RgbTuple {
  const h = ((hue % 360) + 360) % 360
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation
  const x = chroma * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = lightness - chroma / 2
  const [r, g, b] =
    h < 60
      ? [chroma, x, 0]
      : h < 120
        ? [x, chroma, 0]
        : h < 180
          ? [0, chroma, x]
          : h < 240
            ? [0, x, chroma]
            : h < 300
              ? [x, 0, chroma]
              : [chroma, 0, x]
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)]
}

export interface FloorPlanPdfPlan {
  /** Nombre del plano; si falta se usa "Plano 2D". */
  nombre?: string
  room: Pick<Room, 'ancho_cm' | 'alto_cm'>
  fixtures: Fixture[]
}

export interface RenderFloorPlanPdfInput {
  plan: FloorPlanPdfPlan
  sucursal: string
  /** Fecha del export; por defecto, hoy. */
  fecha?: string | Date | null
}

/** Autor/creador del PDF (metadatos y leyenda). */
export const PDF_AUTHOR = 'YAHPOS'
export const PDF_CREATOR = 'YAHPOS · editor de planos 2D'

/** Nombre del archivo: `plano-<sucursal>-<YYYYMMDD>.pdf` (mismo helper que el PNG). */
export function floorPlanPdfFileName(input: { sucursal: string; fecha?: string | Date | null }): string {
  return planExportFileName({ sucursal: input.sucursal, fecha: input.fecha, ext: 'pdf' })
}

/**
 * Genera el PDF del plano y lo devuelve como `Blob`.
 *
 * Puro respecto del navegador: no lee el Stage ni el store, recibe el layout ya resuelto
 * (cm). Sin grilla, sin selección, sin handles y sin estado de edición.
 */
export function renderFloorPlanPdf(input: RenderFloorPlanPdfInput): Blob {
  const { plan, sucursal } = input
  const fecha = input.fecha
  const layout = pdfPageLayout(plan.room)
  const planName = plan.nombre?.trim() || 'Plano 2D'
  const fechaLabel = exportDateLabel(fecha)
  const stamp = exportDateStamp(fecha)

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: [layout.widthPt, layout.heightPt],
    compress: true,
  })

  doc.setProperties({
    title: `${sucursal} · ${planName}`,
    subject: `Plano 2D de ${sucursal} · ${fechaLabel}`,
    author: PDF_AUTHOR,
    creator: PDF_CREATOR,
    keywords: ['plano', sucursal, planName, stamp].join(','),
  })

  drawBackground(doc, layout)
  sortForExport(plan.fixtures).forEach((fixture) => drawFixture(doc, fixture, layout))
  drawLegend(doc, { layout, sucursal, planName, fechaLabel })

  return doc.output('blob')
}

/**
 * Orden de dibujo del export: `z_index` ascendente y, a igual z, el orden del array
 * (estable con el índice) para que dos exports del mismo plano sean idénticos.
 */
function sortForExport(fixtures: Fixture[]): Fixture[] {
  return fixtures
    .map((fixture, index) => ({ fixture, index }))
    .sort((a, b) => a.fixture.z_index - b.fixture.z_index || a.index - b.index)
    .map((entry) => entry.fixture)
}

/** Fondo y contorno del local; el papel ya es blanco, así que el relleno es explícito. */
function drawBackground(doc: jsPDF, layout: PdfPageLayout): void {
  const [fillR, fillG, fillB] = cssColorToRgb(PLAN_COLORS.roomFill)
  const [strokeR, strokeG, strokeB] = cssColorToRgb(PLAN_COLORS.roomStroke)
  const { content } = layout

  doc.setFillColor(fillR, fillG, fillB)
  doc.setDrawColor(strokeR, strokeG, strokeB)
  doc.setLineWidth(1)
  doc.setLineDashPattern([], 0)
  doc.rect(content.xPt, content.yPt, content.widthPt, content.heightPt, 'FD')
}

function drawFixture(doc: jsPDF, fixture: Fixture, layout: PdfPageLayout): void {
  const palette = FIXTURE_PALETTE[fixture.tipo] ?? FIXTURE_PALETTE.otro
  const [fillR, fillG, fillB] = cssColorToRgb(palette.fill)
  const [strokeR, strokeG, strokeB] = cssColorToRgb(palette.stroke)
  const outline = fixtureOutlinePt(fixture, layout)
  const first = outline[0]

  doc.setFillColor(fillR, fillG, fillB)
  doc.setDrawColor(strokeR, strokeG, strokeB)
  doc.setLineWidth(1)
  // Igual que el PNG: `otro` se distingue con trazo discontinuo.
  doc.setLineDashPattern(fixture.tipo === 'otro' ? [3, 2] : [], 0)

  doc.moveTo(first.xPt, first.yPt)
  outline.slice(1).forEach((point) => doc.lineTo(point.xPt, point.yPt))
  doc.close()
  doc.fillStroke()
  doc.setLineDashPattern([], 0)

  const size = effectiveSize(fixture)
  const boxWidthPt = size.w * layout.scalePtPerCm
  const boxHeightPt = size.h * layout.scalePtPerCm
  const centerPt = planPointToPage({ x: fixture.x_cm + size.w / 2, y: fixture.y_cm + size.h / 2 }, layout)

  // Mismo umbral que `FixtureShape` (46 × 18 px ≈ 30 × 12 pt): si no cabe la etiqueta no
  // se imprime texto ilegible encima del fixture.
  if (boxWidthPt < 30 || boxHeightPt < 12) return

  const [labelR, labelG, labelB] = cssColorToRgb(palette.label)
  const label = fixtureLabel(fixture, FIXTURE_CATALOG[fixture.tipo]?.etiqueta ?? fixture.tipo)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(6)
  doc.setTextColor(labelR, labelG, labelB)
  doc.text(truncateToWidth(doc, label, boxWidthPt - 4), centerPt.xPt, centerPt.yPt, {
    align: 'center',
    baseline: 'middle',
  })
}

/**
 * Recorta con puntos suspensivos en vez de envolver: una etiqueta de dos líneas dentro de
 * un fixture de 30 pt se sale de la figura. Mide con la fuente ya seteada en el documento.
 */
function truncateToWidth(doc: jsPDF, text: string, maxWidthPt: number): string {
  if (maxWidthPt <= 0 || doc.getTextWidth(text) <= maxWidthPt) return text
  let candidate = text
  while (candidate.length > 1 && doc.getTextWidth(`${candidate}...`) > maxWidthPt) {
    candidate = candidate.slice(0, -1)
  }
  return `${candidate.trimEnd()}...`
}

interface LegendInput {
  layout: PdfPageLayout
  sucursal: string
  planName: string
  fechaLabel: string
}

/** Cabecera (sucursal + plano) y pie (fecha, escala, autor) del impreso. */
function drawLegend(doc: jsPDF, { layout, sucursal, planName, fechaLabel }: LegendInput): void {
  const [mutedR, mutedG, mutedB] = cssColorToRgb(PLAN_COLORS.muted)
  const [labelR, labelG, labelB] = cssColorToRgb(PLAN_COLORS.label)
  const left = layout.marginPt
  const right = layout.widthPt - layout.marginPt
  const headerBaseline = layout.marginPt + 14
  const footerBaseline = layout.heightPt - layout.marginPt - 10

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(labelR, labelG, labelB)
  const sucursalLabel = truncateToWidth(doc, sucursal, (right - left) * 0.55)
  doc.text(sucursalLabel, left, headerBaseline)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(mutedR, mutedG, mutedB)
  // El nombre del plano se alinea a la derecha y nunca pisa a la sucursal.
  const planMaxWidth = right - left - doc.getTextWidth(sucursalLabel) - 24
  doc.text(truncateToWidth(doc, planName, planMaxWidth), right, headerBaseline, { align: 'right' })

  doc.setFontSize(7)
  doc.text('PLANO 2D · documento generado desde el editor', left, headerBaseline + 13)

  doc.setDrawColor(mutedR, mutedG, mutedB)
  doc.setLineWidth(0.5)
  doc.setLineDashPattern([], 0)
  doc.line(left, layout.marginPt + PDF_HEADER_PT - 8, right, layout.marginPt + PDF_HEADER_PT - 8)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(labelR, labelG, labelB)
  doc.text(`Fecha: ${fechaLabel}`, left, footerBaseline)

  doc.setFontSize(8)
  doc.setTextColor(mutedR, mutedG, mutedB)
  doc.text(`Escala 1:${layout.scaleDenominator} · Hoja ${layout.format} horizontal`, left, footerBaseline + 11)
  const roomWidthM = layout.content.widthPt / layout.scalePtPerCm / 100
  const roomHeightM = layout.content.heightPt / layout.scalePtPerCm / 100
  doc.text(`Local ${roomWidthM.toFixed(2)} × ${roomHeightM.toFixed(2)} m`, right, footerBaseline + 11, {
    align: 'right',
  })
  doc.text(`${PDF_AUTHOR} · ${layout.format}`, right, footerBaseline, { align: 'right' })
}
