'use client'

/**
 * Punto de montaje del consentimiento.
 *
 * Se coloca en los layouts públicos (tienda, auth, carrito). Renderiza los
 * `children` tal cual —siguen siendo Server Components— y añade el banner y el
 * panel de preferencias. El estado vive en `consent-store`, así que cualquier
 * componente (`ConsentScript`, `ConsentGate`, el footer) lo lee sin provider.
 */

import type { ReactNode } from 'react'
import { ConsentPreferencesDialog } from './ConsentPreferencesDialog'
import { CookieBanner } from './CookieBanner'

export function ConsentBoundary({ children }: { children?: ReactNode }) {
  return (
    <>
      {children}
      <CookieBanner />
      <ConsentPreferencesDialog />
    </>
  )
}
