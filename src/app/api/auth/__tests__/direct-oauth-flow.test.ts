/** @jest-environment node */

import { generateKeyPairSync, sign as signPayload } from 'node:crypto'
import { createServerClient } from '@supabase/ssr'
import { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase'
import { getRootOrigin } from '@/lib/config/root-origin'
import { GET as loginGet } from '@/app/api/auth/login/route'
import { GET as callbackGet } from '@/app/api/auth/callback/route'
import { GET as ssoGet } from '@/app/api/auth/sso/route'
import {
  createOAuthNonce,
  OAUTH_STATE_COOKIE,
  sealOAuthState,
} from '@/lib/auth/oauth-state'
import { GOOGLE_ISSUERS } from '@/lib/auth/google-oauth'

jest.mock('@/lib/config/root-origin', () => ({ getRootOrigin: jest.fn() }))
jest.mock('@/lib/supabase', () => ({ createClient: jest.fn() }))
jest.mock('@/lib/constants', () => ({ DEVELOPER_EMAILS: [] }))
jest.mock('@supabase/ssr', () => ({ createServerClient: jest.fn() }))

const mockedGetRootOrigin = jest.mocked(getRootOrigin)
const mockedCreateClient = jest.mocked(createClient)
const mockedCreateServerClient = jest.mocked(createServerClient)

const ROOT = 'https://yahpos.cl'
const ROOT_HOST = 'yahpos.cl'
const CLIENT_ID = '1234567890-abcdef.apps.googleusercontent.com'
const CLIENT_SECRET = 'GOCSPX-secreto-de-pruebas-1234567890'
const SESSION_SECRET = 'secreto-de-state-con-mas-de-32-caracteres'

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const KID = 'kid-de-pruebas'
const NONCE = createOAuthNonce()

const nowSeconds = () => Math.floor(Date.now() / 1000)

function base64url(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url')
}

function makeIdToken(overrides: Record<string, unknown> = {}): string {
  const header = base64url(JSON.stringify({ alg: 'RS256', kid: KID, typ: 'JWT' }))
  const body = base64url(
    JSON.stringify({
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
    })
  )
  const signature = signPayload('RSA-SHA256', Buffer.from(`${header}.${body}`, 'utf8'), privateKey)
    .toString('base64url')
  return `${header}.${body}.${signature}`
}

const JWKS = [{ ...publicKey.export({ format: 'jwk' }), kid: KID, alg: 'RS256' }]

type QueryBuilder = {
  select: jest.Mock
  eq: jest.Mock
  not: jest.Mock
  limit: jest.Mock
  single: jest.Mock
  maybeSingle: jest.Mock
  then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise<unknown>
}

function query(result: unknown): QueryBuilder {
  const builder: QueryBuilder = {
    select: jest.fn(),
    eq: jest.fn(),
    not: jest.fn(),
    limit: jest.fn(),
    single: jest.fn().mockResolvedValue({ data: result, error: null }),
    maybeSingle: jest.fn().mockResolvedValue({ data: result, error: null }),
    then: (resolve, reject) => Promise.resolve({ data: result, error: null }).then(resolve, reject),
  }
  builder.select.mockReturnValue(builder)
  builder.eq.mockReturnValue(builder)
  builder.not.mockReturnValue(builder)
  builder.limit.mockReturnValue(builder)
  return builder
}

type CookieToSet = { name: string; value: string; options: Record<string, unknown> }
type ClientOptions = { cookies: { setAll: (cookies: CookieToSet[], headers?: Record<string, string>) => void }; cookieOptions: Record<string, unknown> }

const signInWithIdToken = jest.fn()
const getSession = jest.fn()

function mockSupabaseAuth(options: { error?: { message: string }; emitCookies?: boolean } = {}) {
  let captured: ClientOptions | null = null

  mockedCreateServerClient.mockImplementation(((_url: string, _key: string, opts: ClientOptions) => {
    captured = opts
    return {
      auth: {
        signInWithIdToken: signInWithIdToken.mockImplementation(async () => {
          if (options.error) return { data: { user: null, session: null }, error: options.error }
          if (options.emitCookies) {
            opts.cookies.setAll(
              [{ name: 'sb-pruebas-auth-token', value: 'valor', options: { ...opts.cookieOptions, maxAge: 400 } }],
              { 'Cache-Control': 'private, no-cache, no-store, must-revalidate, max-age=0' }
            )
          }
          return {
            data: {
              user: { id: 'user-1', email: 'ana@yahpos.cl', user_metadata: { full_name: 'Ana Pérez' } },
            },
            error: null,
          }
        }),
        getSession,
      },
      from: jest.fn((table: string) => {
        if (table === 'profiles') return query({ role: 'admin', first_name: 'Ana', store_id: null })
        if (table === 'user_stores') return query([])
        return query(null)
      }),
    }
  }) as unknown as typeof createServerClient)

  return { getCaptured: () => captured }
}

function mockAnonClient() {
  mockedCreateClient.mockResolvedValue({
    auth: {
      exchangeCodeForSession: jest.fn(),
      getSession: jest.fn().mockResolvedValue({ data: { session: null } }),
    },
    from: jest.fn(() => query(null)),
    rpc: jest.fn(() => ({ maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }) })),
  } as unknown as Awaited<ReturnType<typeof createClient>>)
}

