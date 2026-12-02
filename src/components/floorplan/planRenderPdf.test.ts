/**
 * Tests del export **PDF** del plano 2D (decisión D-05, Fase B).
 *
 * Cubren lo que el contrato exigía del generador: dimensiones de hoja (A4 horizontal por
 * defecto, A3 cuando el plano no entra legible), conversión cm→pt, metadatos/leyenda del
 * impreso y la garantía de que la ruta de export **no** dibuja grilla ni selección.
 *
 * El PDF se genera de verdad con jsPDF y se inspecciona byte a byte: la Info dict se lee
 * en latin1 (jsPDF no la comprime) y los content streams se inflan con `zlib`. Así los
 * tests no dependen de un visor, no tocan red y no necesitan canvas: el dibujo es vectorial.
 *
 * Ojo con jsdom: `Blob` no implementa `arrayBuffer()`, se lee con `FileReader`.
 */
import { TextDecoder, TextEncoder } from 'node:util'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'

// jsPDF 4 arrastra `iobuffer`/`fast-png`, que asumen TextEncoder; jsdom no lo expone.
if (typeof globalThis.TextEncoder === 'undefined') {
  Object.assign(globalThis, { TextEncoder, TextDecoder })
}

// Las capas de edición se mockean para poder afirmar que el export no las invoca (§6.6).
jest.mock('./GridLayer', () => ({ GridLayer: jest.fn(() => null) }))
jest.mock('./SelectionFrame', () => ({ SelectionFrame: jest.fn(() => null) }))

import { GridLayer } from './GridLayer'
import { SelectionFrame } from './SelectionFrame'
import { PLAN_COLORS } from './planRender'
import {
  CM_TO_PT,
  PDF_AUTHOR,
  PDF_CREATOR,
  PDF_MARGIN_PT,
  PDF_PAGE_SIZES_PT,
  cmToPt,
  cssColorToRgb,
  floorPlanPdfFileName,
  pdfPageLayout,
  renderFloorPlanPdf,
  type PdfPageLayout,
  type RenderFloorPlanPdfInput,
} from './planRenderPdf'
import type { Fixture, Room } from '@/lib/floorplan'

/** Ids fijos y válidos como UUID: el layout real los exige y el test debe ser determinista. */
const IDS = {
  gondola: '6f1c2a9e-3b7d-4c5a-9e21-8d4f0b6a1c33',
  caja: 'b2e8d4f1-7a3c-4e9b-8c15-2f6a9d0e4b77',
  otro: 'c9a4e6b2-1f8d-4b3a-a7c6-5e0d2b9f8a11',
} as const

/** Local "chico": entra en A4 con escala legible. */
const ROOM_SMALL: Room = { ancho_cm: 800, alto_cm: 600 }
/** Local grande: en A4 la escala caería bajo el mínimo legible (0,2 pt/cm) → A3. */
const ROOM_LARGE: Room = { ancho_cm: 5_000, alto_cm: 3_000 }
/** Frontera del umbral, verificada desde ambos lados. */
const ROOM_BORDER_A4: Room = { ancho_cm: 3_849, alto_cm: 2_266 }
const ROOM_BORDER_A3: Room = { ancho_cm: 3_850, alto_cm: 2_267 }

const FECHA = '2026-12-01'

function fixture(overrides: Partial<Fixture> = {}): Fixture {
  return {
    id: IDS.gondola,
    tipo: 'gondola',
    x_cm: 100,
    y_cm: 100,
    ancho_cm: 200,
    alto_cm: 60,
    rotacion_deg: 0,
    z_index: 0,
    metadata: { codigo: 'G-01' },
    ...overrides,
  }
}

function planInput(overrides: Partial<RenderFloorPlanPdfInput> = {}): RenderFloorPlanPdfInput {
  return {
    plan: { nombre: 'Plano Principal', room: ROOM_SMALL, fixtures: [fixture()] },
    sucursal: 'Providencia',
    fecha: FECHA,
    ...overrides,
  }
}

/** jsdom no implementa `Blob#arrayBuffer()`: se lee con `FileReader`. */
function readBlob(blob: Blob): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(Buffer.from(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error ?? new Error('FileReader falló'))
    reader.readAsArrayBuffer(blob)
  })
}

interface GeneratedPdf {
  blob: Blob
  bytes: Buffer
  raw: string
  /** Content streams concatenados y descomprimidos. */
  content: string
  layout: PdfPageLayout
}

