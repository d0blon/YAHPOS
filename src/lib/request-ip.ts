/**
 * Resolución de la IP del cliente para el rate limit (D-008).
 *
 * Contexto del problema: `src/proxy.ts` tomaba el **primer** valor de
 * `x-forwarded-for`. Ese valor lo escribe el cliente, no el edge, así que un
 * atacante podía rotarlo en cada intento de login y saltarse el límite.
 *
 * Contrato de este módulo (único punto de resolución de IP del proyecto):
 *  - El header solo se usa cuando `TRUSTED_PROXY_HOPS` está configurado con un
 *    entero >= 1 (cantidad de proxies propios entre el cliente y la app).
 *  - Con N saltos confiables, el cliente es la entrada `len - N` de la cadena
 *    (se cuenta desde la derecha): las entradas de la derecha las escribieron
 *    nuestros proxies; las de la izquierda puede haberlas inventado el cliente.
 *  - Sin configuración, con configuración inválida o con una cadena más corta
 *    que N saltos: NO se confía en el header y se devuelve
 *    `UNIDENTIFIED_CLIENT_IP`. Todos esos pedidos comparten un mismo bucket
 *    (fail-closed): se prefiere limitar de más antes que dejar el límite abierto.
 *  - Si la entrada elegida no es una IP válida se falla cerrado; NO se sigue
 *    caminando hacia la izquierda (esa parte de la cadena es del cliente).
 *
 * En Vercel (host actual del proyecto) el edge **sobrescribe** `x-forwarded-for`
 * con la IP pública del cliente y no reenvía valores del cliente
 * (https://vercel.com/docs/headers/request-headers). Por eso producción debe
 * definir `TRUSTED_PROXY_HOPS=1`.
 *
 * Módulo puro a propósito: no importa Next ni `node:net`, para poder correr en
 * el runtime del proxy y en Jest sin mocks.
 */

/** Identificador compartido por todo pedido cuya IP no se puede confiar. */
export const UNIDENTIFIED_CLIENT_IP = 'unknown'

/** Único header de proxy aceptado. `x-real-ip` no se lee: menos superficie. */
const FORWARDED_FOR_HEADER = 'x-forwarded-for'

/** Variable de entorno que habilita confiar en el header. */
export const TRUSTED_PROXY_HOPS_ENV_VAR = 'TRUSTED_PROXY_HOPS'

export type HeadersLike = { get: (name: string) => string | null }

export type EnvSource = Readonly<Record<string, string | undefined>>

export type ClientIpSource = 'trusted-proxy' | 'unidentified'

export interface ClientIpResolution {
  /** IP normalizada usada como clave del rate limit. */
  ip: string
  source: ClientIpSource
  /** Motivo cuando `source === 'unidentified'` (para logs de operación). */
  reason?: string
}

/**
 * Lee `TRUSTED_PROXY_HOPS` y devuelve la cantidad de proxies confiables, o
 * `null` cuando no hay una configuración válida (=> no se confía en el header).
 */
export function resolveTrustedProxyHops(
  source: EnvSource = process.env
): number | null {
  const raw = (source[TRUSTED_PROXY_HOPS_ENV_VAR] ?? '').trim()
  if (!raw) return null
  if (!/^\d+$/.test(raw)) return null
  const hops = Number(raw)
  return hops >= 1 ? hops : null
}

function isIpv4(value: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(value)
  if (!match) return false
  return match.slice(1).every((octet) => Number(octet) <= 255)
}

/**
 * IPv6 en forma comprimida o completa (`::1`, `2001:db8::1`, `::ffff:203.0.113.10`).
 * No pretende ser un parser exhaustivo: solo decide si el valor es una IP.
 */