let fetchMock: jest.Mock
const originalFetch = global.fetch

function setDirectOAuthEnv(overrides: Record<string, string | undefined> = {}) {
  process.env.GOOGLE_CLIENT_ID = CLIENT_ID
  process.env.GOOGLE_CLIENT_SECRET = CLIENT_SECRET
  process.env.OAUTH_REDIRECT_URI = `${ROOT}/api/auth/callback`
  process.env.SESSION_SECRET = SESSION_SECRET
  Object.entries(overrides).forEach(([key, value]) => {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  })
}

function clearDirectOAuthEnv() {
  delete process.env.GOOGLE_CLIENT_ID
  delete process.env.GOOGLE_CLIENT_SECRET
  delete process.env.OAUTH_REDIRECT_URI
  delete process.env.SESSION_SECRET
  delete process.env.NEXT_PUBLIC_SESSION_COOKIE_DOMAIN
}

function makeRequest(url: string, cookie?: string): NextRequest {
  const headers: Record<string, string> = { host: ROOT_HOST }
  if (cookie) headers.cookie = cookie
  return new NextRequest(url, { headers })
}

function sealedState(next = '/admin') {
  return sealOAuthState({ nonce: NONCE, next, fromOrigin: null }, SESSION_SECRET) ?? ''
}

let logSpy: jest.SpyInstance
let errorSpy: jest.SpyInstance

beforeEach(() => {
  jest.clearAllMocks()
  clearDirectOAuthEnv()
  logSpy = jest.spyOn(console, 'log').mockImplementation(() => {})
  errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
  mockedGetRootOrigin.mockReturnValue(ROOT)
  getSession.mockResolvedValue({ data: { session: null } })
  mockAnonClient()

  fetchMock = jest.fn(async (url: string) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return { ok: true, status: 200, json: async () => ({ id_token: makeIdToken(), access_token: 'ya29.access' }) }
    }
    if (url === 'https://www.googleapis.com/oauth2/v3/certs') {
      return { ok: true, status: 200, json: async () => ({ keys: JWKS }) }
    }
    throw new Error(`fetch inesperado: ${url}`)
  })
  global.fetch = fetchMock as unknown as typeof fetch
})

afterEach(() => {
  logSpy.mockRestore()
  errorSpy.mockRestore()
  global.fetch = originalFetch
  clearDirectOAuthEnv()
})

