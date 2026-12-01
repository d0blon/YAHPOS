import { NextResponse } from 'next/server'
import { apiError, internalError } from '@/lib/api-utils'
import { createAdminClient, createClient } from '@/lib/supabase'
import { rateLimit } from '@/lib/ratelimit'
import { resolveClientIp } from '@/lib/request-ip'
import { parseBody } from '@/lib/validations/http'
import { cookieConsentSchema } from '@/lib/validations/consent'
import {
  CONSENT_COOKIE_NAME,
  CONSENT_ID_PATTERN,
  ConsentHashingUnavailableError,
  consentCookieOptions,
  hashConsentIdentifier,
  isConsentExpired,
  normalizeDomain,
  readConsentCookie,
} from '@/lib/consent'

/**
 * Consentimiento de cookies (Ley 21.719).
 *
 * Endpoint PÚBLICO por diseño (el visitante no tiene sesión), así que el orden de
 * defensas es: rate limit por IP -> validación zod -> hash -> escritura con
 * service_role. No hay `withAuth`: no existe usuario al que autorizar.
 *
 * La tabla `cookie_consents` es fail-closed (RLS forzada, sin policies, anon y
 * authenticated sin grants). El único escritor es este handler con
 * `createAdminClient()`; por eso toda la validación vive acá, antes del INSERT.
 *
 * Contrato:
 *   POST   { consentVersion, categories } -> 201 { consent } + cookie httpOnly
 *   GET    (cookie)                       -> 200 { consent } | { consent: null }
 *   DELETE (cookie)                       -> 200 { deleted }
 * El registro es append-only: cada POST inserta un evento nuevo. La retirada se
 * expresa con un POST nuevo (categorías en false) o con DELETE sobre el propio.
 */

/** Columnas explícitas: nunca se devuelven ni se leen `ip_hash`/`user_agent_hash`. */
const CONSENT_COLUMNS = 'id, store_id, domain, consent_version, categories, accepted_at'

type ConsentRow = {
  id: string
  store_id: string | null
  domain: string
  consent_version: string
  categories: unknown
  accepted_at: string
}

function noStore(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'no-store')
  return response
}

function consentPayload(row: ConsentRow) {
  return {
    id: row.id,
    storeId: row.store_id,
    domain: row.domain,
    consentVersion: row.consent_version,
    categories: row.categories,
    acceptedAt: row.accepted_at,
  }
}

/**
 * Rate limit compartido por POST/GET/DELETE. La IP sale de `resolveClientIp`
 * (D-008): sin proxies confiables todos comparten un bucket, que es el
 * comportamiento fail-closed esperado.
 */
async function enforceRateLimit(request: Request): Promise<NextResponse | null> {
  const ip = resolveClientIp(request.headers).ip
  const result = await rateLimit.consent.limit(ip)
  if (result.success) return null

  if (result.unavailable) {
    return noStore(apiError('Servicio temporalmente no disponible', 503))
  }

  const retryAfter = Math.max(1, Math.ceil((result.reset - Date.now()) / 1000))
  const response = apiError('Too many requests', 429)
  response.headers.set('Retry-After', String(retryAfter))
  return noStore(response)
}

/**
 * Tienda dueña del dominio, resuelta en el servidor con la RPC pública. Un host
 * raíz (sin tienda) deja `store_id` en NULL; un fallo de la RPC no bloquea el
 * consentimiento, sólo deja el registro como global del dominio.
 */
async function resolveStoreId(domain: string): Promise<string | null> {
  try {
    const supabase = await createClient()
    const { data } = await supabase
      .rpc('get_store_by_domain', { p_host: domain })
      .maybeSingle()
    const id = (data as { id?: unknown } | null)?.id
    return typeof id === 'string' ? id : null
  } catch (error) {
    console.warn('[POST /api/consent] no se pudo resolver la tienda desde el dominio:', error)
    return null
  }
}

