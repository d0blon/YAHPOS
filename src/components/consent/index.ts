/**
 * Consentimiento de cookies — API pública del módulo.
 *
 * Importar desde acá:
 *
 *   import { ConsentBoundary, ConsentScript, CookiePreferencesLink, useConsent } from '@/components/consent'
 *
 * Ver `AGENTS.md` / `UI` para la convención de imports del design system: en
 * cuanto exista `@/components/ui` como barrel, este módulo no cambia.
 */

/* Montaje */
export { ConsentBoundary } from './ConsentBoundary'
export { CookieBanner } from './CookieBanner'
export { ConsentPreferencesDialog } from './ConsentPreferencesDialog'

/* Bloqueo de terceros */
export {
  ConsentGate,
  ConsentScript,
  type ConsentGateProps,
  type ConsentScriptProps,
  type ConsentScriptStrategy,
} from './ConsentScript'

/* Footer */
export { CookiePreferencesLink, type CookiePreferencesLinkProps } from './CookiePreferencesLink'

/* Hooks */
export {
  useConsent,
  useConsentPreferencesOpen,
  useConsentState,
  useHydrated,
  type UseConsentResult,
} from './consent-hooks'

/* Dominio puro (cookie, categorías, helpers) */
export * from './consent-cookie'

/* Acciones y suscripción al store */
export {
  acceptAllConsent,
  closeConsentPreferences,
  getConsentSnapshot,
  getPreferencesOpenSnapshot,
  openConsentPreferences,
  persistConsent,
  rejectNonEssentialConsent,
  resetConsent,
  setConsentPreferencesOpen,
  subscribeConsent,
} from './consent-store'