async function generatePdf(input: RenderFloorPlanPdfInput = planInput()): Promise<GeneratedPdf> {
  const blob = renderFloorPlanPdf(input)
  const bytes = await readBlob(blob)
  const raw = bytes.toString('latin1')
  return { blob, bytes, raw, content: inflateContentStreams(raw), layout: pdfPageLayout(input.plan.room) }
}

function inflateContentStreams(raw: string): string {
  return [...raw.matchAll(/stream\r?\n([\s\S]*?)endstream/g)]
    .map((match) => {
      const data = match[1].replace(/\r?\n$/, '')
      try {
        return inflateSync(Buffer.from(data, 'latin1')).toString('latin1')
      } catch {
        return data
      }
    })
    .join('\n')
}

/** Lee un campo de texto de la Info dict (`/Title (...)`) sin descomprimir nada. */
function infoField(raw: string, field: string): string | undefined {
  return new RegExp(`/${field}\\s*\\(([^)]*)\\)`).exec(raw)?.[1]
}

/** Operadores de color no gris (`r g b rg` / `r g b RG`) del content stream, en 0–1. */
function colorOps(content: string): Array<{ rgb: [number, number, number]; stroke: boolean }> {
  return [...content.matchAll(/(\d*\.?\d+)\s+(\d*\.?\d+)\s+(\d*\.?\d+)\s+(rg|RG)\b/g)].map((match) => ({
    rgb: [Number(match[1]), Number(match[2]), Number(match[3])],
    stroke: match[4] === 'RG',
  }))
}

function countOps(content: string, pattern: RegExp): number {
  return (content.match(pattern) ?? []).length
}

/** Compara un color del stream (0–1) con uno de la paleta (0–255) con la precisión del PDF. */
function isSameColor(rgb: [number, number, number], palette: readonly [number, number, number]): boolean {
  return rgb.every((channel, index) => Math.abs(channel - palette[index] / 255) <= 0.02)
}

describe('escala cm → pt', () => {
  it('usa la constante PostScript exacta (1 cm = 72/2.54 pt)', () => {
    expect(CM_TO_PT).toBeCloseTo(72 / 2.54, 4)
    expect(CM_TO_PT).toBeCloseTo(28.3465, 4)
  })

  it('convierte valores conocidos', () => {
    expect(cmToPt(1)).toBeCloseTo(28.3465, 4)
    expect(cmToPt(100)).toBeCloseTo(2834.65, 2)
    expect(cmToPt(21)).toBeCloseTo(595.2765, 3) // 21 cm = ancho de A4
    expect(cmToPt(29.7)).toBeCloseTo(841.89105, 3) // 29,7 cm = alto de A4, horizontal
    expect(cmToPt(2.54)).toBeCloseTo(72, 2) // 1 pulgada
    expect(cmToPt(0)).toBe(0)
  })

  it('es lineal y creciente', () => {
    const doble = cmToPt(50)
    expect(cmToPt(100)).toBeCloseTo(doble * 2, 6)
    expect(cmToPt(30)).toBeGreaterThan(cmToPt(20))
  })

  it('el layout aplica la escala al local sin deformarlo', () => {
    const layout = pdfPageLayout({ ancho_cm: 1_000, alto_cm: 500 })
    expect(layout.content.widthPt).toBeCloseTo(1_000 * layout.scalePtPerCm, 6)
    expect(layout.content.heightPt).toBeCloseTo(500 * layout.scalePtPerCm, 6)
    // Local más ancho que alto en hoja horizontal: manda el ancho útil.
    expect(layout.content.widthPt).toBeCloseTo(PDF_PAGE_SIZES_PT.A4.widthPt - 2 * PDF_MARGIN_PT, 6)
    expect(layout.content.heightPt).toBeLessThan(PDF_PAGE_SIZES_PT.A4.heightPt)
  })

  it('la escala impresa se deriva de cm→pt (1:N)', () => {
    const layout = pdfPageLayout(ROOM_SMALL)
    expect(layout.scaleDenominator).toBe(Math.round(CM_TO_PT / layout.scalePtPerCm))
    expect(layout.scaleDenominator).toBeGreaterThan(1)
  })
})

