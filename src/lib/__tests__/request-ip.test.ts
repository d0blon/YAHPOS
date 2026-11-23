import {
  resolveClientIp,
  resolveTrustedProxyHops,
  TRUSTED_PROXY_HOPS_ENV_VAR,
  UNIDENTIFIED_CLIENT_IP,
} from '../request-ip'

/** Headers-like mínimo: el helper solo usa `.get()` (case-insensitive). */
function headersOf(values: Record<string, string>): { get: (name: string) => string | null } {
  const normalized = new Map(
    Object.entries(values).map(([key, value]) => [key.toLowerCase(), value])
  )
  return { get: (name: string) => normalized.get(name.toLowerCase()) ?? null }
}

describe('resolveTrustedProxyHops', () => {
  it('devuelve null sin configuración (fail-closed)', () => {
    expect(resolveTrustedProxyHops({})).toBeNull()
    expect(resolveTrustedProxyHops({ [TRUSTED_PROXY_HOPS_ENV_VAR]: '' })).toBeNull()
    expect(resolveTrustedProxyHops({ [TRUSTED_PROXY_HOPS_ENV_VAR]: '   ' })).toBeNull()
  })

  it('rechaza valores que no son enteros >= 1', () => {
    expect(resolveTrustedProxyHops({ [TRUSTED_PROXY_HOPS_ENV_VAR]: '0' })).toBeNull()
    expect(resolveTrustedProxyHops({ [TRUSTED_PROXY_HOPS_ENV_VAR]: '-1' })).toBeNull()
    expect(resolveTrustedProxyHops({ [TRUSTED_PROXY_HOPS_ENV_VAR]: 'uno' })).toBeNull()
    expect(resolveTrustedProxyHops({ [TRUSTED_PROXY_HOPS_ENV_VAR]: '1.5' })).toBeNull()
  })

  it('acepta enteros positivos', () => {
    expect(resolveTrustedProxyHops({ [TRUSTED_PROXY_HOPS_ENV_VAR]: '1' })).toBe(1)
    expect(resolveTrustedProxyHops({ [TRUSTED_PROXY_HOPS_ENV_VAR]: ' 2 ' })).toBe(2)
  })
})

describe('resolveClientIp — sin proxy de confianza configurado', () => {
  it('ignora un x-forwarded-for falsificado por el cliente', () => {
    const result = resolveClientIp(
      headersOf({ 'x-forwarded-for': '1.2.3.4' }),
      { env: {} }
    )

    expect(result.ip).toBe(UNIDENTIFIED_CLIENT_IP)
    expect(result.source).toBe('unidentified')
    expect(result.ip).not.toBe('1.2.3.4')
  })

  it('ignora el header incluso si cambia en cada request (no se puede rotar el bucket)', () => {
    const first = resolveClientIp(headersOf({ 'x-forwarded-for': '1.1.1.1' }), { env: {} })
    const second = resolveClientIp(headersOf({ 'x-forwarded-for': '8.8.8.8' }), { env: {} })

    expect(first.ip).toBe(UNIDENTIFIED_CLIENT_IP)
    expect(second.ip).toBe(UNIDENTIFIED_CLIENT_IP)
  })

  it('trata una configuración inválida como ausente (fail-closed)', () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
    const result = resolveClientIp(
      headersOf({ 'x-forwarded-for': '1.2.3.4' }),
      { env: { [TRUSTED_PROXY_HOPS_ENV_VAR]: '0' } }
    )

    expect(result.ip).toBe(UNIDENTIFIED_CLIENT_IP)
    expect(result.source).toBe('unidentified')
    errorSpy.mockRestore()
  })
})

