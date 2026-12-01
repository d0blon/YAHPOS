/**
 * Conversión cm ↔ px y paleta de render del plano.
 *
 * El estado guarda **solo centímetros**; este módulo es el único lugar donde aparece
 * `cm * zoom`. Konva no puede consumir clases de Tailwind, así que la paleta vive acá
 * como constantes y no como hex sueltos en el JSX (§6.7).
 *
 * Paleta (desvío consciente de §2.7, que pide ámbar/celeste/violeta/turquesa): el
 * frontend prohíbe `sky-*`/`cyan-*`/`violet-*` y reserva `amber` para advertencias, así
 * que se usan familias distinguibles que no compiten con los estados semánticos.
 * `red` queda reservado exclusivamente a la edición inválida.
 */
import { effectiveSize, type Fixture } from '@/lib/floorplan'

export interface FixturePalette {
  fill: string
  stroke: string
  /** Color del texto de la etiqueta sobre el relleno claro. */
  label: string
}

/** Relleno translúcido para que la grilla se lea a través del fixture. */
export const FIXTURE_PALETTE: Record<Fixture['tipo'], FixturePalette> = {
  gondola: { fill: 'hsla(275, 90%, 48%, 0.18)', stroke: 'hsl(275, 90%, 40%)', label: 'hsl(275, 80%, 22%)' },
  refrigerador: { fill: 'hsla(174, 65%, 32%, 0.18)', stroke: 'hsl(174, 70%, 25%)', label: 'hsl(174, 80%, 16%)' },
  caja: { fill: 'hsla(310, 85%, 42%, 0.16)', stroke: 'hsl(310, 85%, 34%)', label: 'hsl(310, 70%, 22%)' },
  estante: { fill: 'hsla(28, 60%, 45%, 0.16)', stroke: 'hsl(28, 65%, 36%)', label: 'hsl(28, 65%, 22%)' },
  isla: { fill: 'hsla(210, 18%, 42%, 0.16)', stroke: 'hsl(210, 20%, 32%)', label: 'hsl(210, 25%, 20%)' },
  otro: { fill: 'hsla(220, 8%, 55%, 0.14)', stroke: 'hsl(220, 10%, 42%)', label: 'hsl(220, 12%, 28%)' },
}

export const PLAN_COLORS = {
  roomFill: '#ffffff',
  roomStroke: 'hsl(215, 20%, 55%)',
  roomShadow: 'rgba(15, 23, 42, 0.35)',
  gridMinor: 'hsl(214, 28%, 91%)',
  gridMajor: 'hsl(214, 20%, 80%)',
  ruler: 'hsl(215, 16%, 45%)',
  rulerText: 'hsl(215, 16%, 38%)',
  selection: 'hsl(275, 100%, 45%)',
  selectionFill: 'hsla(275, 100%, 45%, 0.06)',
  handleFill: '#ffffff',
  handleStroke: 'hsl(275, 100%, 40%)',
  invalid: 'hsl(0, 78%, 50%)',
  invalidFill: 'hsla(0, 78%, 50%, 0.16)',
  label: 'hsl(215, 25%, 22%)',
  muted: 'hsl(215, 14%, 45%)',
} as const

/** MIME propio del drag & drop del catálogo: identifica el tipo de fixture soltado. */
export const FIXTURE_DND_MIME = 'application/x-yahpos-fixture'

/** cm → px de canvas. Única conversión de la capa de render. */
export function cmToPx(cm: number, zoom: number): number {
  return cm * zoom
}

/** px de canvas → cm. Solo para eventos; nunca se guarda. */
export function pxToCm(px: number, zoom: number): number {
  return zoom === 0 ? 0 : px / zoom
}

/** AABB del fixture ya rotado, en px. */
export function aabbPx(fixture: Fixture, zoom: number) {
  const { w, h } = effectiveSize(fixture)
  return {
    x: cmToPx(fixture.x_cm, zoom),
    y: cmToPx(fixture.y_cm, zoom),
    w: cmToPx(w, zoom),
    h: cmToPx(h, zoom),
    wCmLl: w,
    hCmLl: h,
  }
}

/** Etiqueta visible: `metadata.codigo` si existe, si no la del catálogo. */
export function fixtureLabel(fixture: Fixture, catalogLabel: string): string {
  const codigo = fixture.metadata?.codigo
  if (typeof codigo === 'string' && codigo.trim().length > 0) return codigo
  const etiqueta = fixture.metadata?.etiqueta
  if (typeof etiqueta === 'string' && etiqueta.trim().length > 0) return etiqueta
  return catalogLabel
}

/** Escala legible para la barra de estado: "1 m = 84 px". */
export function formatScale(zoom: number): string {
  return `1 m = ${Math.round(cmToPx(100, zoom))} px`
}

/**
 * Barra de escala: elige la longitud "redonda" (cm) cuyo ancho en pantalla queda entre
 * 40 y 160 px, para que el indicador se lea sin importar el zoom.
 */
export function scaleBarFor(zoom: number): { cm: number; px: number; label: string } {
  const candidates = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000]
  const cm = candidates.find((value) => cmToPx(value, zoom) >= 40 && cmToPx(value, zoom) <= 160) ?? 1000
  const px = cmToPx(cm, zoom)
  const label = cm >= 100 ? `${cm / 100} m` : `${cm} cm`
  return { cm, px, label }
}

/**
 * Slug del nombre de sucursal para los archivos exportados: sin acentos, en minúsculas
 * y con guiones. Es el mismo criterio que usaba el export PNG (`plano-<sucursal>-<fecha>`),
 * ahora en un solo lugar para que PNG y PDF no puedan divergir.
 */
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

/**
 * Fecha de exportación. Acepta `Date` o ISO; una fecha suelta (`YYYY-MM-DD`) se interpreta
 * en hora local a propósito: `new Date('2026-12-01')` es medianoche UTC y en Chile caería
 * el día anterior. Sin fecha (o inválida) usa el reloj del navegador.
 */
export function resolveExportDate(fecha?: string | Date | null): Date {
  if (fecha instanceof Date && !Number.isNaN(fecha.getTime())) return fecha
  if (typeof fecha === 'string') {
    const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha.trim())
    const parsed = plain
      ? new Date(Number(plain[1]), Number(plain[2]) - 1, Number(plain[3]))
      : new Date(fecha)
    if (!Number.isNaN(parsed.getTime())) return parsed
  }
  return new Date()
}

/** Sello `YYYYMMDD` en hora local, como en el nombre del PNG. */
export function exportDateStamp(fecha?: string | Date | null): string {
  const date = resolveExportDate(fecha)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`
}

/** Fecha legible para la leyenda del export: `dd-mm-yyyy`. */
export function exportDateLabel(fecha?: string | Date | null): string {
  const date = resolveExportDate(fecha)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}`
}

/** Nombre de archivo único para ambos exports: `plano-<sucursal>-<YYYYMMDD>.<ext>`. */
export function planExportFileName(input: { sucursal: string; fecha?: string | Date | null; ext: string }): string {
  return `plano-${slugifyBranch(input.sucursal)}-${exportDateStamp(input.fecha)}.${input.ext}`
}
