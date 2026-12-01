'use client'

/**
 * Link "Preferencias de cookies" para el footer.
 *
 * No depende de contexto: solo dispara `openConsentPreferences()`, que abre el
 * panel donde `ConsentBoundary` lo tenga montado. Es un `<button>` (no un
 * `<Link>`) porque no navega: abre un diálogo.
 */

import { CONSENT_COPY } from './consent-categories'
import { openConsentPreferences } from './consent-store'

export interface CookiePreferencesLinkProps {
  className?: string
  label?: string
}

export function CookiePreferencesLink({
  className,
  label = CONSENT_COPY.footerLink,
}: CookiePreferencesLinkProps) {
  return (
    <button
      type="button"
      onClick={() => openConsentPreferences()}
      aria-haspopup="dialog"
      data-testid="cookie-preferences-link"
      className={className}
    >
      {label}
    </button>
  )
}
