import {
  CONSENT_COOKIE_MAX_AGE,
  CONSENT_COOKIE_NAME,
  CONSENT_COOKIE_VERSION,
  NO_CONSENT,
  buildConsentCookie,
  buildConsentCookieDeletion,
  createConsentState,
  grantedCategories,
  hasCategoryConsent,
  hasDecision,
  isOptionalCategory,
  parseConsentCookieValue,
  readCookieValue,
  resolveConsentCookieDomain,
  serializeConsentCookie,
  stripHostPort,
} from '../consent-cookie'

const ISO = '2026-01-02T03:04:05.000Z'

function rawCookie(overrides: Record<string, string> = {}): string {
  const base: Record<string, string> = {
    v: String(CONSENT_COOKIE_VERSION),
    necessary: '1',
    analytics: '0',
    marketing: '0',
    date: ISO,
    ...overrides,
  }
  return new URLSearchParams(base).toString()
}

describe('consent-cookie — parseo de la cookie', () => {
  it('sin cookie no hay consentimiento', () => {
    expect(parseConsentCookieValue(null)).toBe(NO_CONSENT)
    expect(parseConsentCookieValue(undefined)).toBe(NO_CONSENT)
    expect(parseConsentCookieValue('')).toBe(NO_CONSENT)
  })

  it('acepta una cookie completa y devuelve las categorías', () => {
    const state = parseConsentCookieValue(rawCookie({ analytics: '1' }))

    expect(state.version).toBe(CONSENT_COOKIE_VERSION)
    expect(state.necessary).toBe(true)
    expect(state.analytics).toBe(true)
    expect(state.marketing).toBe(false)
    expect(state.date).toBe(ISO)
    expect(state.decidedAt).toBe(Date.parse(ISO))
    expect(hasDecision(state)).toBe(true)
  })

  it('una versión distinta invalida la decisión (se vuelve a preguntar)', () => {
    expect(parseConsentCookieValue(rawCookie({ v: '2' }))).toBe(NO_CONSENT)
    expect(parseConsentCookieValue(rawCookie({ v: 'no-es-numero' }))).toBe(NO_CONSENT)
  })

  it('sin fecha válida no es una decisión auditable', () => {
    expect(parseConsentCookieValue(rawCookie({ date: '' }))).toBe(NO_CONSENT)
    expect(parseConsentCookieValue(rawCookie({ date: 'ayer' }))).toBe(NO_CONSENT)

    const withoutDate = new URLSearchParams({ v: '1', necessary: '1' }).toString()
    expect(parseConsentCookieValue(withoutDate)).toBe(NO_CONSENT)
  })

  it('categorías ausentes se interpretan como rechazadas, no como aceptadas', () => {
    const sinCategorias = new URLSearchParams({ v: '1', date: ISO }).toString()
    const state = parseConsentCookieValue(sinCategorias)

    expect(state.analytics).toBe(false)
    expect(state.marketing).toBe(false)
    expect(state.necessary).toBe(true)
  })

  it('serializa y vuelve a parsear sin perder nada', () => {
    const original = createConsentState({ analytics: true, marketing: false }, new Date(ISO))
    const parsed = parseConsentCookieValue(serializeConsentCookie(original))

    expect(parsed.analytics).toBe(true)
    expect(parsed.marketing).toBe(false)
    expect(parsed.date).toBe(ISO)
    expect(parsed.version).toBe(CONSENT_COOKIE_VERSION)
  })
})

describe('consent-cookie — lectura desde document.cookie', () => {
  it('encuentra la cookie entre otras', () => {
    const cookie = `otra=1; ${CONSENT_COOKIE_NAME}=${rawCookie()}; tema=dark`
    expect(readCookieValue(cookie)).toBe(rawCookie())
  })

  it('no confunde nombres que la contienen como sufijo', () => {
    expect(readCookieValue(`x${CONSENT_COOKIE_NAME}=trampa`)).toBeNull()
  })

  it('devuelve null si no está', () => {
    expect(readCookieValue('a=1; b=2')).toBeNull()
    expect(readCookieValue(null)).toBeNull()
  })
})

