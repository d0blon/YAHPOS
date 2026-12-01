/**
 * Consentimiento de cookies — lógica pura (sin React y sin tocar `document`).
 *
 * El estado vive en una única cookie de primera parte (`yahpos_consent`) para
 * que sobreviva al cierre del navegador y se pueda auditar desde el servidor
 * o desde herramientas del cliente. El formato es del tipo `application/x-www-form-urlencoded`
 * (`v=1&necessary=1&analytics=0&marketing=0&date=...`) para que sea legible y
 * robusto frente a `;`, `,` y espacios, que son separadores del header `Cookie`.
 *
 * Reglas de negocio:
 * - `necessary` siempre vale `true`: no se puede desactivar (carrito, sesión,
 *   seguridad, tema). No pedimos consentimiento para ellas.
 * - `analytics` y `marketing` arrancan en `false`. Nada premarcado.
 * - Si la versión del esquema no coincide, la cookie se considera inválida y se
 *   vuelve a pedir consentimiento (permite introducir cambios futuros sin
 *   arrastrar decisiones viejas).
 * - `date` es obligatorio: una cookie sin fecha no es una decisión auditable.
 *
 * Soporte multi-dominio: en `yahpos.cl` y cualquier `*.yahpos.cl` la cookie se
 * escribe con `Domain=.yahpos.cl`, de modo que la decisión tomada en la tienda
 * de un tenant aplica también a la plataforma y a los demás subdominios. En
 * cualquier otro host (localhost, previews, `*.vercel.app`, IPs) se escribe
 * cookie host-only, que es lo único válido ahí.
 *
 * @module consent-cookie
 */

/** Nombre de la cookie de consentimiento. */
export const CONSENT_COOKIE_NAME = 'yahpos_consent'

/** Versión del esquema de la cookie. Subirla invalida las decisiones previas. */
export const CONSENT_COOKIE_VERSION = 1

/** Vigencia de la cookie: 1 año (máximo habitual aceptado por los reguladores). */
export const CONSENT_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

/** Dominio raíz de la plataforma: `yahpos.cl` y todo `*.yahpos.cl` lo comparten. */
export const CONSENT_ROOT_DOMAIN = 'yahpos.cl'

/** Categorías de cookies que expone la UI. */
export type ConsentCategory = 'necessary' | 'analytics' | 'marketing'

/** Categorías que la persona puede aceptar o rechazar. */
export type OptionalConsentCategory = Exclude<ConsentCategory, 'necessary'>

/** Estado de consentimiento vigente. */
export interface ConsentState {
  readonly version: number
  /** Siempre `true`: las cookies necesarias no se negocian. */
  readonly necessary: true
  readonly analytics: boolean
  readonly marketing: boolean
  /** ISO-8601 (UTC) del momento en que se guardó la decisión, o `null`. */
  readonly date: string | null
  /** `Date.parse(date)`, atajo para comparar/ordenar. `null` si no hay decisión. */
  readonly decidedAt: number | null
}

/**
 * Estado por defecto y snapshot de servidor: no hay decisión tomada y ninguna
 * categoría opcional está concedida. Es un singleton congelado porque
 * `useSyncExternalStore` exige que el snapshot de servidor sea estable.
 */
export const NO_CONSENT: ConsentState = Object.freeze({
  version: CONSENT_COOKIE_VERSION,
  necessary: true,
  analytics: false,
  marketing: false,
  date: null,
  decidedAt: null,
})

/** ¿La persona ya tomó una decisión (aceptó, rechazó o configuró)? */
export function hasDecision(state: ConsentState): boolean {
  return state.decidedAt !== null
}

/** Discrimina las categorías que se pueden rechazar de las necesarias. */
export function isOptionalCategory(category: ConsentCategory): category is OptionalConsentCategory {
  return category !== 'necessary'
}

/** ¿Hay consentimiento para `category`? `necessary` siempre devuelve `true`. */
export function hasCategoryConsent(state: ConsentState, category: ConsentCategory): boolean {
  if (category === 'necessary') return true
  return state[category] === true
}

/** Categorías opcionales concedidas, en orden estable. */
export function grantedCategories(state: ConsentState): OptionalConsentCategory[] {
  return (['analytics', 'marketing'] as const).filter((category) => state[category])
}

/** Construye un estado de consentimiento fechado con lo que eligió la persona. */
export function createConsentState(
  choice: Partial<Record<OptionalConsentCategory, boolean>>,
  now: Date = new Date()
): ConsentState {
  const date = now.toISOString()
  return Object.freeze({
    version: CONSENT_COOKIE_VERSION,
    necessary: true as const,
    analytics: choice.analytics === true,
    marketing: choice.marketing === true,
    date,
    decidedAt: now.getTime(),
  })
}

