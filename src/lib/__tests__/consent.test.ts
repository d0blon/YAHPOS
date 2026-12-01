/** @jest-environment node */
import {
  CONSENT_COOKIE_NAME,
  CONSENT_HASH_SECRET_ENV_VAR,
  CONSENT_RETENTION_DAYS,
  ConsentHashingUnavailableError,
  hashConsentIdentifier,
  isConsentExpired,
  normalizeDomain,
  readConsentCookie,
  resolveConsentHashSecret,
} from '@/lib/consent'

const SECRET = 'pimienta-de-prueba-con-32-caracteres!'

describe('resolveConsentHashSecret', () => {
  it('acepta una pimienta de 32+ caracteres (con trim)', () => {
    expect(resolveConsentHashSecret({ [CONSENT_HASH_SECRET_ENV_VAR]: `  ${SECRET}  ` }, 'production')).toBe(SECRET)
  })

  it('en producción falla cerrado si falta o es corta', () => {
    expect(resolveConsentHashSecret({}, 'production')).toBeNull()
    expect(resolveConsentHashSecret({ [CONSENT_HASH_SECRET_ENV_VAR]: 'corta' }, 'production')).toBeNull()
  })

  it('fuera de producción usa el fallback de desarrollo', () => {
    expect(resolveConsentHashSecret({}, 'test')).not.toBeNull()
    expect(resolveConsentHashSecret({}, 'development')).not.toBeNull()
  })
})

describe('hashConsentIdentifier', () => {
  it('produce HMAC-SHA256 hex de 64 y es determinista', () => {
    const a = hashConsentIdentifier('ip', '203.0.113.9', SECRET)
    const b = hashConsentIdentifier('ip', '203.0.113.9', SECRET)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(a).toBe(b)
  })

  it('separa los dominios ip/ua y cambia con la pimienta', () => {
    const ip = hashConsentIdentifier('ip', '203.0.113.9', SECRET)
    const ua = hashConsentIdentifier('ua', '203.0.113.9', SECRET)
    const other = hashConsentIdentifier('ip', '203.0.113.9', `${SECRET}-otra`)
    expect(ip).not.toBe(ua)
    expect(ip).not.toBe(other)
  })

  it('no contiene el valor en claro', () => {
    const value = '203.0.113.9'
    const hash = hashConsentIdentifier('ip', value, SECRET)
    expect(hash).not.toContain(value)
    expect(hash).not.toContain('203')
  })

  it('sin pimienta lanza ConsentHashingUnavailableError', () => {
    expect(() => hashConsentIdentifier('ip', '203.0.113.9', null)).toThrow(
      ConsentHashingUnavailableError
    )
  })
})

describe('normalizeDomain', () => {
  it.each([
    ['Tienda.YAHPOS.cl', 'tienda.yahpos.cl'],
    ['tienda.yahpos.cl:443', 'tienda.yahpos.cl'],
    ['tienda.yahpos.cl.', 'tienda.yahpos.cl'],
    ['localhost:3000', 'localhost'],
    ['a-b.yahpos.cl', 'a-b.yahpos.cl'],
  ])('normaliza %s -> %s', (input, expected) => {
    expect(normalizeDomain(input)).toBe(expected)
  })

  it.each([
    [''],
    ['   '],
    ['evil.com/path'],
    ['evil.com?x=1'],
    ['a b.com'],
    ['a..b.com'],
    ['_dmarc.yahpos.cl'],
    ['tienda.yahpos.cl:abc'],
    ['[::1]:3000'],
    ['::1'],
    [`${'a'.repeat(64)}.com`],
    [null],
    [undefined],
  ])('rechaza %p', (input) => {
    expect(normalizeDomain(input as string | null | undefined)).toBeNull()
  })

  it('rechaza un host de más de 253 caracteres', () => {
    expect(normalizeDomain(`${'a'.repeat(250)}.com`)).toBeNull()
  })
})

describe('readConsentCookie', () => {
  it('lee la cookie entre otras', () => {
    const header = `sb-token=abc; ${CONSENT_COOKIE_NAME}=11111111-1111-4111-8111-111111111111; otro=1`
    expect(readConsentCookie(header)).toBe('11111111-1111-4111-8111-111111111111')
  })

  it('devuelve null sin header, sin la cookie o con valor vacío', () => {
    expect(readConsentCookie(null)).toBeNull()
    expect(readConsentCookie('a=1; b=2')).toBeNull()
    expect(readConsentCookie(`${CONSENT_COOKIE_NAME}=`)).toBeNull()
  })

  it('decodifica el valor y tolera un porcentaje inválido', () => {
    expect(readConsentCookie(`${CONSENT_COOKIE_NAME}=a%20b`)).toBe('a b')
    expect(readConsentCookie(`${CONSENT_COOKIE_NAME}=%E0%A4%A`)).toBe('%E0%A4%A')
  })
})

describe('isConsentExpired', () => {
  const now = Date.parse('2026-12-01T00:00:00.000Z')

  it('un consentimiento reciente no está vencido', () => {
    expect(isConsentExpired(new Date(now - 86_400_000).toISOString(), now)).toBe(false)
  })

  it('pasada la retención (730 días) está vencido', () => {
    const justOver = now - (CONSENT_RETENTION_DAYS * 86_400_000 + 1000)
    expect(isConsentExpired(new Date(justOver).toISOString(), now)).toBe(true)
  })

  it('una fecha inválida se trata como vencida (fail-closed)', () => {
    expect(isConsentExpired('no-es-fecha', now)).toBe(true)
  })
})