describe('consent-cookie — dominio de la cookie', () => {
  it('comparte la decisión en yahpos.cl y cualquier subdominio', () => {
    expect(resolveConsentCookieDomain('yahpos.cl')).toBe('.yahpos.cl')
    expect(resolveConsentCookieDomain('YAHPOS.CL')).toBe('.yahpos.cl')
    expect(resolveConsentCookieDomain('www.yahpos.cl')).toBe('.yahpos.cl')
    expect(resolveConsentCookieDomain('tienda.foo.yahpos.cl:3000')).toBe('.yahpos.cl')
    expect(resolveConsentCookieDomain('yahpos.cl.')).toBe('.yahpos.cl')
  })

  it('no filtra la decisión a dominios ajenos ni a hosts de desarrollo', () => {
    expect(resolveConsentCookieDomain('notyahpos.cl')).toBeNull()
    expect(resolveConsentCookieDomain('yahpos.cl.evil.com')).toBeNull()
    expect(resolveConsentCookieDomain('evil-yahpos.cl')).toBeNull()
    expect(resolveConsentCookieDomain('austral-market.localhost:3000')).toBeNull()
    expect(resolveConsentCookieDomain('localhost')).toBeNull()
    expect(resolveConsentCookieDomain('127.0.0.1:3000')).toBeNull()
    expect(resolveConsentCookieDomain('')).toBeNull()
    expect(resolveConsentCookieDomain(null)).toBeNull()
    expect(resolveConsentCookieDomain(undefined)).toBeNull()
  })

  it('quita el puerto también en literales IPv6', () => {
    expect(stripHostPort('yahpos.cl:3000')).toBe('yahpos.cl')
    expect(stripHostPort('[::1]:3000')).toBe('[::1]')
    expect(stripHostPort('  LocalHost  ')).toBe('localhost')
  })
})

describe('consent-cookie — atributos del Set-Cookie', () => {
  it('usa Path, SameSite y Max-Age de un año', () => {
    const cookie = buildConsentCookie(createConsentState({}), { hostname: 'localhost' })

    expect(cookie.startsWith(`${CONSENT_COOKIE_NAME}=`)).toBe(true)
    expect(cookie).toContain('Path=/')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain(`Max-Age=${CONSENT_COOKIE_MAX_AGE}`)
    expect(cookie).not.toContain('Domain=')
  })

  it('añade Domain=.yahpos.cl solo en el dominio de la plataforma', () => {
    const cookie = buildConsentCookie(createConsentState({}), { hostname: 'tienda.yahpos.cl' })
    expect(cookie).toContain('Domain=.yahpos.cl')
  })

  it('solo marca Secure sobre HTTPS (en HTTP local el browser la descartaría)', () => {
    const sinTls = buildConsentCookie(createConsentState({}), { hostname: 'localhost', secure: false })
    const conTls = buildConsentCookie(createConsentState({}), { hostname: 'yahpos.cl', secure: true })

    expect(sinTls).not.toContain('Secure')
    expect(conTls).toContain('Secure')
  })

  it('el borrado repite Path/Domain y usa Max-Age=0', () => {
    const deletion = buildConsentCookieDeletion({ hostname: 'www.yahpos.cl' })

    expect(deletion).toContain('Max-Age=0')
    expect(deletion).toContain('Path=/')
    expect(deletion).toContain('Domain=.yahpos.cl')
  })
})

describe('consent-cookie — reglas de categorías', () => {
  it('las necesarias siempre están concedidas, incluso sin decisión', () => {
    expect(hasCategoryConsent(NO_CONSENT, 'necessary')).toBe(true)
    expect(hasCategoryConsent(NO_CONSENT, 'analytics')).toBe(false)
  })

  it('lista solo las categorías opcionales concedidas', () => {
    const state = createConsentState({ analytics: true })
    expect(grantedCategories(state)).toEqual(['analytics'])
    expect(grantedCategories(NO_CONSENT)).toEqual([])
  })

  it('distingue necesarias de opcionales', () => {
    expect(isOptionalCategory('necessary')).toBe(false)
    expect(isOptionalCategory('analytics')).toBe(true)
    expect(isOptionalCategory('marketing')).toBe(true)
  })

  it('el estado creado queda congelado y fechado en UTC', () => {
    const state = createConsentState({ marketing: true }, new Date(ISO))

    expect(Object.isFrozen(state)).toBe(true)
    expect(state.date).toBe(ISO)
    expect(state.decidedAt).toBe(Date.parse(ISO))
    expect(state.marketing).toBe(true)
    expect(state.analytics).toBe(false)
    expect(state.necessary).toBe(true)
  })
})