describe('dimensiones de hoja', () => {
  it('un plano chico usa A4 horizontal por defecto', () => {
    const layout = pdfPageLayout(ROOM_SMALL)
    expect(layout.format).toBe('A4')
    expect(layout.widthPt).toBeCloseTo(841.89, 2)
    expect(layout.heightPt).toBeCloseTo(595.28, 2)
    expect(layout.widthPt).toBeGreaterThan(layout.heightPt) // horizontal
  })

  it('un plano grande que no entra legible en A4 usa A3 horizontal', () => {
    const layout = pdfPageLayout(ROOM_LARGE)
    expect(layout.format).toBe('A3')
    expect(layout.widthPt).toBeCloseTo(1_190.55, 2)
    expect(layout.heightPt).toBeCloseTo(841.89, 2)
    expect(layout.widthPt).toBeGreaterThan(layout.heightPt)
    // En A3 la escala vuelve a ser legible; en A4 habría quedado bajo el mínimo.
    expect(layout.scalePtPerCm).toBeGreaterThan(pdfPageLayout(ROOM_LARGE, { forceFormat: 'A4' }).scalePtPerCm)
  })

  it('el umbral A4 → A3 está en 0,2 pt/cm', () => {
    expect(pdfPageLayout(ROOM_BORDER_A4).format).toBe('A4')
    expect(pdfPageLayout(ROOM_BORDER_A3).format).toBe('A3')
    expect(pdfPageLayout(ROOM_BORDER_A4).scalePtPerCm).toBeGreaterThanOrEqual(0.2)
    expect(pdfPageLayout(ROOM_BORDER_A3, { forceFormat: 'A4' }).scalePtPerCm).toBeLessThan(0.2)
  })

  it('el local nunca se recorta: el contenido cabe en el área útil', () => {
    for (const room of [ROOM_SMALL, ROOM_LARGE, ROOM_BORDER_A3, { ancho_cm: 100, alto_cm: 10_000 }]) {
      const layout = pdfPageLayout(room)
      const usableWidth = layout.widthPt - 2 * layout.marginPt
      const usableHeight = layout.heightPt - 2 * layout.marginPt - 40 - 30
      expect(layout.content.widthPt).toBeLessThanOrEqual(usableWidth + 1e-9)
      expect(layout.content.heightPt).toBeLessThanOrEqual(usableHeight + 1e-9)
      expect(layout.content.xPt).toBeGreaterThanOrEqual(layout.marginPt - 1e-9)
      expect(layout.content.yPt).toBeGreaterThanOrEqual(layout.marginPt - 1e-9)
      expect(layout.content.xPt + layout.content.widthPt).toBeLessThanOrEqual(layout.widthPt - layout.marginPt + 1e-9)
    }
  })

  it('el PDF generado declara el MediaBox de A4 horizontal', async () => {
    const { raw, layout } = await generatePdf()
    expect(layout.format).toBe('A4')
    const mediaBox = /\/MediaBox\s*\[([^\]]+)\]/.exec(raw)?.[1].trim().split(/\s+/).map(Number)
    expect(mediaBox).toHaveLength(4)
    const [, , width, height] = mediaBox as [number, number, number, number]
    expect(width).toBeCloseTo(PDF_PAGE_SIZES_PT.A4.widthPt, 1)
    expect(height).toBeCloseTo(PDF_PAGE_SIZES_PT.A4.heightPt, 1)
    expect(width).toBeGreaterThan(height)
  })

  it('el PDF de un plano grande declara el MediaBox de A3 horizontal', async () => {
    const { raw } = await generatePdf(planInput({ plan: { nombre: 'Sala grande', room: ROOM_LARGE, fixtures: [] } }))
    const mediaBox = /\/MediaBox\s*\[([^\]]+)\]/.exec(raw)?.[1].trim().split(/\s+/).map(Number)
    const [, , width, height] = mediaBox as [number, number, number, number]
    expect(width).toBeCloseTo(PDF_PAGE_SIZES_PT.A3.widthPt, 1)
    expect(height).toBeCloseTo(PDF_PAGE_SIZES_PT.A3.heightPt, 1)
    expect(width).toBeGreaterThan(height)
  })

  it('un solo PDF por exportación', async () => {
    const { raw } = await generatePdf()
    expect(raw.startsWith('%PDF-')).toBe(true)
    expect(raw.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(countOps(raw, /\/Type\s*\/Page[^s]/g)).toBe(1)
  })
})

