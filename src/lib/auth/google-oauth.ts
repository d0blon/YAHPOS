/**
 * Flujo OAuth 2.0 directo contra Google (OpenID Connect) para el login de
 * YHAPOS!.
 *
 * Diferencias con el flujo hospedado por Supabase (`signInWithOAuth`):
 *   - El `redirect_uri` que se registra en Google Cloud es el de la app
 *     (`https://yahpos.cl/api/auth/callback`), no el de `*.supabase.co`.
 *   - Este módulo intercambia el `code`, valida el `id_token` (firma RS256 con
 *     el JWKS de Google, `iss`, `aud`, `exp`, `nonce`) y recién después pide a
 *     Supabase que emita la sesión (`signInWithIdToken`), de modo que RLS y las
 *     cookies existentes siguen funcionando igual.
 *
 * Reglas duras:
 *   - Sin secretos hardcodeados: todo sale de `process.env`.
 *   - Ningún error de este módulo incluye tokens, `client_secret` ni cuerpos de
 *     respuesta de Google; solo códigos de motivo.
 */

import { createPublicKey, verify as verifySignature } from 'node:crypto'
import { getRootOriginSafe } from '@/lib/config/root-origin'

export const GOOGLE_CLIENT_ID_ENV = 'GOOGLE_CLIENT_ID'
export const GOOGLE_CLIENT_SECRET_ENV = 'GOOGLE_CLIENT_SECRET'
export const OAUTH_REDIRECT_URI_ENV = 'OAUTH_REDIRECT_URI'

export const GOOGLE_AUTHORIZATION_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
export const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
export const GOOGLE_JWKS_URI = 'https://www.googleapis.com/oauth2/v3/certs'
export const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'] as const
export const GOOGLE_OAUTH_SCOPES = ['openid', 'email', 'profile'] as const

export const CALLBACK_PATH = '/api/auth/callback'

const JWKS_CACHE_MS = 60 * 60 * 1000
const CLOCK_SKEW_SECONDS = 60
const MAX_TOKEN_LENGTH = 8192

export type GoogleOAuthSource = Readonly<Record<string, string | undefined>>

export type GoogleOAuthConfig = {
  clientId: string
  clientSecret: string
  redirectUri: string
}

export type GoogleIdentity = {
  sub: string
  email: string
  emailVerified: true
  name: string | null
}

export type GoogleOAuthConfigResult =
  | { ok: true; config: GoogleOAuthConfig }
  | { ok: false; missing: string[]; redirectUri: string | null }

export type CodeExchangeFailure =
  | 'missing_code'
  | 'invalid_grant'
  | 'network_error'
  | 'http_error'
  | 'bad_response'

export type IdTokenFailure =
  | 'bad_format'
  | 'unknown_key'
  | 'bad_signature'
  | 'bad_issuer'
  | 'bad_audience'
  | 'expired'
  | 'bad_nonce'
  | 'email_unverified'
  | 'missing_claim'
  | 'jwks_unavailable'

type GoogleJwk = { kid?: string; kty?: string; n?: string; e?: string; alg?: string }

type IdTokenClaims = {
  iss?: unknown
  aud?: unknown
  exp?: unknown
  iat?: unknown
  nonce?: unknown
  sub?: unknown
  email?: unknown
  email_verified?: unknown
  name?: unknown
}

let cachedJwks: { keys: GoogleJwk[]; expiresAt: number } | null = null

/**
 * `OAUTH_REDIRECT_URI` si está definida (debe coincidir EXACTA con la registrada
 * en Google); si no, se deriva del origin raíz. Cualquier valor que no apunte a
 * `/api/auth/callback` se descarta para no abrir un redirect arbitrario.
 */
export function resolveGoogleRedirectUri(
  source: GoogleOAuthSource = process.env,
  rootOrigin: string | null = getRootOriginSafe()
): string | null {
  const configured = source[OAUTH_REDIRECT_URI_ENV]
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return normalizeRedirectUri(configured.trim())
  }
  if (rootOrigin === null) return null
  return normalizeRedirectUri(`${rootOrigin}${CALLBACK_PATH}`)
}

export function normalizeRedirectUri(raw: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  if (parsed.username.length > 0 || parsed.password.length > 0) return null
  if (parsed.search.length > 0 || parsed.hash.length > 0) return null
  if (!parsed.pathname.endsWith(CALLBACK_PATH)) return null
  return parsed.toString()
}

