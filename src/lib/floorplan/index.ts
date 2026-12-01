/**
 * API pública del módulo de planos 2D.
 *
 * El editor (zustand + konva) y las rutas de API consumen desde acá:
 * `import { rotate90, type Fixture, layoutSchema } from '@/lib/floorplan'`.
 *
 * Nota: este barrel no re-exporta `constants.ts` con `export *` porque ese archivo
 * re-exporta los límites de `types.ts` y un doble star haría ambiguos esos nombres.
 */
export * from './types'
export * from './geometry'
export { DEFAULT_ROOM, FIXTURE_CATALOG } from './constants'
export type { FixtureCatalogEntry } from './constants'