describe('metadatos del PDF', () => {
  it('título con sucursal y nombre del plano', async () => {
    const { raw } = await generatePdf()
    expect(infoField(raw, 'Title')).toBe('Providencia · Plano Principal')
  })

  it('asunto con plano, sucursal y fecha', async () => {
    const { raw } = await generatePdf()
    const subject = infoField(raw, 'Subject') ?? ''
    expect(subject).toContain('Plano 2D')
    expect(subject).toContain('Providencia')
    expect(subject).toContain('01-12-2026')
  })

  it('autor/creador del proyecto y CreationDate válida', async () => {
    const { raw } = await generatePdf()
    expect(infoField(raw, 'Author')).toBe(PDF_AUTHOR)
    expect(infoField(raw, 'Creator')).toBe(PDF_CREATOR)
    expect(infoField(raw, 'CreationDate')).toMatch(/^D:\d{14}/)
  })

  it('keywords identifican el plano exportado', async () => {
    const { raw } = await generatePdf()
    const keywords = infoField(raw, 'Keywords') ?? ''
    expect(keywords).toContain('plano')
    expect(keywords).toContain('Providencia')
    expect(keywords).toContain('20261201')
  })

  it('la leyenda impresa lleva sucursal, plano y fecha', async () => {
    const { content, layout } = await generatePdf()
    expect(content).toContain('(Providencia) Tj')
    expect(content).toContain('(Plano Principal) Tj')
    expect(content).toContain('(Fecha: 01-12-2026) Tj')
    expect(content).toContain(`Hoja ${layout.format} horizontal`)
    expect(content).toContain(`Escala 1:${layout.scaleDenominator}`)
    expect(content).toContain(PDF_AUTHOR)
  })

  it('sin nombre de plano usa "Plano 2D"', async () => {
    const { raw, content } = await generatePdf(planInput({ plan: { room: ROOM_SMALL, fixtures: [] } }))
    expect(infoField(raw, 'Title')).toBe('Providencia · Plano 2D')
    expect(content).toContain('(Plano 2D) Tj')
  })

  it('la fecha del nombre de archivo es determinista y sin acentos', () => {
    expect(floorPlanPdfFileName({ sucursal: 'Providencia', fecha: FECHA })).toBe('plano-providencia-20261201.pdf')
    expect(floorPlanPdfFileName({ sucursal: 'Plaza Ñuñoa', fecha: FECHA })).toBe('plano-plaza-nunoa-20261201.pdf')
    expect(floorPlanPdfFileName({ sucursal: '  ', fecha: FECHA })).toBe('plano-sucursal-20261201.pdf')
  })

  it('una fecha suelta se interpreta en hora local, sin corrimiento UTC', async () => {
    const { raw, content } = await generatePdf(planInput({ fecha: '2026-12-01' }))
    expect(infoField(raw, 'Subject')).toContain('01-12-2026')
    expect(content).toContain('(Fecha: 01-12-2026) Tj')
    // Con `new Date('2026-12-01')` (medianoche UTC) en Chile saldría 30-11-2026.
    expect(content).not.toContain('30-11-2026')
  })

  it('acepta un Date como fecha del export', async () => {
    const { content } = await generatePdf(planInput({ fecha: new Date(2026, 11, 1, 15, 30) }))
    expect(content).toContain('(Fecha: 01-12-2026) Tj')
  })
})