/**
 * Config completa del cliente OAuth. Devuelve los NOMBRES que faltan (nunca los
 * valores) para que el reporte de error sea accionable sin filtrar secretos.
 */
export function readGoogleOAuthConfig(options: {
  source?: GoogleOAuthSource
  rootOrigin?: string | null
} = {}): GoogleOAuthConfigResult {
  const source = options.source ?? process.env
  const redirectUri = resolveGoogleRedirectUri(
    source,
    options.rootOrigin === undefined ? getRootOriginSafe() : options.rootOrigin
  )

  const clientId = (source[GOOGLE_CLIENT_ID_ENV] ?? '').trim()
  const clientSecret = (source[GOOGLE_CLIENT_SECRET_ENV] ?? '').trim()

  const missing: string[] = []
  if (clientId.length === 0) missing.push(GOOGLE_CLIENT_ID_ENV)
  if (clientSecret.length === 0) missing.push(GOOGLE_CLIENT_SECRET_ENV)
  if (redirectUri === null) missing.push(OAUTH_REDIRECT_URI_ENV)

  if (missing.length > 0 || redirectUri === null) {
    return { ok: false, missing, redirectUri }
  }

  return { ok: true, config: { clientId, clientSecret, redirectUri } }
}

/** URL de autorización con exactamente los 3 scopes básicos. */
export function buildGoogleAuthorizationUrl(
  config: GoogleOAuthConfig,
  params: { state: string; nonce: string }
): string {
  const url = new URL(GOOGLE_AUTHORIZATION_ENDPOINT)
  url.searchParams.set('client_id', config.clientId)
  url.searchParams.set('redirect_uri', config.redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', GOOGLE_OAUTH_SCOPES.join(' '))
  url.searchParams.set('state', params.state)
  url.searchParams.set('nonce', params.nonce)
  url.searchParams.set('prompt', 'select_account')
  url.searchParams.set('include_granted_scopes', 'true')
  return url.toString()
}

type TokenResponse = {
  id_token?: unknown
  access_token?: unknown
  error?: unknown
  error_description?: unknown
}

/**
 * Intercambia el `code` por tokens en el endpoint de Google. El cuerpo de error
 * de Google no se propaga (puede traer detalles del cliente); solo el código.
 */
export async function exchangeGoogleAuthorizationCode(options: {
  config: GoogleOAuthConfig
  code: string | null
  fetchImpl?: typeof fetch
}): Promise<
  | { ok: true; idToken: string; accessToken: string | null }
  | { ok: false; reason: CodeExchangeFailure; status?: number }
> {
  if (typeof options.code !== 'string' || options.code.length === 0) {
    return { ok: false, reason: 'missing_code' }
  }

  const fetchImpl = options.fetchImpl ?? fetch
  const body = new URLSearchParams({
    code: options.code,
    client_id: options.config.clientId,
    client_secret: options.config.clientSecret,
    redirect_uri: options.config.redirectUri,
    grant_type: 'authorization_code',
  })

  let response: Response
  try {
    response = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      cache: 'no-store',
    })
  } catch {
    return { ok: false, reason: 'network_error' }
  }

  let payload: TokenResponse
  try {
    payload = (await response.json()) as TokenResponse
  } catch {
    return { ok: false, reason: 'bad_response', status: response.status }
  }

  if (!response.ok) {
    const errorCode = typeof payload.error === 'string' ? payload.error : ''
    return {
      ok: false,
      reason: errorCode === 'invalid_grant' ? 'invalid_grant' : 'http_error',
      status: response.status,
    }
  }

  if (typeof payload.id_token !== 'string' || payload.id_token.length === 0) {
    return { ok: false, reason: 'bad_response', status: response.status }
  }

  return {
    ok: true,
    idToken: payload.id_token,
    accessToken: typeof payload.access_token === 'string' ? payload.access_token : null,
  }
}

async function loadJwks(fetchImpl: typeof fetch, now: number): Promise<GoogleJwk[]> {
  if (cachedJwks !== null && cachedJwks.expiresAt > now) return cachedJwks.keys

  let response: Response
  try {
    response = await fetchImpl(GOOGLE_JWKS_URI, { cache: 'no-store' })
  } catch {
    return []
  }
  if (!response.ok) return []

  const payload = (await response.json()) as { keys?: unknown }
  if (!Array.isArray(payload.keys)) return []

  const keys = payload.keys.filter(
    (key): key is GoogleJwk => typeof key === 'object' && key !== null
  )
  cachedJwks = { keys, expiresAt: now + JWKS_CACHE_MS }
  return keys
}

