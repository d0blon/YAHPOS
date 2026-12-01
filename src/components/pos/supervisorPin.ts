/**
 * PIN de supervisor del POS — A-05 / migración 048.
 *
 * El PIN vive hasheado (bcrypt) en `stores.supervisor_pin_hash` y NUNCA viaja
 * al cliente: `authenticated` no puede leer esa columna. Verificar y fijar el
 * PIN pasa por las RPCs `verify_store_supervisor_pin` / `set_store_supervisor_pin`
 * (SECURITY DEFINER), que resuelven la tienda y el rol dentro de la base.
 *
 * Ante cualquier error la UI falla cerrada: sin RPC disponible no se autoriza
 * ninguna acción y no se escribe ningún PIN en `stores.config`.
 */
import { supabase } from '@/lib/supabase'

export const SUPERVISOR_PIN_MIN_LENGTH = 4
export const SUPERVISOR_PIN_MAX_LENGTH = 8

const PIN_PATTERN = new RegExp(`^[0-9]{${SUPERVISOR_PIN_MIN_LENGTH},${SUPERVISOR_PIN_MAX_LENGTH}}$`)

/** 4 a 8 dígitos: mismo contrato que valida `set_store_supervisor_pin`. */
export function isValidSupervisorPinFormat(pin: string): boolean {
  return PIN_PATTERN.test(pin)
}

type RpcError = { code?: string; message?: string } | null

/**
 * `true` cuando la RPC todavía no existe en la base (migración 048 sin
 * aplicar): PostgREST responde PGRST202 y Postgres 42883.
 */
export function isMissingRpc(error: RpcError): boolean {
  if (!error) return false
  const message = error.message ?? ''
  return (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    /could not find the function|schema cache/i.test(message)
  )
}

export type SupervisorPinVerification = 'valid' | 'invalid' | 'unavailable'

/**
 * Verifica el PIN contra la base. Nunca compara contra un valor local.
 * - `valid`: la RPC devolvió `true`.
 * - `invalid`: PIN incorrecto, sin PIN configurado o rol sin permiso (42501).
 * - `unavailable`: la RPC no existe todavía o falló la red → fail-closed.
 */
export async function verifySupervisorPin(pin: string): Promise<SupervisorPinVerification> {
  if (!isValidSupervisorPinFormat(pin)) return 'invalid'

  try {
    const { data, error } = await supabase.rpc('verify_store_supervisor_pin', { p_pin: pin })
    if (error) return isMissingRpc(error) ? 'unavailable' : 'invalid'
    return data === true ? 'valid' : 'invalid'
  } catch {
    return 'unavailable'
  }
}

export type SetSupervisorPinFailure = 'invalid' | 'forbidden' | 'unavailable'

export type SetSupervisorPinResult = { ok: true } | { ok: false; reason: SetSupervisorPinFailure }

/**
 * Fija/cambia el PIN almacenado. Solo owner/admin/manager pueden (42501 para
 * el resto). No escribe nada en `stores.config`.
 */
export async function setSupervisorPin(pin: string): Promise<SetSupervisorPinResult> {
  if (!isValidSupervisorPinFormat(pin)) return { ok: false, reason: 'invalid' }

  try {
    const { data, error } = await supabase.rpc('set_store_supervisor_pin', { p_pin: pin })
    if (error) {
      if (isMissingRpc(error)) return { ok: false, reason: 'unavailable' }
      if (error.code === '42501') return { ok: false, reason: 'forbidden' }
      return { ok: false, reason: 'invalid' }
    }
    return data === true ? { ok: true } : { ok: false, reason: 'invalid' }
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
}

/** `true` si la tienda tiene un PIN configurado. Ante error: `false`. */
export async function storeHasSupervisorPin(): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('store_has_supervisor_pin')
    if (error) return false
    return data === true
  } catch {
    return false
  }
}
