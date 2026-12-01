/**
 * Catálogo comercial de los planes de la plataforma — **fuente única**.
 *
 * Origen del cambio: `docs/auditorias/HARDCODES_2026-12-01.md` hallazgo **A-05**
 * (precios de planes escritos a mano en el JSX de la landing pública). Antes de
 * este módulo, `$19.990`, `$34.990` y `$59.990` vivían dentro del array `plans`
 * de `src/sections/PlatformLanding.tsx`: cambiar un precio exigía tocar el
 * componente y, si otro consumidor lo repetía, había riesgo de publicar un valor
 * en la landing y cobrar otro.
 *
 * Reglas:
 * 1. Los precios se expresan como **CLP entero mensual** (`priceClp`), no como
 *    string formateado: así el monto es comparable y el formato queda en un solo
 *    lugar (`formatPlanPrice`).
 * 2. Este archivo es el único lugar donde se edita un precio de plan. Cualquier
 *    superficie nueva (landing, panel developer, alta de tienda) debe importar
 *    de acá y no volver a escribir el número.
 * 3. `id` coincide con los slugs de `stores.tier` / `subscription_tiers.slug`
 *    (`austral`, `archipielago`, `patagonia`). No inventar ids nuevos sin una
 *    migración que los respalde.
 *
 * Pendiente de decisión del dueño (no se toca acá): `src/app/developer/
 * DeveloperPanel.tsx` rotula el mismo plan como "ARCHIPIÉLAGO (1.5 UF + IVA /
 * mes)", es decir usa UF y no CLP. Unificar el modelo de precio (CLP vs UF) es
 * una decisión comercial, no un refactor: mientras no se resuelva, el panel
 * developer sigue mostrando su leyenda y la landing muestra el CLP de acá.
 */

import { formatPrice } from '@/lib/utils'

/** Identificadores de plan. Deben coincidir con `subscription_tiers.slug`. */
export const PLATFORM_PLAN_IDS = ['austral', 'archipielago', 'patagonia'] as const

export type PlatformPlanId = (typeof PLATFORM_PLAN_IDS)[number]

export interface PlatformPlan {
  /** Slug persistido en `stores.tier` / `subscription_tiers.slug`. */
  id: PlatformPlanId
  /** Nombre comercial que se muestra al público. */
  name: string
  /** Precio mensual en pesos chilenos, sin decimales. */
  priceClp: number
  /** Bajada corta del plan. */
  description: string
  /** Bullets de la tarjeta de precios. */
  features: readonly string[]
  /** `true` para el plan que se destaca como recomendado. */
  highlight: boolean
}

/**
 * Precios publicados en la landing al 2026-12-01. Si cambia un precio, se
 * cambia acá y sólo acá.
 */
export const PLATFORM_PLANS: readonly PlatformPlan[] = [
  {
    id: 'austral',
    name: 'Plan Austral',
    priceClp: 19990,
    description: 'Ideal para tiendas físicas que necesitan control.',
    features: ['POS Ilimitado', 'Inventario Base', 'Reportes Diarios', '1 Usuario'],
    highlight: false,
  },
  {
    id: 'archipielago',
    name: 'Plan Archipiélago',
    priceClp: 34990,
    description: 'Perfecto para crecer con tienda online.',
    features: [
      'Todo en Austral',
      'Tienda Online Propia',
      'Pasarela de Pagos',
      'Facturación SII',
      '3 Usuarios',
    ],
    highlight: true,
  },
  {
    id: 'patagonia',
    name: 'Plan Patagonia',
    priceClp: 59990,
    description: 'Potencia máxima para empresas consolidadas.',
    features: [
      'Todo en Archipiélago',
      'Multi-sucursal',
      'API de Integración',
      'Soporte prioritario',
      'Usuarios Ilimitados',
    ],
    highlight: false,
  },
] as const

/** Precio de un plan con el formato monetario chileno de la app (`$19.990`). */
export function formatPlanPrice(plan: Pick<PlatformPlan, 'priceClp'>): string {
  return formatPrice(plan.priceClp)
}

/** Busca un plan por su slug. Devuelve `undefined` si el slug no existe. */
export function getPlatformPlan(id: string): PlatformPlan | undefined {
  return PLATFORM_PLANS.find((plan) => plan.id === id)
}
