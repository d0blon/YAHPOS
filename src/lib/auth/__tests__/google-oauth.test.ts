/** @jest-environment node */

import { generateKeyPairSync, sign as signPayload, type KeyObject } from 'node:crypto'
import {
  buildGoogleAuthorizationUrl,
  GOOGLE_CLIENT_ID_ENV,
  GOOGLE_CLIENT_SECRET_ENV,
  GOOGLE_ISSUERS,
  GOOGLE_OAUTH_SCOPES,
  GOOGLE_TOKEN_ENDPOINT,
  normalizeRedirectUri,
  OAUTH_REDIRECT_URI_ENV,
  readGoogleOAuthConfig,
  resetGoogleJwksCache,
  resolveGoogleRedirectUri,
  verifyGoogleIdToken,
  exchangeGoogleAuthorizationCode,
} from '../google-oauth'

const CLIENT_ID = '1234567890-abcdef.apps.googleusercontent.com'
const CLIENT_SECRET = 'GOCSPX-secreto-de-pruebas-1234567890'
const ROOT = 'https://yahpos.cl'
const NONCE = 'nonce-de-pruebas-1234567890'
const KID = 'clave-de-pruebas'

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const otherKeys = generateKeyPairSync('rsa', { modulusLength: 2048 })

function base64url(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url')
}

function jwkFor(key: KeyObject, kid = KID) {
  const jwk = key.export({ format: 'jwk' })
  return { ...jwk, kid, alg: 'RS256', use: 'sig' }
}

const JWKS = [jwkFor(publicKey)]

const nowSeconds = () => Math.floor(Date.now() / 1000)

function makeIdToken(claims: Record<string, unknown>, options: { key?: KeyObject; kid?: string } = {}) {
  const header = base64url(JSON.stringify({ alg: 'RS256', kid: options.kid ?? KID, typ: 'JWT' }))
  const body = base64url(JSON.stringify(claims))
  const signature = signPayload(
    'RSA-SHA256',
    Buffer.from(`${header}.${body}`, 'utf8'),
    options.key ?? privateKey
  ).toString('base64url')
  return `${header}.${body}.${signature}`
}

function validClaims(overrides: Record<string, unknown> = {}) {
  return {
    iss: GOOGLE_ISSUERS[0],
    aud: CLIENT_ID,
    sub: 'google-sub-123',
    email: 'ana@yahpos.cl',
    email_verified: true,
    name: 'Ana Pérez',
    nonce: NONCE,
    iat: nowSeconds(),
    exp: nowSeconds() + 3600,
    ...overrides,
  }
}

const config = { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, redirectUri: 'https://yahpos.cl/api/auth/callback' }

describe('resolveGoogleRedirectUri', () => {
  it('usa OAUTH_REDIRECT_URI tal cual cuando está definida', () => {
    expect(
      resolveGoogleRedirectUri({ [OAUTH_REDIRECT_URI_ENV]: 'https://yahpos.cl/api/auth/callback' }, null)
    ).toBe('https://yahpos.cl/api/auth/callback')
  })

  it('deriva del root origin en localhost sin cambiar código', () => {
    expect(resolveGoogleRedirectUri({}, 'http://localhost:3000')).toBe(
      'http://localhost:3000/api/auth/callback'
    )
    expect(resolveGoogleRedirectUri({}, ROOT)).toBe('https://yahpos.cl/api/auth/callback')
  })

  it('descarta redirect URIs que no apunten al callback o que traigan query/hash', () => {
    expect(resolveGoogleRedirectUri({ [OAUTH_REDIRECT_URI_ENV]: 'https://evil.test/steal' }, ROOT)).toBeNull()
    expect(
      resolveGoogleRedirectUri({ [OAUTH_REDIRECT_URI_ENV]: 'https://yahpos.cl/api/auth/callback?x=1' }, ROOT)
    ).toBeNull()
    expect(
      resolveGoogleRedirectUri({ [OAUTH_REDIRECT_URI_ENV]: 'ftp://yahpos.cl/api/auth/callback' }, ROOT)
    ).toBeNull()
    expect(normalizeRedirectUri('no-es-url')).toBeNull()
  })
})

describe('readGoogleOAuthConfig', () => {
  it('lista los nombres faltantes sin exponer valores', () => {
    const result = readGoogleOAuthConfig({ source: {}, rootOrigin: null })
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error('debía fallar')
    expect(result.missing).toEqual([
      GOOGLE_CLIENT_ID_ENV,
      GOOGLE_CLIENT_SECRET_ENV,
      OAUTH_REDIRECT_URI_ENV,
    ])
  })

  it('devuelve la config completa', () => {
    const result = readGoogleOAuthConfig({
      source: {
        [GOOGLE_CLIENT_ID_ENV]: CLIENT_ID,
        [GOOGLE_CLIENT_SECRET_ENV]: CLIENT_SECRET,
        [OAUTH_REDIRECT_URI_ENV]: 'https://yahpos.cl/api/auth/callback',
      },
      rootOrigin: null,
    })
    expect(result).toEqual({ ok: true, config })
  })
})