export async function POST(request: Request) {
  try {
    const limited = await enforceRateLimit(request)
    if (limited) return limited

    const parsed = await parseBody(request, cookieConsentSchema)
    if ('error' in parsed) return parsed.error

    const domain = normalizeDomain(request.headers.get('host'))
    if (!domain) return noStore(apiError('Dominio inválido', 400))

    const ip = resolveClientIp(request.headers).ip
    const userAgent = request.headers.get('user-agent') ?? ''

    let ipHash: string
    let userAgentHash: string
    try {
      ipHash = hashConsentIdentifier('ip', ip)
      userAgentHash = hashConsentIdentifier('ua', userAgent)
    } catch (error) {
      if (error instanceof ConsentHashingUnavailableError) {
        console.error(
          '[POST /api/consent] CONSENT_HASH_SECRET no configurada: no se registra el consentimiento (fail-closed)'
        )
        return noStore(apiError('Servicio temporalmente no disponible', 503))
      }
      throw error
    }

    const storeId = await resolveStoreId(domain)

    const admin = createAdminClient()
    const { data, error } = await admin
      .from('cookie_consents')
      .insert({
        store_id: storeId,
        domain,
        consent_version: parsed.data.consentVersion,
        categories: parsed.data.categories,
        ip_hash: ipHash,
        user_agent_hash: userAgentHash,
      })
      .select(CONSENT_COLUMNS)
      .single()

    if (error || !data) {
      return internalError('POST /api/consent', error ?? 'sin fila devuelta')
    }

    const row = data as unknown as ConsentRow
    const response = NextResponse.json({ consent: consentPayload(row) }, { status: 201 })
    response.cookies.set({
      name: CONSENT_COOKIE_NAME,
      value: row.id,
      ...consentCookieOptions(),
    })
    return noStore(response)
  } catch (err: unknown) {
    return internalError('POST /api/consent (unhandled)', err)
  }
}

export async function GET(request: Request) {
  try {
    const limited = await enforceRateLimit(request)
    if (limited) return limited

    const id = readConsentCookie(request.headers.get('cookie'))
    if (!id || !CONSENT_ID_PATTERN.test(id)) {
      return noStore(NextResponse.json({ consent: null }))
    }

    const admin = createAdminClient()
    const { data, error } = await admin
      .from('cookie_consents')
      .select(CONSENT_COLUMNS)
      .eq('id', id)
      .limit(1)
      .maybeSingle()

    if (error) return internalError('GET /api/consent', error)
    if (!data) return noStore(NextResponse.json({ consent: null }))

    const row = data as unknown as ConsentRow
    if (isConsentExpired(row.accepted_at)) {
      return noStore(NextResponse.json({ consent: null }))
    }

    return noStore(NextResponse.json({ consent: consentPayload(row) }))
  } catch (err: unknown) {
    return internalError('GET /api/consent (unhandled)', err)
  }
}

export async function DELETE(request: Request) {
  try {
    const limited = await enforceRateLimit(request)
    if (limited) return limited

    const id = readConsentCookie(request.headers.get('cookie'))
    const response = NextResponse.json({
      deleted: false,
    })

    if (!id || !CONSENT_ID_PATTERN.test(id)) {
      response.cookies.set({
        name: CONSENT_COOKIE_NAME,
        value: '',
        ...consentCookieOptions(),
        maxAge: 0,
      })
      return noStore(response)
    }

    const admin = createAdminClient()
    const { data, error } = await admin
      .from('cookie_consents')
      .delete()
      .eq('id', id)
      .select('id')

    if (error) return internalError('DELETE /api/consent', error)

    const deleted = Array.isArray(data) && data.length > 0
    const result = NextResponse.json({ deleted })
    result.cookies.set({
      name: CONSENT_COOKIE_NAME,
      value: '',
      ...consentCookieOptions(),
      maxAge: 0,
    })
    return noStore(result)
  } catch (err: unknown) {
    return internalError('DELETE /api/consent (unhandled)', err)
  }
}
