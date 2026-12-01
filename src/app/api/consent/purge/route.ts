import crypto from 'crypto'
import { NextResponse } from 'next/server'
import { apiError, internalError } from '@/lib/api-utils'
import { createAdminClient } from '@/lib/supabase'
import { rateLimit } from '@/lib/ratelimit'
import { resolveClientIp } from '@/lib/request-ip'
import { CONSENT_RETENTION_DAYS } from '@/lib/consent'

/**
 * Purga por retención de `cookie_consents` (política: 24 meses).
 *
 * - Autenticación: `Authorization: Bearer <CRON_SECRET>`. Sin secreto
 *   configurado la ruta falla CERRADA (503): nadie purga con un token vacío.
 * - La comparación es en tiempo constante sobre SHA-256 (no filtra prefijos ni
 *   longitudes del secreto).
 * - El borrado real lo hace la función SQL SECURITY DEFINER
 *   `purge_expired_cookie_consents(integer)` (piso de 30 días), ejecutable solo
 *   por service_role.
 * - GET y POST comparten handler: Vercel Cron invoca GET; un scheduler externo
 *   o un operador puede usar POST. Ambos exigen el mismo bearer.
 */

const CRON_SECRET_MIN_LENGTH = 16

type AuthorizationResult = 'ok' | 'not-configured' | 'unauthorized'

function authorize(request: Request): AuthorizationResult {
  const secret = (process.env.CRON_SECRET ?? '').trim()
  if (secret.length < CRON_SECRET_MIN_LENGTH) return 'not-configured'

  const header = (request.headers.get('authorization') ?? '').trim()
  const match = /^Bearer\s+(.+)$/i.exec(header)
  if (!match) return 'unauthorized'

  const provided = crypto.createHash('sha256').update(match[1].trim(), 'utf8').digest()
  const expected = crypto.createHash('sha256').update(secret, 'utf8').digest()
  return crypto.timingSafeEqual(provided, expected) ? 'ok' : 'unauthorized'
}

async function handlePurge(request: Request) {
  try {
    const ip = resolveClientIp(request.headers).ip
    const limited = await rateLimit.critical.limit(ip)
    if (!limited.success) {
      if (limited.unavailable) return apiError('Servicio temporalmente no disponible', 503)
      const response = apiError('Too many requests', 429)
      response.headers.set('Retry-After', String(Math.max(1, Math.ceil((limited.reset - Date.now()) / 1000))))
      return response
    }

    const authorization = authorize(request)
    if (authorization === 'not-configured') {
      console.error('[POST /api/consent/purge] CRON_SECRET no configurada: purga deshabilitada (fail-closed)')
      return apiError('Servicio temporalmente no disponible', 503)
    }
    if (authorization === 'unauthorized') return apiError('No autorizado', 401)

    const admin = createAdminClient()
    const { data, error } = await admin.rpc('purge_expired_cookie_consents', {
      p_retention_days: CONSENT_RETENTION_DAYS,
    })
    if (error) return internalError('POST /api/consent/purge', error)

    const deleted = typeof data === 'number' ? data : Number(data ?? 0)
    return NextResponse.json(
      { deleted: Number.isFinite(deleted) ? deleted : 0, retentionDays: CONSENT_RETENTION_DAYS },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err: unknown) {
    return internalError('POST /api/consent/purge (unhandled)', err)
  }
}

export const POST = handlePurge
export const GET = handlePurge
