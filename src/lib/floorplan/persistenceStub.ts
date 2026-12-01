/**
 * Adapter de persistencia del plano — **STUB**.
 *
 * La tarjeta de persistencia (`t_a936873e`) reemplaza este módulo por
 * `src/lib/floorplan/persistence.ts`, que implementa la misma interfaz contra
 * `/api/floor-plans`. El editor solo conoce `PlanPersistence`, así que el cambio es
 * de una línea en `FloorPlanEditor`.
 *
 * Nada de esto habla con Supabase ni con `fetch`: `loadPlan` devuelve el layout de ejemplo
 * del contrato (§2.3) y `savePlan` resuelve con una revisión incrementada en memoria.
 */
import type { Layout } from './types'

export interface PlanBranch {
  id: string
  name: string
}

export interface PlanRecord {
  id: string
  nombre: string
  branch: PlanBranch
  layout: Layout
  /** Versión optimista (§3.6): el PATCH real la manda y espera 409 si cambió. */
  version: number
  updatedAt: string
}

export interface SavePlanResult {
  version: number
  updatedAt: string
}

export interface PlanPersistence {
  loadPlan: (planId: string) => Promise<PlanRecord>
  savePlan: (planId: string, layout: Layout, version: number) => Promise<SavePlanResult>
}

/** Layout del ejemplo normativo §2.3 (12 × 8 m, minimarket). */
export const DEMO_LAYOUT: Layout = {
  version: 1,
  room: { ancho_cm: 1200, alto_cm: 800 },
  fixtures: [
    {
      id: '6f1c2a9e-3b7d-4c5a-9e21-8d4f0b6a1c33',
      tipo: 'gondola',
      x_cm: 120,
      y_cm: 140,
      ancho_cm: 400,
      alto_cm: 90,
      rotacion_deg: 0,
      z_index: 0,
      metadata: { codigo: 'G-01', etiqueta: 'Góndola central 1' },
    },
    {
      id: 'b2e8d4f1-7a3c-4e9b-8c15-2f6a9d0e4b77',
      tipo: 'refrigerador',
      x_cm: 980,
      y_cm: 120,
      ancho_cm: 90,
      alto_cm: 220,
      rotacion_deg: 0,
      z_index: 1,
      metadata: { codigo: 'R-01', etiqueta: 'Visicooler bebidas' },
    },
    {
      id: 'c9a4e6b2-1f8d-4b3a-a7c6-5e0d2b9f8a11',
      tipo: 'caja',
      x_cm: 120,
      y_cm: 660,
      ancho_cm: 100,
      alto_cm: 180,
      rotacion_deg: 90,
      z_index: 2,
      metadata: { codigo: 'C-01', etiqueta: 'Caja 1' },
    },
  ],
}

const STUB_DELAY_MS = 120

function delay<T>(value: T): Promise<T> {
  return new Promise((resolve) => {
    setTimeout(() => resolve(value), STUB_DELAY_MS)
  })
}

export const stubPersistence: PlanPersistence = {
  loadPlan: (planId) =>
    delay({
      id: planId,
      nombre: planId === 'demo' ? 'Plano de ejemplo' : `Plano ${planId}`,
      branch: { id: 'branch-demo', name: 'Sucursal Centro' },
      layout: structuredClone(DEMO_LAYOUT),
      version: 1,
      updatedAt: new Date().toISOString(),
    }),

  savePlan: (_planId, _layout, version) =>
    delay({ version: version + 1, updatedAt: new Date().toISOString() }),
}
