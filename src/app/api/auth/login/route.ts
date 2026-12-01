import { NextRequest, NextResponse } from 'next/server'
import { getRootOrigin } from '@/lib/config/root-origin'
import { getRequestProtocol } from '@/lib/config/root-domain'
import { resolveTrustedSsoOrigin, sanitizeNextPath } from '@/lib/auth/sso-target'
import {
  createOAuthNonce,
  getOAuthStateSecret,
  OAUTH_STATE_COOKIE,
  OAUTH_STATE_TTL_SECONDS,
  sealOAuthState,
} from '@/lib/auth/oauth-state'
import {
  buildGoogleAuthorizationUrl,
  readGoogleOAuthConfig,
} from '@/lib/auth/google-oauth'

/**
 * GET /api/auth/login — arranca el login con Google por OAuth directo.
 *
 * A diferencia de `/api/auth/sso` (Supabase hospeda el OAuth), acá el
 * `redirect_uri` registrado en Google Cloud es el de la app, así que el
 * `redirect_uri` enviado tiene que ser EXACTO: se toma de `OAUTH_REDIRECT_URI`
 * y, si no está definida, se deriva de `NEXT_PUBLIC_ROOT_ORIGIN` (localhost en
 * desarrollo, apex en producción) sin cambiar código.
 *
 * El `state` va firmado con `SESSION_SECRET` y atado a una cookie `HttpOnly`
 * de un solo uso; el callback exige ambos.
 */
export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url)
  const rootOrigin = getRootOrigin()
  const protocol = getRequestProtocol(request.headers)
  const secure = protocol === 'https'

  const failTo = (reason: string) =>
    NextResponse.redirect(new URL(`/login?error=${reason}`, rootOrigin).toString())

  const fromOriginRaw = requestUrl.searchParams.get('from_origin')
  const trusted = await resolveTrustedSsoOrigin(fromOriginRaw)
  if (fromOriginRaw !== null && trusted === null) {
    return failTo('invalid_origin')
  }

  const safeNext = sanitizeNextPath(requestUrl.searchParams.get('next') ?? '/admin', rootOrigin)

  const config = readGoogleOAuthConfig({ rootOrigin })
  const secret = getOAuthStateSecret()

  if (!config.ok || secret === null) {
    const missing = [
      ...(config.ok ? [] : config.missing),
      ...(secret === null ? ['SESSION_SECRET'] : []),
    ]
    // Solo nombres de variables: nunca valores ni el client_secret.
    console.error(`[Auth Login] OAuth directo sin configurar. Faltan: ${missing.join(', ')}`)
    return failTo('oauth_not_configured')
  }

  const nonce = createOAuthNonce()
  const state = sealOAuthState(
    { nonce, next: safeNext, fromOrigin: trusted?.origin ?? null },
    secret
  )

  if (state === null) {
    console.error('[Auth Login] No se pudo firmar el state (payload inválido).')
    return failTo('state_failed')
  }

  const authorizationUrl = buildGoogleAuthorizationUrl(config.config, { state, nonce })

  const response = NextResponse.redirect(authorizationUrl)
  response.headers.set('Cache-Control', 'no-store')
  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: OAUTH_STATE_TTL_SECONDS,
  })

  console.log(
    `[Auth Login] OAuth directo iniciado. redirect_uri=${config.config.redirectUri} origin=${trusted?.host ?? 'root'}`
  )
  return response
}
