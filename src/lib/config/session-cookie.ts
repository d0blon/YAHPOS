/**
 * Política única de cookies de sesión para YHAPOS!.
 *
 * El login se concentra en el dominio raíz (`NEXT_PUBLIC_ROOT_ORIGIN`) y la
 * sesión debe reconocerse también en los subdominios (`*.yahpos.cl`). Eso solo
 * funciona si TODOS los escritores de cookies de auth (route handlers, proxy y
 * cliente de navegador) usan el mismo `Domain`; si uno escribe host-only y otro
 * escribe con dominio, el navegador guarda dos cookies con el mismo nombre y la
 * sesión se parte.
 *
 * `NEXT_PUBLIC_SESSION_COOKIE_DOMAIN` es explícita a propósito:
 *   - producción  → `.yahpos.cl` (apex + subdominios)
 *   - localhost   → vacía (cookie host-only; el navegador rechaza `Domain=localhost`)
 *   - staging     → su propio sufijo (p. ej. `.staging.yahpos.cl`) para no
 *                   compartir sesión con producción
 *
 * Lleva prefijo `NEXT_PUBLIC_` porque el cliente de navegador de Supabase
 * (`src/lib/supabase.ts`) también la necesita: Next solo inlinea en el bundle
 * las variables con ese prefijo. No es un secreto (viaja visible en `Set-Cookie`).
 *
 * No se deriva del host de la request porque un valor derivado cambiaría el
 * comportamiento entre subdominios (y `.vercel.app` está en la lista de
 * sufijos públicos donde el navegador prohíbe `Domain`).
 */

export const SESSION_COOKIE_DOMAIN_ENV = 'NEXT_PUBLIC_SESSION_COOKIE_DOMAIN'

const HOST_LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/

export type SessionCookieSource = Readonly<Record<string, string | undefined>>

export type SessionCookieOptions = {
  path: string
  sameSite: 'lax'
  secure: boolean
  domain?: string
}

function isIpLiteral(value: string): boolean {
  const host = value.replace(/^\[/, '').replace(/\]$/, '')
  return IPV4.test(host) || host.includes(':')
}

/**
 * Normaliza el valor de `SESSION_COOKIE_DOMAIN` a la forma `.<dominio>`.
 * Devuelve `null` cuando el valor está vacío o no es un dominio utilizable
 * (scheme, path, puerto, IP, `localhost`, un solo label). Nunca lanza: la
 * ausencia de dominio es un modo válido (cookie host-only).
 */
export function normalizeSessionCookieDomain(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null

  const value = raw.trim().replace(/^\.+/, '')
  if (value.length === 0 || value.length > 253) return null
  if (/[\s/\\@:?#]/.test(value)) return null
  if (isIpLiteral(value)) return null

  const lower = value.toLowerCase()
  if (lower === 'localhost' || lower.endsWith('.localhost')) return null

  const labels = lower.split('.')
  if (labels.length < 2) return null
  if (!labels.every((label) => HOST_LABEL.test(label))) return null

  return `.${lower}`
}

/** Dominio configurado para las cookies de sesión, o `null` si son host-only. */
export function getSessionCookieDomain(source?: SessionCookieSource): string | null {
  // Miembro explícito (no índice dinámico): Next solo inlinea en el bundle del
  // navegador las referencias literales `process.env.NEXT_PUBLIC_*`.
  if (source === undefined) {
    return normalizeSessionCookieDomain(process.env.NEXT_PUBLIC_SESSION_COOKIE_DOMAIN)
  }
  return normalizeSessionCookieDomain(source[SESSION_COOKIE_DOMAIN_ENV])
}

/**
 * Opciones comunes de cookie de sesión: `HttpOnly` NO se incluye aquí porque
 * las cookies de Supabase las lee el cliente de navegador (ver docs/env.md).
 * `Secure` se decide por entorno/protocolo en el llamador.
 */
export function getSessionCookieOptions(options: {
  secure: boolean
  source?: SessionCookieSource
}): SessionCookieOptions {
  const domain = getSessionCookieDomain(options.source)
  return {
    path: '/',
    sameSite: 'lax',
    secure: options.secure,
    ...(domain === null ? {} : { domain }),
  }
}
