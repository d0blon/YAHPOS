'use server'

import { cookies, headers } from 'next/headers'
import { verifyMasterTOTP } from '@/lib/security'
import { createDevToken, DEV_TOKEN_MAX_AGE } from '@/lib/dev-auth'
import { rateLimit } from '@/lib/ratelimit'
import { createClient, createAdminClient } from '@/lib/supabase'

const MASTER_ENCRYPTED = process.env.MASTER_KEY_ENCRYPTED || ''

/** IP de proxy de confianza (Vercel) con fallback al header estándar. */
function clientIp(h: Headers): string {
  const forwarded = h.get('x-vercel-forwarded-for') || h.get('x-forwarded-for') || ''
  return forwarded.split(',')[0].trim() || h.get('x-real-ip') || 'unknown'
}

/**
 * A-08: cada intento (éxito o fallo) queda en `security_audit_log`.
 * Solo service_role puede escribir esa tabla; si falla, no rompe el login.
 */
async function auditAttempt(input: {
  userId: string | null
  actorEmail: string | null
  ip: string
  success: boolean
  reason?: string
}) {
  try {
    const admin = createAdminClient()
    await admin.from('security_audit_log').insert({
      actor: input.userId,
      actor_email: input.actorEmail,
      table_name: 'developer_console',
      operation: input.success ? 'AUTH_SUCCESS' : 'AUTH_FAILED',
      record_id: null,
      changed_columns: [],
      old_values: {},
      new_values: { ip: input.ip, reason: input.reason ?? null }
    })
  } catch (error) {
    console.error('[developer-auth] No se pudo auditar el intento:', error)
  }
}

/**
 * Verifica la identidad del desarrollador mediante la contraseña maestra y el código Authy.
 *
 * A-08: antes era fuerza-bruteable (10^6 TOTP sin límite). Ahora:
 *  - rate-limit dedicado 5 intentos / 15 min por usuario+IP (`rateLimit.developer`);
 *  - fail-closed si el limitador no está disponible en producción;
 *  - auditoría de cada intento;
 *  - mensajes de error genéricos (sin filtrar detalles internos).
 */
export async function verifyDeveloperAccessAction(password: string, code: string) {
  try {
    if (!MASTER_ENCRYPTED) {
      return { success: false, error: 'Configuración maestra no encontrada' }
    }

    const [requestHeaders, supabase] = await Promise.all([headers(), createClient()])
    const { data: { user } } = await supabase.auth.getUser()
    const ip = clientIp(requestHeaders)
    const actorId = user?.id ?? null

    // 1. Lockout ANTES de evaluar credenciales: un atacante no puede gastar
    //    intentos ni siquiera para distinguir contraseña correcta/TOTP incorrecto.
    const throttle = await rateLimit.developer.limit(actorId ? `user:${actorId}` : `ip:${ip}`)

    if (!throttle.success) {
      await auditAttempt({
        userId: actorId,
        actorEmail: user?.email ?? null,
        ip,
        success: false,
        reason: throttle.unavailable ? 'ratelimit_unavailable' : 'locked_out'
      })
      return {
        success: false,
        error: throttle.unavailable
          ? 'Verificación no disponible temporalmente. Reintentá más tarde.'
          : 'Demasiados intentos fallidos. Reintentá en unos minutos.'
      }
    }

    // 2. Verificar contraseña maestra + TOTP.
    const isValid = await verifyMasterTOTP(code, MASTER_ENCRYPTED, password)

    if (!isValid) {
      await auditAttempt({
        userId: actorId,
        actorEmail: user?.email ?? null,
        ip,
        success: false,
        reason: 'invalid_credentials'
      })
      return { success: false, error: 'Código o contraseña incorrectos' }
    }

    const token = createDevToken()
    if (!token) {
      await auditAttempt({
        userId: actorId,
        actorEmail: user?.email ?? null,
        ip,
        success: false,
        reason: 'dev_token_secret_missing'
      })
      return { success: false, error: 'Configuración de sesión developer no disponible' }
    }

    // Token firmado (HMAC) con expiración embebida; ya no es un valor estático.
    const cookieStore = await cookies()
    cookieStore.set('dev_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: DEV_TOKEN_MAX_AGE,
      path: '/'
    })

    await auditAttempt({ userId: actorId, actorEmail: user?.email ?? null, ip, success: true })

    return { success: true }
  } catch (e) {
    console.error('[developer-auth] Action error:', e)
    return { success: false, error: 'Error de servidor' }
  }
}

/**
 * Cierra la sesión del desarrollador (borra la cookie firmada).
 */
export async function logoutDeveloperAction() {
  const cookieStore = await cookies()
  cookieStore.delete('dev_token')
  return { success: true }
}