describe('buildGoogleAuthorizationUrl', () => {
  it('pide exactamente openid, email y profile con state y nonce', () => {
    const url = new URL(buildGoogleAuthorizationUrl(config, { state: 'state-firmado', nonce: NONCE }))

    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(url.searchParams.get('client_id')).toBe(CLIENT_ID)
    expect(url.searchParams.get('redirect_uri')).toBe(config.redirectUri)
    expect(url.searchParams.get('response_type')).toBe('code')
    expect(url.searchParams.get('scope')).toBe('openid email profile')
    expect(url.searchParams.get('scope')?.split(' ')).toEqual([...GOOGLE_OAUTH_SCOPES])
    expect(url.searchParams.get('state')).toBe('state-firmado')
    expect(url.searchParams.get('nonce')).toBe(NONCE)
    expect(url.searchParams.get('prompt')).toBe('select_account')
  })
})

describe('exchangeGoogleAuthorizationCode', () => {
  it('intercambia el code en el endpoint de Google', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id_token: 'id.token.jwt', access_token: 'ya29.access' }),
    })

    const result = await exchangeGoogleAuthorizationCode({ config, code: 'code-123', fetchImpl })
    expect(result).toEqual({ ok: true, idToken: 'id.token.jwt', accessToken: 'ya29.access' })

    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe(GOOGLE_TOKEN_ENDPOINT)
    const body = new URLSearchParams(init.body)
    expect(body.get('code')).toBe('code-123')
    expect(body.get('redirect_uri')).toBe(config.redirectUri)
    expect(body.get('grant_type')).toBe('authorization_code')
  })

  it('distingue code expirado (invalid_grant) de otros errores', async () => {
    const expired = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error: 'invalid_grant' }),
    })
    await expect(
      exchangeGoogleAuthorizationCode({ config, code: 'viejo', fetchImpl: expired })
    ).resolves.toEqual({ ok: false, reason: 'invalid_grant', status: 400 })

    const caido = jest.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({ error: 'backend_error', error_description: 'detalle interno' }),
    })
    await expect(
      exchangeGoogleAuthorizationCode({ config, code: 'x', fetchImpl: caido })
    ).resolves.toEqual({ ok: false, reason: 'http_error', status: 503 })

    const red = jest.fn().mockRejectedValue(new Error('ECONNRESET'))
    await expect(
      exchangeGoogleAuthorizationCode({ config, code: 'x', fetchImpl: red })
    ).resolves.toEqual({ ok: false, reason: 'network_error' })
  })

  it('falla cerrado si no hay code', async () => {
    await expect(
      exchangeGoogleAuthorizationCode({ config, code: null })
    ).resolves.toEqual({ ok: false, reason: 'missing_code' })
  })
})

describe('verifyGoogleIdToken', () => {
  beforeEach(() => {
    resetGoogleJwksCache()
  })

  const verify = (idToken: string, nonce = NONCE, jwks = JWKS) =>
    verifyGoogleIdToken({ idToken, clientId: CLIENT_ID, nonce, now: nowSeconds(), jwks })

  it('acepta un id_token válido y extrae sub, email y name', async () => {
    await expect(verify(makeIdToken(validClaims()))).resolves.toEqual({
      ok: true,
      identity: {
        sub: 'google-sub-123',
        email: 'ana@yahpos.cl',
        emailVerified: true,
        name: 'Ana Pérez',
      },
    })
  })

  it('rechaza firma inválida y kid desconocido', async () => {
    await expect(
      verify(makeIdToken(validClaims(), { key: otherKeys.privateKey }))
    ).resolves.toEqual({ ok: false, reason: 'bad_signature' })

    await expect(verify(makeIdToken(validClaims(), { kid: 'otro-kid' }))).resolves.toEqual({
      ok: false,
      reason: 'unknown_key',
    })
  })

  it('rechaza issuer y audience ajenos', async () => {
    await expect(verify(makeIdToken(validClaims({ iss: 'https://evil.test' })))).resolves.toEqual({
      ok: false,
      reason: 'bad_issuer',
    })
    await expect(verify(makeIdToken(validClaims({ aud: 'otro-cliente' })))).resolves.toEqual({
      ok: false,
      reason: 'bad_audience',
    })
  })

  it('rechaza token expirado y nonce que no corresponde', async () => {
    await expect(verify(makeIdToken(validClaims({ exp: nowSeconds() - 600 })))).resolves.toEqual({
      ok: false,
      reason: 'expired',
    })
    await expect(verify(makeIdToken(validClaims()))).resolves.toMatchObject({ ok: true })
    await expect(verify(makeIdToken(validClaims()), 'otro-nonce')).resolves.toEqual({
      ok: false,
      reason: 'bad_nonce',
    })
  })

  it('rechaza email no verificado y claims faltantes', async () => {
    await expect(verify(makeIdToken(validClaims({ email_verified: false })))).resolves.toEqual({
      ok: false,
      reason: 'email_unverified',
    })
    await expect(verify(makeIdToken(validClaims({ email: undefined })))).resolves.toEqual({
      ok: false,
      reason: 'missing_claim',
    })
  })

  it('rechaza tokens mal formados y JWKS vacío', async () => {
    await expect(verify('no-es-jwt')).resolves.toEqual({ ok: false, reason: 'bad_format' })
    await expect(verify(makeIdToken(validClaims()), NONCE, [])).resolves.toEqual({
      ok: false,
      reason: 'jwks_unavailable',
    })
  })
})
