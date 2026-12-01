/**
 * Exportación compartida (PNG §6.6 y PDF D-05): nombre de archivo, rectángulo del
 * local en el stage y el envoltorio que limpia/restaura el escenario.
 */
import type { Stage as KonvaStage } from 'konva/lib/Stage'

import { useFloorPlanStore } from '@/lib/floorplan/store'

import {
  planExportFileName,
  roomRectInStage,
  slugifyBranch,
  stampDate,
  withExportStage,
} from '../planExport'

interface FakeStage {
  stage: KonvaStage
  layers: { grid: boolean; selection: boolean }
  batchDraw: jest.Mock
  setSize: (width: number, height: number) => void
}

function makeStage(width = 800, height = 600): FakeStage {
  const layers = { grid: true, selection: true }
  let size = { width, height }

  const layerNode = (key: 'grid' | 'selection') => ({
    visible: (next?: boolean) => {
      if (next === undefined) return layers[key]
      layers[key] = next
      return undefined
    },
  })

  const stage = {
    width: () => size.width,
    height: () => size.height,
    findOne: (selector: string) => {
      if (selector === '#grid-layer') return layerNode('grid')
      if (selector === '#selection-layer') return layerNode('selection')
      return null
    },
    batchDraw: jest.fn(),
  } as unknown as KonvaStage

  return {
    stage,
    layers,
    batchDraw: (stage as unknown as { batchDraw: jest.Mock }).batchDraw,
    setSize: (nextWidth, nextHeight) => {
      size = { width: nextWidth, height: nextHeight }
    },
  }
}

function setCamera(zoom: number, panX: number, panY: number, room = { ancho_cm: 500, alto_cm: 400 }) {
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

  it('arma plano-<sucursal>-<YYYYMMDD>.<ext> igual para PNG y PDF', () => {
    expect(planExportFileName('Sucursal Ñuñoa Centro', 'png', fecha)).toBe(
      'plano-sucursal-nunoa-centro-20261201.png',
    )
    expect(planExportFileName('Sucursal Ñuñoa Centro', 'pdf', fecha)).toBe(
      'plano-sucursal-nunoa-centro-20261201.pdf',
    )
  })

  it('cae en "sucursal" cuando el nombre queda vacío', () => {
    expect(planExportFileName('  ***  ', 'pdf', fecha)).toBe('plano-sucursal-20261201.pdf')
    expect(slugifyBranch('')).toBe('sucursal')
  })

  it('estampa la fecha local con ceros a la izquierda', () => {
    expect(stampDate(new Date(2026, 0, 5))).toBe('20260105')
  })
})

describe('roomRectInStage', () => {
  it('traduce la cámara a un rectángulo en px del stage', () => {
    expect(roomRectInStage({ ancho_cm: 400, alto_cm: 300 }, { zoom: 2, pan: { x: 10, y: 20 } })).toEqual({
      x: 10,
      y: 20,
      width: 800,
      height: 600,
    })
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

  it('no mueve la cámara si el local ya entra (PNG histórico)', async () => {
    const { stage } = makeStage(800, 600)
    setCamera(1, 10, 20, { ancho_cm: 300, alto_cm: 200 })

    await withExportStage(stage, () => undefined)

    const after = useFloorPlanStore.getState()
    expect(after.zoom).toBe(1)
    expect(after.pan).toEqual({ x: 10, y: 20 })
  })

  it('con alwaysFit encuadra y centra el local aunque ya entre (PDF completo)', async () => {
    const { stage } = makeStage(800, 600)
    setCamera(1, 10, 20, { ancho_cm: 300, alto_cm: 200 })

    let cameraDuringTask = { zoom: 0, pan: { x: 0, y: 0 } }
    await withExportStage(
      stage,
      () => {
        const state = useFloorPlanStore.getState()
        cameraDuringTask = { zoom: state.zoom, pan: { ...state.pan } }
      },
      { alwaysFit: true },
    )

    // (800-32)/300 = 2.56 y (600-32)/200 = 2.84: manda el ancho.
    expect(cameraDuringTask.zoom).toBeCloseTo(2.56, 5)
    expect(cameraDuringTask.pan.x).toBeCloseTo((800 - 300 * 2.56) / 2, 5)
    expect(cameraDuringTask.pan.y).toBeCloseTo((600 - 200 * 2.56) / 2, 5)
    expect(useFloorPlanStore.getState().pan).toEqual({ x: 10, y: 20 })
  })
})
