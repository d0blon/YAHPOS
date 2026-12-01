/** @jest-environment node */

import {
  getSessionCookieDomain,
  getSessionCookieOptions,
  normalizeSessionCookieDomain,
  SESSION_COOKIE_DOMAIN_ENV,
} from '../session-cookie'

describe('normalizeSessionCookieDomain', () => {
  it('normaliza el dominio a la forma con punto inicial', () => {
    expect(normalizeSessionCookieDomain('yahpos.cl')).toBe('.yahpos.cl')
    expect(normalizeSessionCookieDomain('.yahpos.cl')).toBe('.yahpos.cl')
    expect(normalizeSessionCookieDomain('  .YAHpos.CL  ')).toBe('.yahpos.cl')
    expect(normalizeSessionCookieDomain('app.yahpos.cl')).toBe('.app.yahpos.cl')
  })

  it('rechaza valores que el navegador no aceptaría como Domain', () => {
    expect(normalizeSessionCookieDomain(undefined)).toBeNull()
    expect(normalizeSessionCookieDomain('')).toBeNull()
    expect(normalizeSessionCookieDomain('   ')).toBeNull()
    expect(normalizeSessionCookieDomain('https://yahpos.cl')).toBeNull()
    expect(normalizeSessionCookieDomain('.yahpos.cl/api')).toBeNull()
    expect(normalizeSessionCookieDomain('.yahpos.cl:3000')).toBeNull()
    expect(normalizeSessionCookieDomain('localhost')).toBeNull()
    expect(normalizeSessionCookieDomain('.localhost')).toBeNull()
    expect(normalizeSessionCookieDomain('127.0.0.1')).toBeNull()
    expect(normalizeSessionCookieDomain('[::1]')).toBeNull()
    expect(normalizeSessionCookieDomain('yahpos')).toBeNull()
    expect(normalizeSessionCookieDomain('yah pos.cl')).toBeNull()
  })
})

describe('getSessionCookieDomain', () => {
  it('lee SESSION_COOKIE_DOMAIN del entorno', () => {
    expect(getSessionCookieDomain({ [SESSION_COOKIE_DOMAIN_ENV]: '.yahpos.cl' })).toBe('.yahpos.cl')
  })

  it('sin variable devuelve null (cookie host-only, caso localhost)', () => {
    expect(getSessionCookieDomain({})).toBeNull()
  })
})

describe('getSessionCookieOptions', () => {
  it('en localhost no agrega Domain y no exige Secure', () => {
    const options = getSessionCookieOptions({ secure: false, source: {} })
    expect(options).toEqual({ path: '/', sameSite: 'lax', secure: false })
    expect('domain' in options).toBe(false)
  })

  it('en producción agrega el Domain compartido con Secure y SameSite=Lax', () => {
    const options = getSessionCookieOptions({
      secure: true,
      source: { [SESSION_COOKIE_DOMAIN_ENV]: '.yahpos.cl' },
    })
    expect(options).toEqual({ path: '/', sameSite: 'lax', secure: true, domain: '.yahpos.cl' })
  })
})
