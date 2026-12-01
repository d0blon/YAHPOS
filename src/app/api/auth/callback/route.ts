import { timingSafeEqual } from 'node:crypto'
import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { createClient } from '@/lib/supabase'
import { NextRequest, NextResponse } from 'next/server'
import { getRootOrigin } from '@/lib/config/root-origin'
import { getRequestProtocol } from '@/lib/config/root-domain'
import { getSessionCookieOptions } from '@/lib/config/session-cookie'
import {
  resolveTrustedSsoOrigin,
  sanitizeNextPath,
  type TrustedOrigin,
} from '@/lib/auth/sso-target'
import { redirectViaSessionSync, routeAfterLogin } from '@/lib/auth/post-login'
import {
  exchangeGoogleAuthorizationCode,
  readGoogleOAuthConfig,
  verifyGoogleIdToken,
} from '@/lib/auth/google-oauth'
import {
  getOAuthStateSecret,
  looksLikeSealedOAuthState,
  OAUTH_STATE_COOKIE,
  openOAuthState,
} from '@/lib/auth/oauth-state'

type PendingCookie = { name: string; value: string; options: CookieOptions }

function stringEquals(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8')
  const right = Buffer.from(b, 'utf8')
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

function clearStateCookie(response: NextResponse, secure: boolean): void {
  response.cookies.set(OAUTH_STATE_COOKIE, '', {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: 0,
  })
}

/** Códigos de error de UI. Nunca incluyen el mensaje crudo del proveedor. */
function loginErrorRedirect(origin: string, reason: string, secure: boolean): NextResponse {
  const response = NextResponse.redirect(new URL(`/login?error=${reason}`, origin).toString())
  response.headers.set('Cache-Control', 'no-store')
  clearStateCookie(response, secure)
  return response
}

function mapProviderError(code: string | null): string {
  if (code === 'access_denied') return 'consent_cancelled'
  return 'oauth_provider_error'
}

function mapSignInError(message: string | undefined): string {
  const text = (message ?? '').toLowerCase()
  if (text.includes('nonce')) return 'invalid_id_token'
  if (text.includes('email not confirmed')) return 'email_not_confirmed'
  if (text.includes('banned') || text.includes('disabled') || text.includes('blocked')) {
    return 'user_not_authorized'
  }
  if (text.includes('not allowed') || text.includes('signups')) return 'user_not_authorized'
  return 'auth_failed'
}

/**
 * Flujo directo con Google: `state` firmado + cookie de flujo → intercambio del
 * code → validación del id_token → sesión de Supabase → ruteo post-login.
 */
async function handleDirectFlow(params: {
  request: NextRequest
  rootOrigin: string
  host: string
  requestOrigin: string
  code: string | null
  state: string
  fromOriginRaw: string | null
  trusted: TrustedOrigin | null
  secure: boolean
}): Promise<NextResponse> {
  const { request, rootOrigin, host, requestOrigin, code, state, fromOriginRaw, trusted, secure } = params
  const fail = (reason: string) => loginErrorRedirect(rootOrigin, reason, secure)

  const secret = getOAuthStateSecret()
  const config = readGoogleOAuthConfig({ rootOrigin })

  if (!config.ok || secret === null) {
    const missing = [
      ...(config.ok ? [] : config.missing),
      ...(secret === null ? ['SESSION_SECRET'] : []),
    ]
    console.error(`[Auth Callback] OAuth directo sin configurar. Faltan: ${missing.join(', ')}`)
    return fail('oauth_not_configured')
  }

  // 1. `state`: firma + expiración + binding con la cookie del navegador que lo pidió.
  const payload = openOAuthState(state, secret)
  if (payload === null) {
    console.error('[Auth Callback] state inválido: firma o expiración')
    return fail('invalid_state')
  }

  const cookieState = request.cookies.get(OAUTH_STATE_COOKIE)?.value
  if (typeof cookieState !== 'string' || !stringEquals(cookieState, state)) {
    console.error('[Auth Callback] state inválido: no coincide con la cookie del flujo')
    return fail('invalid_state')
  }

  if (fromOriginRaw !== null && payload.fromOrigin !== fromOriginRaw) {
    console.error('[Auth Callback] state inválido: from_origin no coincide con el state')
    return fail('invalid_state')
  }

  // 2. Intercambio del `code` en el endpoint de Google.
  const exchange = await exchangeGoogleAuthorizationCode({ config: config.config, code })
  if (!exchange.ok) {
    console.error(`[Auth Callback] Intercambio de code falló: ${exchange.reason}`)
    return fail(
      exchange.reason === 'missing_code'
        ? 'missing_code'
        : exchange.reason === 'invalid_grant'
          ? 'code_expired'
          : 'code_exchange_failed'
    )
  }

  // 3. `id_token`: firma RS256, issuer, audience, expiración, nonce y email verificado.
  const verified = await verifyGoogleIdToken({
    idToken: exchange.idToken,
    clientId: config.config.clientId,
    nonce: payload.nonce,
  })

  if (!verified.ok) {
    console.error(`[Auth Callback] id_token rechazado: ${verified.reason}`)
    if (verified.reason === 'email_unverified') return fail('email_not_verified')
    if (verified.reason === 'jwks_unavailable') return fail('oauth_temporarily_unavailable')
    return fail('invalid_id_token')
  }

  // 4. Sesión de Supabase a partir del id_token ya validado. El cliente SSR se
  //    crea inline para escribir las cookies sobre ESTA respuesta (con el Domain
  //    compartido), igual que en /api/auth/sso.
  const pendingCookies: PendingCookie[] = []
  const authHeaders: Record<string, string> = {}

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach((cookie) => pendingCookies.push(cookie))
          Object.assign(authHeaders, headers ?? {})
        },
      },
      cookieOptions: getSessionCookieOptions({ secure }),
    }
  )

  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'google',
    token: exchange.idToken,
    nonce: payload.nonce,
    ...(exchange.accessToken === null ? {} : { access_token: exchange.accessToken }),
  })

  if (error || !data.user) {
    // Solo el mensaje de Supabase (sin tokens) para poder diagnosticar en prod.
    console.error(`[Auth Callback] signInWithIdToken rechazado: ${error?.message ?? 'sin usuario'}`)
    return fail(mapSignInError(error?.message))
  }

  console.log(`[Auth Callback] Login Google directo OK (sub=${verified.identity.sub.slice(0, 8)}…)`)

  const response = await routeAfterLogin({
    supabase,
    user: data.user,
    rootOrigin,
    requestOrigin,
    host,
    trusted,
    safeNext: sanitizeNextPath(payload.next, rootOrigin),
  })

  pendingCookies.forEach(({ name, value, options }) => {
    response.cookies.set(name, value, options)
  })
  Object.entries(authHeaders).forEach(([key, value]) => {
    response.headers.set(key, value)
  })
  response.headers.set('Cache-Control', 'private, no-cache, no-store, must-revalidate, max-age=0')
  clearStateCookie(response, secure)

  return response
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const stateRaw = requestUrl.searchParams.get('state')
  const providerError = requestUrl.searchParams.get('error')
  const fromOriginRaw = requestUrl.searchParams.get('from_origin')
  const origin = requestUrl.origin
  const host = request.headers.get('host') || ''
  const secure = getRequestProtocol(request.headers) === 'https'

  const rootOrigin = getRootOrigin()
  const nextRaw = requestUrl.searchParams.get('next') || '/admin'
  const safeNext = sanitizeNextPath(nextRaw, rootOrigin)

  // Validar el boundary ANTES del exchange: un origin ajeno nunca debe recibir tokens.
  const trusted = await resolveTrustedSsoOrigin(fromOriginRaw)
  if (fromOriginRaw !== null && trusted === null) {
    return NextResponse.redirect(new URL('/login?error=invalid_origin', rootOrigin).toString())
  }

  // Cancelación/denegación del proveedor (Google devuelve `error` en vez de `code`).
  if (providerError !== null) {
    console.error(`[Auth Callback] El proveedor devolvió error=${providerError}`)
    return loginErrorRedirect(rootOrigin, mapProviderError(providerError), secure)
  }

  // Flujo directo con Google: el `state` firmado es la marca del flujo.
  if (typeof stateRaw === 'string' && looksLikeSealedOAuthState(stateRaw)) {
    return handleDirectFlow({
      request,
      rootOrigin,
      host,
      requestOrigin: origin,
      code,
      state: stateRaw,
      fromOriginRaw,
      trusted,
      secure,
    })
  }

  // ---------------------------------------------------------------------------
  // Flujo hospedado por Supabase (comportamiento histórico, sin cambios).
  // ---------------------------------------------------------------------------
  const targetOrigin = trusted?.origin ?? rootOrigin

  if (code) {
    const supabase = await createClient()

    try {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code)

      if (error) {
        console.error('[Auth Callback] Error exchanging code:', error)
        return NextResponse.redirect(new URL('/login?error=auth_failed', targetOrigin).toString())
      }

      // El ruteo post-login (perfil, tienda, developer, origin confiable) vive en
      // un solo módulo compartido con el flujo directo de Google.
      return await routeAfterLogin({
        supabase,
        user: data.user,
        rootOrigin,
        requestOrigin: origin,
        host,
        trusted,
        safeNext,
      })
    } catch (err) {
      console.error('[Auth Callback] Unexpected error:', err)
      return NextResponse.redirect(new URL('/login?error=unexpected', targetOrigin).toString())
    }
  }

  // Fallback: si hay fromOrigin, siempre pasa por session-sync para tener cookies en el subdominio
  if (trusted) {
    const supabase = await createClient()
    return redirectViaSessionSync(supabase, trusted, safeNext)
  }

  return NextResponse.redirect(new URL(safeNext, origin).toString())
}
