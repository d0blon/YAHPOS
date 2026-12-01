/**
 * Store de consentimiento (client-only, sin React).
 *
 * Se modela como *external store* para que lo consuma `useSyncExternalStore`:
 * así el HTML del servidor siempre sale con `NO_CONSENT` (los scripts no
 * esenciales nunca se renderizan en el servidor) y el cliente se rehidrata con
 * la cookie real sin `setState` dentro de un efecto ni parpadeos.
 *
 * @module consent-store
 */

import {
  buildConsentCookie,
  buildConsentCookieDeletion,
  CONSENT_COOKIE_NAME,
  createConsentState,
  NO_CONSENT,
  parseConsentCookieValue,
  readCookieValue,
  type ConsentCookieOptions,
  type ConsentState,
  type OptionalConsentCategory,
} from './consent-cookie'

const listeners = new Set<() => void>()

/** Último valor crudo leído de `document.cookie`; sirve de caché de parseo. */
let cachedRaw: string | null = null
let cachedConsent: ConsentState = NO_CONSENT
let cachePrimed = false

let preferencesOpen = false

function emit(): void {
  for (const listener of Array.from(listeners)) listener()
}

function cookieOptions(): ConsentCookieOptions {
  if (typeof window === 'undefined') return {}
  return {
    hostname: window.location.hostname,
    secure: window.location.protocol === 'https:',
  }
}

function readRawCookie(): string | null {
  if (typeof document === 'undefined') return null
  return readCookieValue(document.cookie, CONSENT_COOKIE_NAME)
}

/**
 * Snapshot de cliente. Cachea el `ConsentState` por valor crudo de cookie para
 * que `useSyncExternalStore` reciba siempre la misma referencia mientras la
 * cookie no cambie (si no, React entra en loop de re-render).
 */
export function getConsentSnapshot(): ConsentState {
  const raw = readRawCookie()
  if (cachePrimed && raw === cachedRaw) return cachedConsent
  cachePrimed = true
  cachedRaw = raw
  cachedConsent = parseConsentCookieValue(raw)
  return cachedConsent
}

/** Snapshot de servidor: nunca hay consentimiento hasta que el cliente lo demuestre. */
export function getServerConsentSnapshot(): ConsentState {
  return NO_CONSENT
}

export function getPreferencesOpenSnapshot(): boolean {
  return preferencesOpen
}

export function getServerPreferencesOpenSnapshot(): boolean {
  return false
}

function handleExternalChange(event: Event): void {
  if (event.type === 'storage') {
    const key = (event as StorageEvent).key
    if (key !== null && key !== CONSENT_COOKIE_NAME) return
  }
  // La cookie pudo cambiar en otra pestaña o desde devtools: forzamos re-lectura.
  cachePrimed = false
  emit()
}

/**
 * Suscripción. Además de los cambios propios escucha `focus`/`storage` para
 * reflejar decisiones tomadas en otra pestaña del mismo dominio.
 */
export function subscribeConsent(listener: () => void): () => void {
  listeners.add(listener)
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', handleExternalChange)
    window.addEventListener('storage', handleExternalChange)
  }
  return () => {
    listeners.delete(listener)
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', handleExternalChange)
      window.removeEventListener('storage', handleExternalChange)
    }
  }
}

/** Persiste la elección y despierta a los suscriptores. Devuelve el estado guardado. */
export function persistConsent(
  choice: Partial<Record<OptionalConsentCategory, boolean>>,
  now: Date = new Date()
): ConsentState {
  const next = createConsentState(choice, now)
  if (typeof document !== 'undefined') {
    document.cookie = buildConsentCookie(next, cookieOptions())
  }
  cachePrimed = false
  emit()
  return next
}

/** "Aceptar todas": única acción que concede analítica y marketing. */
export function acceptAllConsent(): ConsentState {
  return persistConsent({ analytics: true, marketing: true })
}

/** "Rechazar no esenciales": deja solo las necesarias. */
export function rejectNonEssentialConsent(): ConsentState {
  return persistConsent({ analytics: false, marketing: false })
}

/**
 * Borra la decisión (equivale a revocar el consentimiento). El banner vuelve a
 * aparecer y los scripts no esenciales se desmontan.
 */
export function resetConsent(): void {
  if (typeof document !== 'undefined') {
    document.cookie = buildConsentCookieDeletion(cookieOptions())
  }
  cachePrimed = false
  emit()
}

export function setConsentPreferencesOpen(next: boolean): void {
  if (preferencesOpen === next) return
  preferencesOpen = next
  emit()
}

/** Abre el panel de preferencias. Lo puede llamar cualquier botón (p. ej. el footer). */
export function openConsentPreferences(): void {
  setConsentPreferencesOpen(true)
}

export function closeConsentPreferences(): void {
  setConsentPreferencesOpen(false)
}

/** Solo para tests: deja el store como recién importado. */
export function __resetConsentStoreForTests(): void {
  if (typeof document !== 'undefined') {
    document.cookie = buildConsentCookieDeletion(cookieOptions())
  }
  cachedRaw = null
  cachedConsent = NO_CONSENT
  cachePrimed = false
  preferencesOpen = false
  listeners.clear()
}
