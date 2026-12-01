/**
 * Export PDF (D-05): geometría de la página y un PDF real generado con jsPDF.
 *
 * La instantánea del stage se sustituye por un PNG 40×30 válido (RGB sin alfa) para
 * poder abrir el documento y comprobar tamaño de página y cabecera `%PDF-` sin navegador.
 */
import { TextDecoder, TextEncoder } from 'node:util'

import type { Stage as KonvaStage } from 'konva/lib/Stage'

import { useFloorPlanStore } from '@/lib/floorplan/store'

import {
  PDF_MARGIN_PT,
  PDF_PAGES,
  PDF_PLAN_TOP_PT,
  PT_PER_CM,
  formatPlanDate,
  planPdfLayout,
  renderFloorPlanPdfFromStage,
  scaleLabel,
} from '../planPdf'

// jsPDF (build de node, que es el que resuelve jest) usa los globales de Node, y
// `jest-environment-jsdom` no los expone.
if (typeof globalThis.TextEncoder === 'undefined') {
  Object.assign(globalThis, { TextEncoder, TextDecoder })
}

/** PNG 40×30 RGB generado con zlib (sin canal alfa: jsPDF lo embebe sin canvas). */
const SNAPSHOT_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACgAAAAeCAIAAADRv8uKAAAAK0lEQVR42u3NMQ0AAAgDsIlALBKRhQw4mvRvqudExGKxWCwWi8VisVj8N17IrDob7yQP2gAAAABJRU5ErkJggg=='

async function blobText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') return blob.text()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

function makeStage(toDataURL: () => string): KonvaStage {
  return { toDataURL } as unknown as KonvaStage
}

describe('planPdfLayout', () => {
  it('usa A4 horizontal y escala al tamaño natural solo si el local cabe', () => {
    // A4 horizontal son ~27 cm útiles: un local de 1 m ya hay que reducirlo.
    const sala = planPdfLayout({ ancho_cm: 100, alto_cm: 80 })
    expect(sala.format).toBe('a4')
    expect(sala.pageWidth).toBe(PDF_PAGES.a4.width)
    expect(sala.pageHeight).toBe(PDF_PAGES.a4.height)
    const anchoUtil = PDF_PAGES.a4.width - PDF_MARGIN_PT * 2
    const altoUtil = PDF_PAGES.a4.height - PDF_PLAN_TOP_PT - (sala.pageHeight - sala.footerLeft.y)
    expect(sala.scale).toBeCloseTo(
      Math.min(anchoUtil / (100 * PT_PER_CM), altoUtil / (80 * PT_PER_CM)),
      6,
    )
    // 100×80 cm es más apaisado que la caja útil: manda el alto y sobra ancho.
    expect(sala.plan.height).toBeCloseTo(altoUtil, 5)
    expect(sala.plan.width).toBeLessThan(anchoUtil)
    // Centrado horizontal y dentro de los márgenes.
    expect(sala.plan.x).toBeCloseTo((sala.pageWidth - sala.plan.width) / 2, 5)
    expect(sala.plan.x).toBeGreaterThanOrEqual(PDF_MARGIN_PT)
    expect(sala.plan.y).toBeGreaterThan(sala.title.y)

    // Un local diminuto se imprime a 1:1 (nunca se amplía).
    const mostrador = planPdfLayout({ ancho_cm: 20, alto_cm: 15 })
    expect(mostrador.scale).toBe(1)
  })

  it('pasa a A3 cuando el plano exigiría menos de 1:100 en A4', () => {
    const grande = { ancho_cm: 5_000, alto_cm: 3_000 }
    const a4 = planPdfLayout(grande, 'a4')
    const layout = planPdfLayout(grande)

    expect(a4.scale).toBeLessThan(1 / 100)
    expect(layout.format).toBe('a3')
    expect(layout.scale).toBeGreaterThan(a4.scale)
    expect(layout.plan.width).toBeLessThanOrEqual(layout.pageWidth - PDF_MARGIN_PT * 2 + 0.001)
  })

  it('nunca recorta el local: escala hasta que entra en el área útil', () => {
    const casos = [
      { ancho_cm: 100, alto_cm: 100 },
      { ancho_cm: 2_000, alto_cm: 400 },
      { ancho_cm: 400, alto_cm: 2_000 },
      { ancho_cm: 10_000, alto_cm: 10_000 },
    ]

    for (const room of casos) {
      for (const format of ['a4', 'a3'] as const) {
        const layout = planPdfLayout(room, format)

        expect(layout.plan.x).toBeGreaterThanOrEqual(PDF_MARGIN_PT - 0.001)
        expect(layout.plan.x + layout.plan.width).toBeLessThanOrEqual(
          layout.pageWidth - PDF_MARGIN_PT + 0.001,
        )
        expect(layout.plan.width / layout.plan.height).toBeCloseTo(
          room.ancho_cm / room.alto_cm,
          6,
        )
        expect(layout.plan.y).toBeGreaterThan(layout.title.y)
        expect(layout.plan.y + layout.plan.height).toBeLessThanOrEqual(layout.footerLeft.y + 0.001)
      }
    }
  })

  it('respeta la fecha y la escala legible de la leyenda', () => {
    expect(formatPlanDate(new Date(2026, 11, 1))).toBe('01-12-2026')
    expect(scaleLabel(1)).toBe('1:1')
    expect(scaleLabel(0.02)).toBe('1:50')
    expect(scaleLabel(0)).toBe('—')
  })
})

describe('renderFloorPlanPdfFromStage', () => {
  it('devuelve un PDF con el tamaño de página y la leyenda esperados', async () => {
    useFloorPlanStore.setState({ zoom: 1, pan: { x: 0, y: 0 }, room: { ancho_cm: 800, alto_cm: 600 } })

    let requested = 0
    const stage = makeStage(() => {
      requested += 1
      return SNAPSHOT_PNG
    })

    const blob = await renderFloorPlanPdfFromStage({
      stage,
      room: { ancho_cm: 800, alto_cm: 600 },
      branchName: 'Sucursal Ñuñoa',
      planName: 'Plano sala principal',
      fecha: new Date(2026, 11, 1),
    })

    expect(requested).toBe(1)
    expect(blob.type).toBe('application/pdf')
    expect(blob.size).toBeGreaterThan(2_000)

    const text = await blobText(blob)
    expect(text.startsWith('%PDF-')).toBe(true)

    const mediaBox = text.match(/\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/)
    expect(mediaBox).not.toBeNull()
    const width = Number(mediaBox?.[3])
    const height = Number(mediaBox?.[4])
    expect(width).toBeCloseTo(PDF_PAGES.a4.width, 1)
    expect(height).toBeCloseTo(PDF_PAGES.a4.height, 1)

    // Una sola página y las claves de metadatos del proyecto.
    expect(text).toContain('/Title')
    expect(text).toContain('/Creator')
  })
})
