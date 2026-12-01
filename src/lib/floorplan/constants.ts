/**
 * Constantes del plano 2D: límites del contrato, catálogo de tipos y valores por defecto
 * que aplica el **editor** al crear un plano o un fixture (spec §2.4 y §2.7).
 *
 * Los límites numéricos viven en `types.ts` porque el esquema zod los necesita ahí;
 * este módulo los re-exporta para que el editor importe todo desde un solo lugar.
 */
import type { FixtureType } from './types'

export {
  GRID_CM,
  MIN_FIXTURE_CM,
  MIN_ROOM_CM,
  MAX_ROOM_CM,
  MAX_FIXTURES,
  MAX_METADATA_BYTES,
  MAX_Z_INDEX,
  COLLISION_TOLERANCE_CM,
} from './types'

export interface FixtureCatalogEntry {
  /** Ancho local por defecto, en cm (sin rotación). */
  ancho_cm: number
  /** Alto local por defecto, en cm (sin rotación). */
  alto_cm: number
  /** Etiqueta visible en la UI. */
  etiqueta: string
}

/**
 * Catálogo §2.7. Los colores de render quedan fuera a propósito: se resuelven con
 * tokens de `globals.css` en la capa de componentes y no deben vivir como hex sueltos.
 */
export const FIXTURE_CATALOG: Record<FixtureType, FixtureCatalogEntry> = {
  gondola: { ancho_cm: 200, alto_cm: 90, etiqueta: 'Góndola' },
  refrigerador: { ancho_cm: 90, alto_cm: 220, etiqueta: 'Refrigerador' },
  caja: { ancho_cm: 180, alto_cm: 100, etiqueta: 'Caja' },
  estante: { ancho_cm: 100, alto_cm: 40, etiqueta: 'Estante' },
  isla: { ancho_cm: 150, alto_cm: 150, etiqueta: 'Isla' },
  otro: { ancho_cm: 100, alto_cm: 100, etiqueta: 'Otro' },
}

/** Local por defecto al crear un plano nuevo (10 × 10 m). */
export const DEFAULT_ROOM = { ancho_cm: 1000, alto_cm: 1000 } as const
