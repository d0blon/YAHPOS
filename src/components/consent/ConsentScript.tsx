'use client'

/**
 * Carga condicionada de scripts de terceros.
 *
 * `ConsentScript` **no emite nada** hasta que exista opt-in de la categoría:
 * el `<Script>` de Next ni se monta, así que el tag no viaja en el HTML del
 * servidor ni se inyecta al hidratar. Cuando la persona acepta, el store
 * notifica y el script entra recién ahí.
 *
 * Uso (analítica):
 * ```tsx
 * <ConsentScript
 *   category="analytics"
 *   id="ga4"
 *   src="https://www.googletagmanager.com/gtag/js?id=G-XXXX"
 * />
 * ```
 *
 * Uso (inline, requiere `id`):
 * ```tsx
 * <ConsentScript category="marketing" id="pixel-init">{`/* ... *\/`}</ConsentScript>
 * ```
 *
 * Para bloquear embeds que no son `<script>` (YouTube, mapas) usar
 * `ConsentGate`.
 *
 * Límite conocido: revocar un consentimiento deja de **renderizar** el tag y de
 * pedirlo en la próxima navegación, pero un script ya ejecutado no se puede
 * descargar del documento (limitación del browser y de `next/script`, que no
 * elimina los tags que ya inyectó). La revocación aplica desde la siguiente
 * carga de página.
 */

import Script from 'next/script'
import type { ReactNode } from 'react'
import type { OptionalConsentCategory } from './consent-cookie'
import { useConsent } from './consent-hooks'

/** Solo estrategias post-hidratación: `beforeInteractive` debe vivir en el root layout. */
export type ConsentScriptStrategy = 'afterInteractive' | 'lazyOnload'

interface ConsentScriptBase {
  /** Categoría que debe estar concedida para cargar el script. */
  category: OptionalConsentCategory
  id?: string
  strategy?: ConsentScriptStrategy
}

export interface ConsentScriptSrcProps extends ConsentScriptBase {
  src: string
  children?: never
}

export interface ConsentScriptInlineProps extends ConsentScriptBase {
  /** Next exige `id` para scripts inline. */
  id: string
  src?: never
  children: string
}

export type ConsentScriptProps = ConsentScriptSrcProps | ConsentScriptInlineProps

export function ConsentScript(props: ConsentScriptProps) {
  const granted = useConsent().hasConsent(props.category)
  if (!granted) return null

  const strategy: ConsentScriptStrategy = props.strategy ?? 'afterInteractive'

  if (typeof props.src === 'string' && props.src.length > 0) {
    return <Script id={props.id} src={props.src} strategy={strategy} />
  }

  if (typeof props.children === 'string' && props.children.length > 0) {
    return (
      <Script id={props.id} strategy={strategy}>
        {props.children}
      </Script>
    )
  }

  return null
}

export interface ConsentGateProps {
  category: OptionalConsentCategory
  children: ReactNode
  /** Qué mostrar mientras no hay consentimiento (por defecto, nada). */
  fallback?: ReactNode
}

/** Envuelve cualquier contenido no esencial (iframes, embeds) tras el opt-in. */
export function ConsentGate({ category, children, fallback = null }: ConsentGateProps) {
  const granted = useConsent().hasConsent(category)
  return <>{granted ? children : fallback}</>
}