/** Serializa el estado al valor de la cookie (sin el nombre ni los atributos). */
export function serializeConsentCookie(state: ConsentState): string {
  const params = new URLSearchParams()
  params.set('v', String(state.version))
  params.set('necessary', '1')
  params.set('analytics', state.analytics ? '1' : '0')
  params.set('marketing', state.marketing ? '1' : '0')
  if (state.date !== null) params.set('date', state.date)
  return params.toString()
}

/**
 * Parsea el valor de la cookie. Cualquier cosa rara (vacío, versión distinta,
 * sin fecha válida, categorías ausentes) degrada a `NO_CONSENT`, que vuelve a
 * mostrar el banner: preferimos volver a preguntar antes que asumir un opt-in.
 */
export function parseConsentCookieValue(raw: string | null | undefined): ConsentState {
  if (typeof raw !== 'string' || raw.length === 0) return NO_CONSENT

  let params: URLSearchParams
  try {
    params = new URLSearchParams(raw)
  } catch {
    return NO_CONSENT
  }

  const version = Number.parseInt(params.get('v') ?? '', 10)
  if (!Number.isFinite(version) || version !== CONSENT_COOKIE_VERSION) return NO_CONSENT

  const date = params.get('date')
  if (date === null || date.length === 0) return NO_CONSENT
  const decidedAt = Date.parse(date)
  if (!Number.isFinite(decidedAt) || decidedAt <= 0) return NO_CONSENT

  return Object.freeze({
    version,
    necessary: true as const,
    analytics: params.get('analytics') === '1',
    marketing: params.get('marketing') === '1',
    date,
    decidedAt,
  })
}

/**
 * Extrae el valor de la cookie `name` de un string tipo `document.cookie`.
 * Devuelve `null` si no está. No decodifica: `parseConsentCookieValue` lo hace.
 */
export function readCookieValue(
  cookieString: string | null | undefined,
  name: string = CONSENT_COOKIE_NAME
): string | null {
  if (typeof cookieString !== 'string' || cookieString.length === 0) return null
  for (const chunk of cookieString.split(';')) {
    const separator = chunk.indexOf('=')
    if (separator === -1) continue
    if (chunk.slice(0, separator).trim() === name) {
      return chunk.slice(separator + 1).trim()
    }
  }
  return null
}

/**
 * Quita el puerto de un `Host`/`hostname`: `yahpos.cl:3000` → `yahpos.cl`.
 * Soporta literales IPv6 entre corchetes (`[::1]:3000` → `[::1]`).
 */
export function stripHostPort(host: string): string {
  const value = host.trim().toLowerCase()
  if (value.length === 0) return ''
  const closingBracket = value.indexOf(']')
  if (closingBracket !== -1) return value.slice(0, closingBracket + 1)
  const colon = value.indexOf(':')
  if (colon === -1) return value
  return value.slice(0, colon)
}

/**
 * Dominio con el que se escribe la cookie, o `null` para cookie host-only.
 *
 * `yahpos.cl` y `*.yahpos.cl` comparten la decisión (`.yahpos.cl`). Cualquier
 * otro host —localhost, tenant.localhost, previews, IPs— queda host-only:
 * poner `Domain=` ahí rompería el `Set-Cookie` o filtraría la decisión a
 * dominios ajenos.
 */
export function resolveConsentCookieDomain(hostname: string | null | undefined): string | null {
  if (typeof hostname !== 'string') return null
  const host = stripHostPort(hostname).replace(/\.$/, '')
  if (host.length === 0) return null
  if (host === CONSENT_ROOT_DOMAIN || host.endsWith(`.${CONSENT_ROOT_DOMAIN}`)) {
    return `.${CONSENT_ROOT_DOMAIN}`
  }
  return null
}

export interface ConsentCookieOptions {
  /** `window.location.hostname` (puede traer puerto). */
  hostname?: string | null
  /** `true` en HTTPS; en HTTP local un `Secure` haría que el browser descarte la cookie. */
  secure?: boolean
  maxAge?: number
}

/** Construye el string completo para `document.cookie`. */
export function buildConsentCookie(state: ConsentState, options: ConsentCookieOptions = {}): string {
  const parts = [
    `${CONSENT_COOKIE_NAME}=${serializeConsentCookie(state)}`,
    'Path=/',
    `Max-Age=${options.maxAge ?? CONSENT_COOKIE_MAX_AGE}`,
    'SameSite=Lax',
  ]

  const domain = resolveConsentCookieDomain(options.hostname)
  if (domain !== null) parts.push(`Domain=${domain}`)
  if (options.secure === true) parts.push('Secure')

  return parts.join('; ')
}

/**
 * String para borrar la cookie. Repite los atributos de escritura (`Domain` y
 * `Path`) porque un `Max-Age=0` con otro `Domain` no borra nada.
 */
export function buildConsentCookieDeletion(options: ConsentCookieOptions = {}): string {
  return buildConsentCookie(NO_CONSENT, { ...options, maxAge: 0 })
}