function decodeSegment(segment: string): unknown {
  try {
    return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'))
  } catch {
    return null
  }
}

function audienceMatches(aud: unknown, clientId: string): boolean {
  if (typeof aud === 'string') return aud === clientId
  if (Array.isArray(aud)) return aud.includes(clientId)
  return false
}

/**
 * Valida el `id_token` contra el JWKS de Google y las reglas OIDC mínimas.
 * `jwks`/`now` son inyectables para tests (sin red y sin reloj real).
 */
export async function verifyGoogleIdToken(options: {
  idToken: string
  clientId: string
  nonce: string
  fetchImpl?: typeof fetch
  now?: number
  jwks?: GoogleJwk[]
}): Promise<{ ok: true; identity: GoogleIdentity } | { ok: false; reason: IdTokenFailure }> {
  const { idToken, clientId, nonce } = options
  const now = options.now ?? Math.floor(Date.now() / 1000)
  const fetchImpl = options.fetchImpl ?? fetch

  if (typeof idToken !== 'string' || idToken.length === 0 || idToken.length > MAX_TOKEN_LENGTH) {
    return { ok: false, reason: 'bad_format' }
  }

  const segments = idToken.split('.')
  if (segments.length !== 3) return { ok: false, reason: 'bad_format' }
  const [headerSegment, payloadSegment, signatureSegment] = segments

  const header = decodeSegment(headerSegment) as { alg?: unknown; kid?: unknown } | null
  if (header === null || header.alg !== 'RS256' || typeof header.kid !== 'string') {
    return { ok: false, reason: 'bad_format' }
  }

  const keys = options.jwks ?? (await loadJwks(fetchImpl, now))
  if (keys.length === 0) return { ok: false, reason: 'jwks_unavailable' }

  const jwk = keys.find((key) => key.kid === header.kid)
  if (jwk === undefined) return { ok: false, reason: 'unknown_key' }
  if (jwk.kty !== 'RSA' || typeof jwk.n !== 'string' || typeof jwk.e !== 'string') {
    return { ok: false, reason: 'unknown_key' }
  }

  let signatureValid = false
  try {
    const publicKey = createPublicKey({ key: { kty: 'RSA', n: jwk.n, e: jwk.e }, format: 'jwk' })
    signatureValid = verifySignature(
      'RSA-SHA256',
      Buffer.from(`${headerSegment}.${payloadSegment}`, 'utf8'),
      publicKey,
      Buffer.from(signatureSegment, 'base64url')
    )
  } catch {
    signatureValid = false
  }
  if (!signatureValid) return { ok: false, reason: 'bad_signature' }

  const claims = decodeSegment(payloadSegment) as IdTokenClaims | null
  if (claims === null || typeof claims !== 'object') return { ok: false, reason: 'bad_format' }

  if (typeof claims.iss !== 'string' || !GOOGLE_ISSUERS.includes(claims.iss as (typeof GOOGLE_ISSUERS)[number])) {
    return { ok: false, reason: 'bad_issuer' }
  }
  if (!audienceMatches(claims.aud, clientId)) return { ok: false, reason: 'bad_audience' }
  if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp)) return { ok: false, reason: 'expired' }
  if (claims.exp + CLOCK_SKEW_SECONDS <= now) return { ok: false, reason: 'expired' }
  if (typeof claims.iat === 'number' && claims.iat - CLOCK_SKEW_SECONDS > now) {
    return { ok: false, reason: 'bad_format' }
  }
  if (typeof claims.nonce !== 'string' || claims.nonce !== nonce) return { ok: false, reason: 'bad_nonce' }

  if (typeof claims.sub !== 'string' || claims.sub.length === 0) return { ok: false, reason: 'missing_claim' }
  if (typeof claims.email !== 'string' || !claims.email.includes('@')) return { ok: false, reason: 'missing_claim' }
  if (claims.email_verified !== true && claims.email_verified !== 'true') {
    return { ok: false, reason: 'email_unverified' }
  }

  return {
    ok: true,
    identity: {
      sub: claims.sub,
      email: claims.email,
      emailVerified: true,
      name: typeof claims.name === 'string' && claims.name.trim().length > 0 ? claims.name.trim() : null,
    },
  }
}

/** Solo para tests: descarta el JWKS memorizado. */
export function resetGoogleJwksCache(): void {
  cachedJwks = null
}