describe('resolveClientIp — con proxy de confianza', () => {
  it('con 1 salto toma la IP que escribió el proxy (derecha)', () => {
    const result = resolveClientIp(
      headersOf({ 'x-forwarded-for': '203.0.113.10' }),
      { trustedProxyHops: 1 }
    )

    expect(result).toEqual({ ip: '203.0.113.10', source: 'trusted-proxy' })
  })

  it('un header prependeado por el cliente no cambia la IP resuelta (proxy que agrega)', () => {
    // El cliente manda "1.2.3.4"; el proxy propio agrega la IP real al final.
    const result = resolveClientIp(
      headersOf({ 'x-forwarded-for': '1.2.3.4, 198.51.100.7' }),
      { trustedProxyHops: 1 }
    )

    expect(result.ip).toBe('198.51.100.7')
  })

  it('con 2 saltos confiables toma la entrada len-2 (el cliente), no la del proxy', () => {
    const result = resolveClientIp(
      headersOf({ 'x-forwarded-for': '203.0.113.10, 198.51.100.20' }),
      { trustedProxyHops: 2 }
    )

    expect(result.ip).toBe('203.0.113.10')
  })

  it('la misma cadena con 1 salto resuelve el vecino del proxy, no el cliente', () => {
    const result = resolveClientIp(
      headersOf({ 'x-forwarded-for': '203.0.113.10, 198.51.100.20' }),
      { trustedProxyHops: 1 }
    )

    expect(result.ip).toBe('198.51.100.20')
  })

  it('falla cerrado si la cadena tiene menos entradas que saltos configurados', () => {
    const result = resolveClientIp(
      headersOf({ 'x-forwarded-for': '203.0.113.10' }),
      { trustedProxyHops: 2 }
    )

    expect(result.ip).toBe(UNIDENTIFIED_CLIENT_IP)
    expect(result.source).toBe('unidentified')
  })

  it('falla cerrado si la entrada confiable no es una IP (no camina hacia la izquierda)', () => {
    const result = resolveClientIp(
      headersOf({ 'x-forwarded-for': 'no-es-una-ip, 198.51.100.20' }),
      { trustedProxyHops: 2 }
    )

    expect(result.ip).toBe(UNIDENTIFIED_CLIENT_IP)
    // No debe caer en la entrada de la izquierda (la escribe el cliente).
    expect(result.ip).not.toBe('198.51.100.20')
  })

  it('falla cerrado sin header aunque haya configuración', () => {
    const result = resolveClientIp(headersOf({}), { trustedProxyHops: 1 })
    expect(result.ip).toBe(UNIDENTIFIED_CLIENT_IP)
    expect(result.source).toBe('unidentified')
  })

  it('normaliza espacios, comillas y el puerto de la entrada elegida', () => {
    const quoted = resolveClientIp(
      headersOf({ 'x-forwarded-for': '  "203.0.113.10" , 198.51.100.20 ' }),
      { trustedProxyHops: 2 }
    )
    const withPort = resolveClientIp(
      headersOf({ 'x-forwarded-for': '203.0.113.10:51234' }),
      { trustedProxyHops: 1 }
    )

    expect(quoted.ip).toBe('203.0.113.10')
    expect(withPort.ip).toBe('203.0.113.10')
  })

  it('acepta IPv6 (comprimida, completa y entre corchetes) y la normaliza', () => {
    expect(
      resolveClientIp(headersOf({ 'x-forwarded-for': '2001:DB8::1' }), { trustedProxyHops: 1 }).ip
    ).toBe('2001:db8::1')
    expect(
      resolveClientIp(
        headersOf({ 'x-forwarded-for': '2001:0db8:0000:0000:0000:0000:0000:0001' }),
        { trustedProxyHops: 1 }
      ).ip
    ).toBe('2001:0db8:0000:0000:0000:0000:0000:0001')
    expect(
      resolveClientIp(headersOf({ 'x-forwarded-for': '[2001:db8::1]:443' }), { trustedProxyHops: 1 }).ip
    ).toBe('2001:db8::1')
  })

  it('rechaza IPv4 fuera de rango y valores especiales del header', () => {
    for (const value of ['999.0.0.1', 'unknown', '-', '1.2.3']) {
      const result = resolveClientIp(headersOf({ 'x-forwarded-for': value }), {
        trustedProxyHops: 1,
      })
      expect(result.ip).toBe(UNIDENTIFIED_CLIENT_IP)
    }
  })
})