function isIpv6(value: string): boolean {
  if (!value.includes(':')) return false
  const halves = value.split('::')
  if (halves.length > 2) return false
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const groups = [...head, ...tail]
  if (groups.length === 0) return false
  if (groups.some((group) => group === '')) return false

  let embeddedIpv4 = false
  for (let index = 0; index < groups.length; index += 1) {
    const group = groups[index]
    if (/^[0-9a-fA-F]{1,4}$/.test(group)) continue
    // Una IPv4 embebida solo puede aparecer en el último grupo.
    if (index === groups.length - 1 && isIpv4(group)) {
      embeddedIpv4 = true
      continue
    }
    return false
  }

  // Una IPv4 embebida ocupa dos grupos de 16 bits.
  const used = groups.length + (embeddedIpv4 ? 1 : 0)
  if (halves.length === 2) return used <= 7
  return used === 8
}

/**
 * Normaliza una entrada de `x-forwarded-for`. Devuelve `null` si no es una IP
 * (p. ej. `unknown`, `-`, basura inyectada por el cliente).
 */
function parseIpCandidate(raw: string | undefined): string | null {
  if (!raw) return null
  const value = raw.trim().replace(/^"|"$/g, '')
  if (!value) return null

  // IPv4 con puerto opcional: `203.0.113.10:51234`.
  const ipv4WithPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d{1,5}$/.exec(value)
  if (ipv4WithPort) {
    return isIpv4(ipv4WithPort[1]) ? ipv4WithPort[1] : null
  }
  if (isIpv4(value)) return value

  // IPv6, con o sin corchetes (`[2001:db8::1]:443`).
  const bracketed = /^\[([^\]]+)\](?::\d{1,5})?$/.exec(value)
  const candidate = bracketed ? bracketed[1] : value
  if (isIpv6(candidate)) return candidate.toLowerCase()

  return null
}

let warnedInvalidHops = false

function warnInvalidHopsOnce(raw: string): void {
  if (warnedInvalidHops) return
  warnedInvalidHops = true
  console.error(
    `[RateLimit] ${TRUSTED_PROXY_HOPS_ENV_VAR} inválido ("${raw}"): debe ser un entero >= 1. ` +
      'Se ignora x-forwarded-for (fail-closed).'
  )
}

/**
 * Resuelve la IP del cliente para rate limiting. Único lugar del proyecto que
 * lee `x-forwarded-for`: cualquier otro lector se considera un bypass de D-008.
 */
export function resolveClientIp(
  headers: HeadersLike,
  options: { trustedProxyHops?: number | null; env?: EnvSource } = {}
): ClientIpResolution {
  const configSource = options.env ?? process.env
  const hops =
    options.trustedProxyHops !== undefined
      ? options.trustedProxyHops
      : resolveTrustedProxyHops(configSource)

  if (hops === null || hops < 1) {
    const raw = (configSource[TRUSTED_PROXY_HOPS_ENV_VAR] ?? '').trim()
    if (raw) warnInvalidHopsOnce(raw)
    return {
      ip: UNIDENTIFIED_CLIENT_IP,
      source: 'unidentified',
      reason: `${TRUSTED_PROXY_HOPS_ENV_VAR} no configurado: no se confía en ${FORWARDED_FOR_HEADER}`,
    }
  }

  const header = headers.get(FORWARDED_FOR_HEADER)
  if (!header || !header.trim()) {
    return {
      ip: UNIDENTIFIED_CLIENT_IP,
      source: 'unidentified',
      reason: `sin ${FORWARDED_FOR_HEADER}`,
    }
  }

  const entries = header.split(',').map((entry) => entry.trim())
  if (entries.length < hops) {
    return {
      ip: UNIDENTIFIED_CLIENT_IP,
      source: 'unidentified',
      reason: `${FORWARDED_FOR_HEADER} tiene ${entries.length} entrada(s) y se esperaban >= ${hops} saltos`,
    }
  }

  // Contando desde la derecha: las últimas `hops` entradas las escribieron
  // proxies propios; la anterior a esas es el cliente.
  const candidate = parseIpCandidate(entries[entries.length - hops])
  if (!candidate) {
    return {
      ip: UNIDENTIFIED_CLIENT_IP,
      source: 'unidentified',
      reason: `entrada ${hops} desde la derecha de ${FORWARDED_FOR_HEADER} no es una IP válida`,
    }
  }

  return { ip: candidate, source: 'trusted-proxy' }
}
