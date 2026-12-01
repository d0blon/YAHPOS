'use client'

/**
 * Banner de consentimiento de cookies.
 *
 * Reglas de diseño que no son negociables:
 * - No tiene botón de cerrar. Descartar sin elegir no es una decisión válida:
 *   solo se va con "Aceptar todas", "Rechazar no esenciales" o "Configurar".
 * - Los tres caminos tienen el mismo peso visual y están siempre visibles.
 * - Nada viene premarcado: el estado inicial es "sin decisión" y no se escribe
 *   cookie hasta que la persona actúe.
 *
 * Se monta desde `ConsentBoundary`. En móvil se apoya por encima del BottomNav
 * (que vive en `bottom-8` con `z-[100]`).
 */

import Link from 'next/link'
import { Cookie, Settings2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CONSENT_COPY } from './consent-categories'
import { useConsent } from './consent-hooks'
import {
  acceptAllConsent,
  openConsentPreferences,
  rejectNonEssentialConsent,
} from './consent-store'

export function CookieBanner() {
  const { consent, hydrated, preferencesOpen } = useConsent()

  // Antes de hidratar no se puede leer la cookie: si pintáramos el banner, se
  // lo mostraríamos por un frame a quien ya decidió.
  if (!hydrated) return null
  // Ya hay decisión guardada, o la persona está configurando en el panel.
  if (consent.decidedAt !== null || preferencesOpen) return null

  return (
    <section
      role="dialog"
      aria-labelledby="yahpos-consent-title"
      aria-describedby="yahpos-consent-description"
      data-testid="cookie-banner"
      className="animate-slide-up fixed inset-x-4 bottom-32 z-[120] rounded-3xl border border-border bg-surface-100/95 p-5 shadow-2xl backdrop-blur-xl motion-reduce:animate-none md:inset-x-auto md:bottom-6 md:right-6 md:w-[26rem] md:p-6"
    >
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-brand-500/10 text-brand-500 dark:text-brand-300">
          <Cookie className="h-4 w-4" aria-hidden="true" />
        </span>
        <h2
          id="yahpos-consent-title"
          className="text-sm font-black uppercase tracking-[0.15em] text-foreground"
        >
          {CONSENT_COPY.bannerTitle}
        </h2>
      </div>

      <p
        id="yahpos-consent-description"
        className="mt-3 text-xs leading-relaxed text-muted-foreground"
      >
        {CONSENT_COPY.bannerDescription}
      </p>
      <Link
        href="/privacidad#cookies"
        className="mt-2 inline-block text-[11px] font-semibold text-foreground underline decoration-brand-500 decoration-2 underline-offset-4 transition-colors hover:decoration-brand-accent-500"
      >
        {CONSENT_COPY.privacyLink}
      </Link>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Button
          type="button"
          onClick={() => acceptAllConsent()}
          className="h-10 text-[11px] font-black uppercase tracking-widest"
        >
          {CONSENT_COPY.acceptAll}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => rejectNonEssentialConsent()}
          className="h-10 border-border bg-surface-250 text-[11px] font-black uppercase tracking-widest text-foreground hover:bg-surface-250/80 hover:text-foreground"
        >
          {CONSENT_COPY.rejectNonEssential}
        </Button>
      </div>

      <button
        type="button"
        onClick={() => openConsentPreferences()}
        className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl py-2 text-[11px] font-black uppercase tracking-widest text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
        {CONSENT_COPY.configure}
      </button>
    </section>
  )
}