describe('GET /api/auth/login', () => {
  it('sin configuración de Google responde con un error claro y no llama a Google', async () => {
    const response = await loginGet(makeRequest(`${ROOT}/api/auth/login`))

    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(`${ROOT}/login?error=oauth_not_configured`)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('arma la URL de autorización con los 3 scopes, state firmado y cookie HttpOnly', async () => {
    setDirectOAuthEnv()
    const response = await loginGet(makeRequest(`${ROOT}/api/auth/login?next=${encodeURIComponent('/admin?tab=stock')}`))

    expect(response.status).toBe(307)
    const location = new URL(response.headers.get('location') ?? '')
    expect(location.origin + location.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(location.searchParams.get('client_id')).toBe(CLIENT_ID)
    expect(location.searchParams.get('redirect_uri')).toBe(`${ROOT}/api/auth/callback`)
    expect(location.searchParams.get('scope')).toBe('openid email profile')
    expect(location.searchParams.get('code_challenge')).toBeNull()

    const state = location.searchParams.get('state') ?? ''
    expect(state).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/)
    expect(location.searchParams.get('nonce')).toHaveLength(43)

    const cookie = response.cookies.get(OAUTH_STATE_COOKIE)
    expect(cookie?.value).toBe(state)
    const setCookie = response.headers.get('set-cookie') ?? ''
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('Path=/api/auth')
    expect(setCookie).toContain('SameSite=lax')
  })

  it('rechaza un from_origin ajeno antes de tocar Google', async () => {
    setDirectOAuthEnv()
    const response = await loginGet(
      makeRequest(`${ROOT}/api/auth/login?from_origin=${encodeURIComponent('https://evil.test')}`)
    )

    expect(response.headers.get('location')).toBe(`${ROOT}/login?error=invalid_origin`)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('GET /api/auth/sso', () => {
  it('deriva a /api/auth/login cuando el OAuth directo está configurado', async () => {
    setDirectOAuthEnv()
    const response = await ssoGet(makeRequest(`${ROOT}/api/auth/sso?next=${encodeURIComponent('/pos')}`))

    expect(response.status).toBe(307)
    const location = new URL(response.headers.get('location') ?? '')
    expect(location.origin + location.pathname).toBe(`${ROOT}/api/auth/login`)
    expect(location.searchParams.get('next')).toBe('/pos')
  })

  it('mantiene el flujo de Supabase cuando falta configuración', async () => {
    mockedCreateServerClient.mockReturnValue({
      auth: {
        signInWithOAuth: jest.fn().mockResolvedValue({ data: { url: 'https://supabase.test/authorize' }, error: null }),
      },
    } as unknown as ReturnType<typeof createServerClient>)

    const response = await ssoGet(makeRequest(`${ROOT}/api/auth/sso`))
    expect(response.headers.get('location')).toBe('https://supabase.test/authorize')
  })
})

describe('GET /api/auth/callback (flujo directo)', () => {
  const callbackUrl = (state: string) => `${ROOT}/api/auth/callback?code=code-123&state=${encodeURIComponent(state)}`

  it('rechaza un state manipulado sin llamar a Google', async () => {
    setDirectOAuthEnv()
    const state = sealedState()
    const tampered = `${state.slice(0, -2)}aa`
    const response = await callbackGet(makeRequest(callbackUrl(tampered), `${OAUTH_STATE_COOKIE}=${tampered}`))

    expect(response.headers.get('location')).toBe(`${ROOT}/login?error=invalid_state`)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rechaza el callback sin la cookie del flujo (login CSRF)', async () => {
    setDirectOAuthEnv()
    const response = await callbackGet(makeRequest(callbackUrl(sealedState())))

    expect(response.headers.get('location')).toBe(`${ROOT}/login?error=invalid_state`)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('cancela con mensaje claro si el usuario rechaza el consentimiento', async () => {
    setDirectOAuthEnv()
    const response = await callbackGet(
      makeRequest(`${ROOT}/api/auth/callback?error=access_denied`)
    )

    expect(response.headers.get('location')).toBe(`${ROOT}/login?error=consent_cancelled`)
  })

  it('traduce un code expirado a code_expired', async () => {
    setDirectOAuthEnv()
    fetchMock.mockImplementation(async (url: string) => {
      if (url === 'https://oauth2.googleapis.com/token') {
        return { ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) }
      }
      throw new Error(`fetch inesperado: ${url}`)
    })
    const state = sealedState()

    const response = await callbackGet(makeRequest(callbackUrl(state), `${OAUTH_STATE_COOKIE}=${state}`))
    expect(response.headers.get('location')).toBe(`${ROOT}/login?error=code_expired`)
  })

  it('rechaza un email no verificado', async () => {
    setDirectOAuthEnv()
    fetchMock.mockImplementation(async (url: string) => {
      if (url === 'https://oauth2.googleapis.com/token') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id_token: makeIdToken({ email_verified: false }), access_token: 'ya29.access' }),
        }
      }
      if (url === 'https://www.googleapis.com/oauth2/v3/certs') {
        return { ok: true, status: 200, json: async () => ({ keys: JWKS }) }
      }
      throw new Error(`fetch inesperado: ${url}`)
    })
    const state = sealedState()

    const response = await callbackGet(makeRequest(callbackUrl(state), `${OAUTH_STATE_COOKIE}=${state}`))
    expect(response.headers.get('location')).toBe(`${ROOT}/login?error=email_not_verified`)
  })

  it('mapea un rechazo de Supabase a user_not_authorized', async () => {
    setDirectOAuthEnv()
    mockSupabaseAuth({ error: { message: 'Signups not allowed for this instance' } })
    const state = sealedState()

    const response = await callbackGet(makeRequest(callbackUrl(state), `${OAUTH_STATE_COOKIE}=${state}`))
    expect(response.headers.get('location')).toBe(`${ROOT}/login?error=user_not_authorized`)
  })

  it('completa el login y escribe las cookies de sesión con Domain compartido', async () => {
    setDirectOAuthEnv({ NEXT_PUBLIC_SESSION_COOKIE_DOMAIN: '.yahpos.cl' })
    const { getCaptured } = mockSupabaseAuth({ emitCookies: true })
    const state = sealedState()

    const response = await callbackGet(makeRequest(callbackUrl(state), `${OAUTH_STATE_COOKIE}=${state}`))

    expect(fetchMock).toHaveBeenCalledWith(
      'https://oauth2.googleapis.com/token',
      expect.objectContaining({ method: 'POST' })
    )
    expect(signInWithIdToken).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'google', nonce: NONCE, access_token: 'ya29.access' })
    )

    // La política de cookie compartida se aplica al cliente que emite la sesión.
    expect(getCaptured()?.cookieOptions).toEqual({
      path: '/',
      sameSite: 'lax',
      secure: true,
      domain: '.yahpos.cl',
    })

    // Usuario con perfil y rol admin, sin tienda → panel developer en el root.
    expect(response.headers.get('location')).toBe(`${ROOT}/developer`)
    const setCookie = response.headers.get('set-cookie') ?? ''
    expect(setCookie).toContain('sb-pruebas-auth-token=valor')
    expect(setCookie).toContain('Domain=.yahpos.cl')
    expect(setCookie).toContain('Secure')
    expect(setCookie).toContain('SameSite=lax')
    // El state de un solo uso se limpia.
    expect(setCookie).toContain(`${OAUTH_STATE_COOKIE}=;`)
    expect(response.headers.get('cache-control')).toContain('no-store')
  })
})