describe('el export no incluye grilla ni selección', () => {
  it('el módulo de export no importa las capas de edición ni usa sus colores', () => {
    const dir = __dirname
    const exportSources = readdirSync(dir)
      .filter((name) => /^planRender.*\.ts$/.test(name) && !name.endsWith('.test.ts'))
      .map((name) => ({ name, source: readFileSync(join(dir, name), 'utf8') }))
      .filter(({ source }) => source.includes('renderFloorPlanPdf'))

    expect(exportSources.length).toBeGreaterThan(0)
    for (const { name, source } of exportSources) {
      expect({ name, hasGridLayer: source.includes('GridLayer') }).toEqual({ name, hasGridLayer: false })
      expect({ name, hasSelectionFrame: source.includes('SelectionFrame') }).toEqual({ name, hasSelectionFrame: false })
      for (const key of ['gridMinor', 'gridMajor', 'selection', 'selectionFill', 'handleFill', 'handleStroke']) {
        expect({ name, key, used: source.includes(key) }).toEqual({ name, key, used: false })
      }
    }
  })

  it('las capas de grilla y selección nunca se renderizan al exportar', async () => {
    await generatePdf()
    expect(GridLayer).not.toHaveBeenCalled()
    expect(SelectionFrame).not.toHaveBeenCalled()
  })

  it('solo se pinta el local y los fixtures (una figura por elemento)', async () => {
    const fixtures = [
      fixture({ id: IDS.gondola, x_cm: 100, y_cm: 100 }),
      fixture({ id: IDS.caja, tipo: 'caja', x_cm: 400, y_cm: 100, z_index: 1, metadata: { codigo: 'C-01' } }),
      fixture({ id: IDS.otro, tipo: 'otro', x_cm: 100, y_cm: 300, z_index: 2, metadata: { etiqueta: 'Bodega' } }),
    ]
    const { content } = await generatePdf(planInput({ plan: { nombre: 'Plano Principal', room: ROOM_SMALL, fixtures } }))

    // 1 rectángulo = local. Ninguna grilla (serían decenas de `re`/`m`).
    expect(countOps(content, /[-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+ re\n/g)).toBe(1)
    // `m` (moveto): uno por polígono de fixture + la línea de la cabecera.
    expect(countOps(content, /^[-\d.]+ [-\d.]+ m$/gm)).toBe(fixtures.length + 1)
    // `l` (lineto): 3 por polígono + 1 de la línea de cabecera. La grilla habría sumado ~140.
    expect(countOps(content, /^[-\d.]+ [-\d.]+ l$/gm)).toBe(fixtures.length * 3 + 1)
  })

  it('no usa los colores de grilla, selección ni handles', async () => {
    const { content } = await generatePdf()
    const used = colorOps(content)
    expect(used.length).toBeGreaterThan(0)

    const forbidden = {
      gridMinor: cssColorToRgb(PLAN_COLORS.gridMinor),
      gridMajor: cssColorToRgb(PLAN_COLORS.gridMajor),
      selection: cssColorToRgb(PLAN_COLORS.selection),
      selectionFill: cssColorToRgb(PLAN_COLORS.selectionFill),
      handleFill: cssColorToRgb(PLAN_COLORS.handleFill),
      handleStroke: cssColorToRgb(PLAN_COLORS.handleStroke),
    } as const

    for (const [name, palette] of Object.entries(forbidden)) {
      const hits = used.filter((op) => isSameColor(op.rgb, palette))
      expect({ name, hits: hits.length }).toEqual({ name, hits: 0 })
    }
  })

  it('no hay trazos discontinuos salvo el fixture "otro"', async () => {
    const sinOtro = await generatePdf(planInput())
    expect(sinOtro.content.match(/\[[^\]]*\] [\d.]+ d/g)?.filter((op) => !/^\[\]/.test(op)) ?? []).toHaveLength(0)

    const conOtro = await generatePdf(
      planInput({
        plan: {
          nombre: 'Plano Principal',
          room: ROOM_SMALL,
          fixtures: [fixture(), fixture({ id: IDS.otro, tipo: 'otro', x_cm: 400, z_index: 1, metadata: { etiqueta: 'Bodega' } })],
        },
      }),
    )
    const discontinuos = conOtro.content.match(/\[[^\]]*\] [\d.]+ d/g)?.filter((op) => !/^\[\]/.test(op)) ?? []
    expect(discontinuos).toHaveLength(1)
    expect(discontinuos[0]).toMatch(/^\[3(\.\d*)? 2(\.\d*)?\]/)
  })
})

describe('determinismo del export', () => {
  it('el mismo plano produce el mismo dibujo', async () => {
    const a = await generatePdf()
    const b = await generatePdf()
    expect(b.content).toBe(a.content)
  })

  it('el orden del array de fixtures no cambia el dibujo (manda z_index)', async () => {
    const primero = fixture({ id: IDS.gondola, z_index: 0 })
    const segundo = fixture({ id: IDS.caja, tipo: 'caja', x_cm: 400, z_index: 1, metadata: { codigo: 'C-01' } })
    const directo = await generatePdf(planInput({ plan: { nombre: 'Plano Principal', room: ROOM_SMALL, fixtures: [primero, segundo] } }))
    const invertido = await generatePdf(planInput({ plan: { nombre: 'Plano Principal', room: ROOM_SMALL, fixtures: [segundo, primero] } }))
    expect(invertido.content).toBe(directo.content)
  })

  it('un plano sin fixtures sigue siendo un PDF válido con leyenda', async () => {
    const { raw, content } = await generatePdf(planInput({ plan: { nombre: 'Vacío', room: ROOM_SMALL, fixtures: [] } }))
    expect(raw.startsWith('%PDF-')).toBe(true)
    expect(countOps(content, /[-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+ re\n/g)).toBe(1)
    expect(content).toContain('(Providencia) Tj')
  })

  it('devuelve un Blob de tipo application/pdf', async () => {
    const { blob } = await generatePdf()
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBeGreaterThan(1_000)
  })
})
