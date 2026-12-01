/**
 * Metadatos y copy de las categorías de consentimiento.
 *
 * Todo el texto vive acá para que banner, panel de preferencias y footer no se
 * desincronicen. `locked: true` marca las categorías que no se pueden rechazar
 * (siempre activas) y que por lo tanto no piden consentimiento.
 *
 * @module consent-categories
 */

import type { ConsentCategory } from './consent-cookie'

export interface ConsentCategoryInfo {
  readonly id: ConsentCategory
  readonly title: string
  readonly description: string
  /** `true` = no se puede desactivar (cookies necesarias). */
  readonly locked: boolean
}

export const CONSENT_CATEGORIES: readonly ConsentCategoryInfo[] = [
  {
    id: 'necessary',
    title: 'Necesarias',
    description:
      'Carrito, sesión, seguridad y preferencias de tema. Sin ellas la tienda no puede funcionar, por eso están siempre activas.',
    locked: true,
  },
  {
    id: 'analytics',
    title: 'Analítica',
    description:
      'Nos permiten saber qué páginas y productos se usan, para mejorar la experiencia. Se procesan de forma agregada y no se activan hasta que las aceptes.',
    locked: false,
  },
  {
    id: 'marketing',
    title: 'Marketing',
    description:
      'Sirven para medir campañas y mostrarte productos en otros sitios. No se activan hasta que las aceptes.',
    locked: false,
  },
] as const

/** Textos de la UI (español de Chile). */
export const CONSENT_COPY = {
  bannerTitle: 'Tu privacidad, bajo tu control',
  bannerDescription:
    'Usamos cookies necesarias para que la tienda funcione. La analítica y el marketing quedan desactivados hasta que nos des tu consentimiento, y puedes cambiarlo cuando quieras.',
  acceptAll: 'Aceptar todas',
  rejectNonEssential: 'Rechazar no esenciales',
  configure: 'Configurar',
  privacyLink: 'Política de privacidad',
  preferencesTitle: 'Preferencias de cookies',
  preferencesDescription:
    'Elige qué cookies puedes aceptar. La analítica y el marketing arrancan desactivados y solo se activan si los dejas marcados; las necesarias no se pueden desactivar. Puedes cambiarlo cuando quieras.',
  alwaysActive: 'Siempre activas',
  savePreferences: 'Guardar preferencias',
  close: 'Cerrar',
  footerLink: 'Preferencias de cookies',
} as const
