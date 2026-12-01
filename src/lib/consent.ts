import crypto from 'crypto'

/**
 * Utilidades del consentimiento de cookies (Ley 21.719).
 *
 * Reglas de privacidad del módulo:
 *  - Nunca se guarda la IP ni el user-agent en claro. Ambos se reducen a un
 *    HMAC-SHA256 (hex de 64) con `CONSENT_HASH_SECRET` como pimienta. Sin la
 *    pimienta no se puede revertir el hash por fuerza bruta barata.
 *  - En producción, si falta `CONSENT_HASH_SECRET` se falla CERRADO: la ruta
 *    responde 503 y no se registra el consentimiento (mejor no registrar que
 *    registrar un identificador reversible).
 *  - En desarrollo/test se usa una pimienta fija, con un warning único, para no
 *    romper el banner local.
 */

export const CONSENT_COOKIE_NAME = 'yahpos_consent'

/** Vida de la cookie-puntero al registro (no de la retención en la base). */
export const CONSENT_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365

/** Política de retención del registro: 24 meses. */
export const CONSENT_RETENTION_DAYS = 730

/** Piso de la función SQL `purge_expired_cookie_consents`. */
export const CONSENT_RETENTION_MIN_DAYS = 30

export const CONSENT_HASH_SECRET_ENV_VAR = 'CONSENT_HASH_SECRET'

/** Longitud mínima de la pimienta; menor a esto se considera no configurada. */
export const CONSENT_HASH_SECRET_MIN_LENGTH = 32

/** Forma del `id` almacenado en la cookie (uuid). */
export const CONSENT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const CONSENT_CATEGORY_KEYS = ['necessary', 'preferences', 'analytics', 'marketing'] as const

const DOMAIN_LABEL_PATTERN = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/

const DEV_HASH_SECRET = 'yahpos-dev-consent-pepper-not-for-production'

export class ConsentHashingUnavailableError extends Error {
  constructor(message = `${CONSENT_HASH_SECRET_ENV_VAR} no configurada o demasiado corta`) {
    super(message)
    this.name = 'ConsentHashingUnavailableError'
  }
}

type EnvSource = Readonly<Record<string, string | undefined>>

/**
 * Resuelve la pimienta del HMAC. En producción devuelve `null` si no está
 * configurada (=> fail-closed en la ruta). Fuera de producción usa un fallback
 * fijo para que el entorno local siga funcionando.
 */
export function resolveConsentHashSecret(
  source: EnvSource = process.env,
  nodeEnv: string | undefined = process.env.NODE_ENV
): string | null {
  const raw = (source[CONSENT_HASH_SECRET_ENV_VAR] ?? '').trim()
  if (raw.length >= CONSENT_HASH_SECRET_MIN_LENGTH) return raw
  if (nodeEnv === 'production') return null
  return DEV_HASH_SECRET
}

/**
 * HMAC-SHA256 hex del identificador. `kind` separa dominios ("ip:" vs "ua:")
 * para que el mismo valor en ambos campos no produzca el mismo hash.
 */
export function hashConsentIdentifier(
  kind: 'ip' | 'ua',
  value: string,
  secret: string | null = resolveConsentHashSecret()
): string {
  if (!secret) throw new ConsentHashingUnavailableError()
  return crypto.createHmac('sha256', secret).update(`${kind}:${value}`, 'utf8').digest('hex')
}

/**
 * Normaliza el header `Host` a un dominio comparable: minúsculas, sin puerto,
 * sin punto final. Devuelve `null` si no es un hostname válido (incluye
 * literales IPv6, que no son dominios de tienda).
 */
export function normalizeDomain(hostHeader: string | null | undefined): string | null {
  if (typeof hostHeader !== 'string') return null
  let host = hostHeader.trim().toLowerCase()
  if (!host) return null
  if (host.startsWith('[')) return null

  const colon = host.lastIndexOf(':')
  if (colon !== -1) {
    const port = host.slice(colon + 1)
    if (!/^\d{1,5}$/.test(port)) return null
    host = host.slice(0, colon)
  }

  host = host.replace(/\.+$/, '')
  if (!host || host.length > 253) return null

  const labels = host.split('.')
  if (labels.some((label) => !DOMAIN_LABEL_PATTERN.test(label))) return null
  return host
}

/** Lee una cookie del header `Cookie` sin depender de `NextRequest`. */
export function readConsentCookie(
  cookieHeader: string | null,
  name: string = CONSENT_COOKIE_NAME
): string | null {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=')
    if (separator === -1) continue
    if (part.slice(0, separator).trim() !== name) continue
    const raw = part.slice(separator + 1).trim()
    if (!raw) return null
    try {
      return decodeURIComponent(raw)
    } catch {
      return raw
    }
  }
  return null
}

/** Opciones de la cookie-puntero (httpOnly: no la toca JS del cliente). */
export function consentCookieOptions(nodeEnv: string | undefined = process.env.NODE_ENV) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: nodeEnv === 'production',
    path: '/',
    maxAge: CONSENT_COOKIE_MAX_AGE_SECONDS,
  }
}

/**
 * Un consentimiento fuera de la ventana de retención se trata como inexistente:
 * el banner vuelve a pedirlo en lugar de confiar en un registro que la política
 * ya considera vencido.
 */
export function isConsentExpired(
  acceptedAt: string,
  nowMs: number = Date.now(),
  retentionDays: number = CONSENT_RETENTION_DAYS
): boolean {
  const accepted = Date.parse(acceptedAt)
  if (!Number.isFinite(accepted)) return true
  return nowMs - accepted > retentionDays * 86_400_000
}
