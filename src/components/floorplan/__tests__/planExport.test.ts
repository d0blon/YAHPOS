/**
 * Exportación del plano: helper de nombre compartido por PNG y PDF (§6.6) y el
 * envoltorio que limpia/restaura el stage para el PNG.
 */
import type { Stage as KonvaStage } from 'konva/lib/Stage'

import { useFloorPlanStore } from '@/lib/floorplan/store'

import { withExportStage } from '../planExport'
import { planExportFileName } from '../planRender'

interface FakeStage {
  stage: KonvaStage
  layers: { grid: boolean; selection: boolean }
  batchDraw: jest.Mock
}

function makeStage(width = 800, height = 600): FakeStage {
  const layers = { grid: true, selection: true }

  const layerNode = (key: 'grid' | 'selection') => ({
    visible: (next?: boolean) => {
      if (next === undefined) return layers[key]
      layers[key] = next
      return undefined
    },
  })

  const stage = {
    width: () => width,
    height: () => height,
    findOne: (selector: string) => {
      if (selector === '#grid-layer') return layerNode('grid')
      if (selector === '#selection-layer') return layerNode('selection')
      return null
    },
    batchDraw: jest.fn(),
  } as unknown as KonvaStage

  return { stage, layers, batchDraw: (stage as unknown as { batchDraw: jest.Mock }).batchDraw }
}

function setCamera(
  zoom: number,
  panX: number,
  panY: number,
  room = { ancho_cm: 500, alto_cm: 400 },
) {
  useFloorPlanStore.setState({ zoom, pan: { x: panX, y: panY }, room })
}

beforeAll(() => {
  // jsdom sin `pretendToBeVisual` no trae rAF y el export espera dos frames.
  if (typeof window.requestAnimationFrame !== 'function') {
    window.requestAnimationFrame = ((callback: FrameRequestCallback) =>
      window.setTimeout(() => callback(Date.now()), 0)) as unknown as typeof window.requestAnimationFrame
  }
})

describe('planExportFileName', () => {
  const fecha = new Date(2026, 11, 1)

  it('da el mismo nombre al PNG y al PDF, cambiando solo la extensión', () => {
    const sucursal = 'Sucursal Ñuñoa Centro'

    expect(planExportFileName({ sucursal, fecha, ext: 'png' })).toBe(
      'plano-sucursal-nunoa-centro-20261201.png',
    )
    expect(planExportFileName({ sucursal, fecha, ext: 'pdf' })).toBe(
      'plano-sucursal-nunoa-centro-20261201.pdf',
    )
  })
})

describe('withExportStage', () => {
  it('oculta grilla y selección y las restaura aunque la tarea falle', async () => {
    const { stage, layers, batchDraw } = makeStage()
    setCamera(1, 0, 0, { ancho_cm: 300, alto_cm: 200 })

    await expect(
      withExportStage(stage, async () => {
        expect(layers.grid).toBe(false)
        expect(layers.selection).toBe(false)
        throw new Error('falló el render')
      }),
    ).rejects.toThrow('falló el render')

    expect(layers.grid).toBe(true)
    expect(layers.selection).toBe(true)
    expect(batchDraw).toHaveBeenCalled()
  })

  it('encuadra el local si se sale del viewport y devuelve la cámara a su sitio', async () => {
    const { stage } = makeStage(800, 600)
    // 500 cm × 2 = 1000 px > 800 - 32: el local no entra.
    setCamera(2, 10, 20, { ancho_cm: 500, alto_cm: 400 })

    let zoomDuringTask = 0
    let panDuringTask = { x: 0, y: 0 }
    await withExportStage(stage, () => {
      const state = useFloorPlanStore.getState()
      zoomDuringTask = state.zoom
      panDuringTask = { ...state.pan }
    })

    // ancho: (800 - 32) / 500 = 1.536; alto: (600 - 32) / 400 = 1.42 → manda el alto.
    expect(zoomDuringTask).toBeCloseTo(1.42, 5)
    expect(panDuringTask.x).toBeCloseTo((800 - 500 * zoomDuringTask) / 2, 5)
    expect(panDuringTask.y).toBeCloseTo((600 - 400 * zoomDuringTask) / 2, 5)

    const after = useFloorPlanStore.getState()
    expect(after.zoom).toBe(2)
    expect(after.pan).toEqual({ x: 10, y: 20 })
  })

  it('no mueve la cámara si el local ya entra (comportamiento histórico del PNG)', async () => {
    const { stage } = makeStage(800, 600)
    setCamera(1, 10, 20, { ancho_cm: 300, alto_cm: 200 })

    await withExportStage(stage, () => undefined)

    const after = useFloorPlanStore.getState()
    expect(after.zoom).toBe(1)
    expect(after.pan).toEqual({ x: 10, y: 20 })
  })
})
