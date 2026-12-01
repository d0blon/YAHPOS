/**
 * `state` de OAuth firmado (CSRF + anti-tampering) para el flujo directo con
 * Google.
 *
 * El `state` viaja en la URL de autorización y vuelve en el callback, así que es
 * dato controlado por el atacante. Se firma con HMAC-SHA256 usando
 * `SESSION_SECRET` y además se ata a una cookie `HttpOnly` del navegador que
 * inició el flujo: para completar el login hace falta (a) firma válida, (b) no
 * expirado y (c) que el `state` recibido sea idéntico al de la cookie. Eso cubre
 * login-CSRF sin necesitar estado en servidor.
 *
 * Lo que va firmado dentro (nunca en claro en la URL):
 *   - `nonce`      → se manda a Google y se exige en el `id_token`.
 *   - `next`       → ruta interna posterior al login, ya sanitizada.
 *   - `fromOrigin` → origin de la tienda que inició el flujo, ya validado.
 */

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const SESSION_SECRET_ENV = 'SESSION_SECRET'
export const OAUTH_STATE_COOKIE = 'yahpos-oauth-state'
export const OAUTH_STATE_TTL_SECONDS = 600
export const OAUTH_STATE_SECRET_MIN_LENGTH = 32

const STATE_VERSION = 'v1'
const MAX_NEXT_LENGTH = 2048
const MAX_ORIGIN_LENGTH = 512
const SIGNATURE_PATTERN = /^[A-Za-z0-9_-]{43}$/
const BODY_PATTERN = /^[A-Za-z0-9_-]{16,4096}$/

export type OAuthStateSource = Readonly<Record<string, string | undefined>>

export type OAuthStatePayload = {
  nonce: string
  next: string
  fromOrigin: string | null
}

type SealedEnvelope = {
  v: string
  n: string
  x: number
  nx: string
  fo: string | null
}

/** Secreto de firma del `state`. `null` si falta o es demasiado corto. */
export function getOAuthStateSecret(source: OAuthStateSource = process.env): string | null {
  const raw = source[SESSION_SECRET_ENV]
  if (typeof raw !== 'string') return null
  const value = raw.trim()
  if (value.length < OAUTH_STATE_SECRET_MIN_LENGTH) return null
  return value
}

export function createOAuthNonce(): string {
  return randomBytes(32).toString('base64url')
}

function sign(body: string, secret: string): string {
  return createHmac('sha256', secret).update(body).digest('base64url')
}

function safeEqual(expected: string, received: string): boolean {
  const a = Buffer.from(expected, 'utf8')
  const b = Buffer.from(received, 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export function nowInSeconds(): number {
  return Math.floor(Date.now() / 1000)
}

/**
 * Serializa y firma el `state`. Devuelve `null` si el payload no cumple el
 * contrato (next no interno, origin absurdo), en vez de firmar basura.
 */
export function sealOAuthState(
  payload: OAuthStatePayload,
  secret: string,
  issuedAt: number = nowInSeconds()
): string | null {
  if (secret.length < OAUTH_STATE_SECRET_MIN_LENGTH) return null
  if (typeof payload.next !== 'string') return null
  if (payload.next.length > MAX_NEXT_LENGTH) return null
  if (!payload.next.startsWith('/') || payload.next.startsWith('//')) return null
  if (payload.fromOrigin !== null) {
    if (payload.fromOrigin.length > MAX_ORIGIN_LENGTH) return null
    if (!/^https?:\/\/[^\s/]+$/.test(payload.fromOrigin)) return null
  }
  if (payload.nonce.length < 16 || payload.nonce.length > 128) return null

  const envelope: SealedEnvelope = {
    v: STATE_VERSION,
    n: payload.nonce,
    x: issuedAt + OAUTH_STATE_TTL_SECONDS,
    nx: payload.next,
    fo: payload.fromOrigin,
  }

  const body = Buffer.from(JSON.stringify(envelope), 'utf8').toString('base64url')
  return `${body}.${sign(body, secret)}`
}

/**
 * Verifica firma, versión y expiración. Devuelve el payload o `null`; nunca
 * lanza y nunca usa comparación de strings no constante para la firma.
 */
export function openOAuthState(
  sealed: string | null | undefined,
  secret: string | null | undefined,
  currentTime: number = nowInSeconds()
): OAuthStatePayload | null {
  if (typeof sealed !== 'string' || sealed.length === 0 || sealed.length > 5000) return null
  if (typeof secret !== 'string' || secret.length < OAUTH_STATE_SECRET_MIN_LENGTH) return null

  const separator = sealed.indexOf('.')
  if (separator <= 0) return null
  const body = sealed.slice(0, separator)
  const signature = sealed.slice(separator + 1)
  if (!BODY_PATTERN.test(body) || !SIGNATURE_PATTERN.test(signature)) return null

  if (!safeEqual(sign(body, secret), signature)) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null

  const envelope = parsed as Partial<SealedEnvelope>
  if (envelope.v !== STATE_VERSION) return null
  if (typeof envelope.x !== 'number' || !Number.isFinite(envelope.x)) return null
  if (envelope.x <= currentTime) return null
  if (typeof envelope.n !== 'string' || envelope.n.length < 16 || envelope.n.length > 128) return null
  if (typeof envelope.nx !== 'string' || envelope.nx.length > MAX_NEXT_LENGTH) return null
  if (!envelope.nx.startsWith('/') || envelope.nx.startsWith('//')) return null

  const fromOrigin = envelope.fo ?? null
  if (fromOrigin !== null) {
    if (typeof fromOrigin !== 'string' || fromOrigin.length > MAX_ORIGIN_LENGTH) return null
    if (!/^https?:\/\/[^\s/]+$/.test(fromOrigin)) return null
  }

  return { nonce: envelope.n, next: envelope.nx, fromOrigin }
}

/**
 * Chequeo de forma, sin secreto, para discriminar el flujo directo del flujo
 * hospedado por Supabase en `/api/auth/callback` (Supabase no agrega `state`).
 */
export function looksLikeSealedOAuthState(value: string | null | undefined): boolean {
  if (typeof value !== 'string') return false
  const separator = value.indexOf('.')
  if (separator <= 0) return false
  return BODY_PATTERN.test(value.slice(0, separator)) && SIGNATURE_PATTERN.test(value.slice(separator + 1))
}
