'use client'

/**
 * Hooks de consumo del consentimiento.
 *
 * `useSyncExternalStore` es lo que evita el patrón "useEffect + setState" (que
 * además viola `react-hooks/set-state-in-effect`): el snapshot de servidor es
 * siempre `NO_CONSENT`, así el HTML inicial no contiene ni banner para quien ya
 * decidió ni scripts no esenciales.
 *
 * @module consent-hooks
 */

import { useSyncExternalStore } from 'react'
import { hasCategoryConsent, type ConsentCategory, type ConsentState } from './consent-cookie'
import {
  getConsentSnapshot,
  getPreferencesOpenSnapshot,
  getServerConsentSnapshot,
  getServerPreferencesOpenSnapshot,
  subscribeConsent,
} from './consent-store'

const noopSubscribe = () => () => {}
const getHydratedSnapshot = () => true
const getServerHydratedSnapshot = () => false

/**
 * `false` en el servidor y en el primer render de hidratación, `true` después.
 * Sirve para no pintar UI que depende de la cookie antes de poder leerla.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(noopSubscribe, getHydratedSnapshot, getServerHydratedSnapshot)
}

/** Estado de consentimiento vigente (client-only, ver nota de módulo). */
export function useConsentState(): ConsentState {
  return useSyncExternalStore(subscribeConsent, getConsentSnapshot, getServerConsentSnapshot)
}

/** ¿Está abierto el panel de preferencias? */
export function useConsentPreferencesOpen(): boolean {
  return useSyncExternalStore(
    subscribeConsent,
    getPreferencesOpenSnapshot,
    getServerPreferencesOpenSnapshot
  )
}

export interface UseConsentResult {
  consent: ConsentState
  preferencesOpen: boolean
  /** `true` recién después de hidratar: antes no se puede leer la cookie. */
  hydrated: boolean
  hasConsent: (category: ConsentCategory) => boolean
}

/** Atajo para componentes: estado + pregunta por categoría. */
export function useConsent(): UseConsentResult {
  const consent = useConsentState()
  const preferencesOpen = useConsentPreferencesOpen()
  const hydrated = useHydrated()

  return {
    consent,
    preferencesOpen,
    hydrated,
    hasConsent: (category: ConsentCategory) => hasCategoryConsent(consent, category),
  }
}
