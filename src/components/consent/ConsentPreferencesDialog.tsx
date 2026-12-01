'use client'

/**
 * Panel de preferencias de cookies.
 *
 * Se abre desde el banner ("Configurar") y desde el link del footer, ambos vía
 * `openConsentPreferences()`. Las tres salidas están siempre presentes
 * (rechazar / aceptar / guardar) para que no haya que aceptar todo para
 * cambiar una sola categoría.
 *
 * El borrador vive en `useState` inicializado con el estado guardado: al
 * abrir por primera vez todo está desmarcado (nada premarcado) y al reabrir se
 * ve lo que la persona ya había elegido.
 */

import { useState, type ComponentType } from 'react'
import { ChartColumn, Lock, Megaphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { CONSENT_CATEGORIES, CONSENT_COPY } from './consent-categories'
import { isOptionalCategory, type ConsentCategory, type ConsentState, type OptionalConsentCategory } from './consent-cookie'
import { useConsent } from './consent-hooks'
import {
  acceptAllConsent,
  closeConsentPreferences,
  persistConsent,
  rejectNonEssentialConsent,
} from './consent-store'

const CATEGORY_ICONS: Record<ConsentCategory, ComponentType<{ className?: string }>> = {
  necessary: Lock,
  analytics: ChartColumn,
  marketing: Megaphone,
}

export function ConsentPreferencesDialog() {
  const { consent, preferencesOpen } = useConsent()
  if (!preferencesOpen) return null
  return <PreferencesForm consent={consent} />
}

function PreferencesForm({ consent }: { consent: ConsentState }) {
  const [draft, setDraft] = useState<Record<OptionalConsentCategory, boolean>>({
    analytics: consent.analytics,
    marketing: consent.marketing,
  })

  function toggle(category: ConsentCategory, checked: boolean): void {
    if (!isOptionalCategory(category)) return
    setDraft((previous) => ({ ...previous, [category]: checked }))
  }

  function handleSave(): void {
    persistConsent(draft)
    closeConsentPreferences()
  }

  function handleAcceptAll(): void {
    acceptAllConsent()
    closeConsentPreferences()
  }

  function handleRejectNonEssential(): void {
    rejectNonEssentialConsent()
    closeConsentPreferences()
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) closeConsentPreferences()
      }}
    >
      <DialogContent
        data-testid="cookie-preferences-dialog"
        // El `Content` del design system trae fondo y botón de cierre en
        // blanco fijo; acá se re-maqueta a los tokens de tema y se corrige el
        // contraste de la X en modo claro (ver [&>button.absolute]).
        className="max-h-[90vh] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto rounded-[2rem] border-border bg-surface-100 p-0 text-foreground dark:bg-surface-100 [&>button.absolute]:text-muted-foreground [&>button.absolute]:hover:bg-surface-150 [&>button.absolute]:hover:text-foreground"
      >
        <div className="border-b border-border bg-surface-150/40 px-6 py-5 pr-14">
          <DialogHeader>
            <DialogTitle className="text-lg font-black uppercase tracking-tight text-foreground">
              {CONSENT_COPY.preferencesTitle}
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed text-muted-foreground">
              {CONSENT_COPY.preferencesDescription}
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="space-y-3 px-6 py-5">
          {CONSENT_CATEGORIES.map((category) => {
            const Icon = CATEGORY_ICONS[category.id]
            const checked = isOptionalCategory(category.id) ? draft[category.id] : true
            const descriptionId = `yahpos-consent-category-${category.id}`

            return (
              <div
                key={category.id}
                className="rounded-2xl border border-border bg-surface-150/40 p-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-500/10 text-brand-500 dark:text-brand-300">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-foreground">{category.title}</h3>
                        {category.locked && (
                          <span className="rounded-full bg-surface-200 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground">
                            {CONSENT_COPY.alwaysActive}
                          </span>
                        )}
                      </div>
                      <p
                        id={descriptionId}
                        className="mt-1 text-xs leading-relaxed text-muted-foreground"
                      >
                        {category.description}
                      </p>
                    </div>
                  </div>

                  <Switch
                    checked={checked}
                    disabled={category.locked}
                    onCheckedChange={(next) => toggle(category.id, next)}
                    aria-label={category.title}
                    aria-describedby={descriptionId}
                    className="mt-1 disabled:opacity-30"
                  />
                </div>
              </div>
            )
          })}
        </div>

        <div className="flex flex-col gap-3 border-t border-border px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              onClick={handleRejectNonEssential}
              className="text-[10px] font-black uppercase tracking-widest text-foreground/80 underline decoration-1 underline-offset-4 transition-colors hover:text-foreground hover:decoration-brand-500"
            >
              {CONSENT_COPY.rejectNonEssential}
            </button>
            <span aria-hidden="true" className="text-muted-foreground/40">
              ·
            </span>
            <button
              type="button"
              onClick={handleAcceptAll}
              className="text-[10px] font-black uppercase tracking-widest text-foreground/80 underline decoration-1 underline-offset-4 transition-colors hover:text-foreground hover:decoration-brand-500"
            >
              {CONSENT_COPY.acceptAll}
            </button>
          </div>

          <Button
            type="button"
            onClick={handleSave}
            className="h-10 text-[11px] font-black uppercase tracking-widest"
          >
            {CONSENT_COPY.savePreferences}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
