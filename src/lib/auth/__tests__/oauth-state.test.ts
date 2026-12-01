/** @jest-environment node */

import {
  createOAuthNonce,
  getOAuthStateSecret,
  looksLikeSealedOAuthState,
  nowInSeconds,
  OAUTH_STATE_TTL_SECONDS,
  openOAuthState,
  sealOAuthState,
  SESSION_SECRET_ENV,
} from '../oauth-state'

const SECRET = 'secreto-de-pruebas-con-mas-de-32-caracteres'
const OTHER_SECRET = 'otro-secreto-de-pruebas-con-32-o-mas-caracteres'

const payload = {
  nonce: createOAuthNonce(),
  next: '/admin?tab=inventario',
  fromOrigin: 'https://tienda.yahpos.cl',
}

describe('getOAuthStateSecret', () => {
  it('exige mínimo 32 caracteres', () => {
    expect(getOAuthStateSecret({ [SESSION_SECRET_ENV]: 'corto' })).toBeNull()
    expect(getOAuthStateSecret({})).toBeNull()
    expect(getOAuthStateSecret({ [SESSION_SECRET_ENV]: SECRET })).toBe(SECRET)
  })
})

describe('sealOAuthState / openOAuthState', () => {
  it('hace round-trip del payload', () => {
    const sealed = sealOAuthState(payload, SECRET)
    expect(sealed).not.toBeNull()

    const opened = openOAuthState(sealed, SECRET)
    expect(opened).toEqual(payload)
  })

  it('no revela el payload en claro (la URL no filtra next ni origin)', () => {
    const sealed = sealOAuthState(payload, SECRET) ?? ''
    expect(sealed).not.toContain('admin')
    expect(sealed).not.toContain('yahpos')
    expect(sealed).not.toContain('/')
  })

  it('rechaza una firma con otro secreto', () => {
    const sealed = sealOAuthState(payload, SECRET)
    expect(openOAuthState(sealed, OTHER_SECRET)).toBeNull()
  })

  it('rechaza un body manipulado', () => {
    const sealed = sealOAuthState(payload, SECRET) ?? ''
    const [body, signature] = sealed.split('.')
    const tampered = Buffer.from(
      JSON.stringify({ v: 'v1', n: payload.nonce, x: nowInSeconds() + 60, nx: '/developer', fo: null })
    ).toString('base64url')

    expect(openOAuthState(`${tampered}.${signature}`, SECRET)).toBeNull()
    expect(openOAuthState(`${body}.${'a'.repeat(43)}`, SECRET)).toBeNull()
  })

  it('rechaza un state expirado', () => {
    const issuedAt = nowInSeconds() - OAUTH_STATE_TTL_SECONDS - 1
    const sealed = sealOAuthState(payload, SECRET, issuedAt)
    expect(openOAuthState(sealed, SECRET)).toBeNull()
  })

  it('rechaza basura y valores nulos sin lanzar', () => {
    expect(openOAuthState(null, SECRET)).toBeNull()
    expect(openOAuthState(undefined, SECRET)).toBeNull()
    expect(openOAuthState('', SECRET)).toBeNull()
    expect(openOAuthState('sin-punto', SECRET)).toBeNull()
    expect(openOAuthState('a.b', SECRET)).toBeNull()
    expect(openOAuthState(sealOAuthState(payload, SECRET), null)).toBeNull()
  })

  it('no firma un next que no sea ruta interna', () => {
    expect(sealOAuthState({ ...payload, next: 'https://evil.test' }, SECRET)).toBeNull()
    expect(sealOAuthState({ ...payload, next: '//evil.test' }, SECRET)).toBeNull()
    expect(sealOAuthState({ ...payload, next: '/\\evil.test' }, SECRET)).not.toBeNull()
    expect(
      openOAuthState(sealOAuthState({ ...payload, next: '/\\evil.test' }, SECRET), SECRET)
    ).not.toBeNull()
  })

  it('no firma un fromOrigin que no sea origin http(s)', () => {
    expect(sealOAuthState({ ...payload, fromOrigin: 'javascript:alert(1)' }, SECRET)).toBeNull()
    expect(sealOAuthState({ ...payload, fromOrigin: 'https://evil.test/path' }, SECRET)).toBeNull()
  })
})

describe('looksLikeSealedOAuthState', () => {
  it('reconoce el state firmado y descarta códigos de Supabase', () => {
    const sealed = sealOAuthState(payload, SECRET)
    expect(looksLikeSealedOAuthState(sealed)).toBe(true)
    expect(looksLikeSealedOAuthState('abc123')).toBe(false)
    expect(looksLikeSealedOAuthState('')).toBe(false)
    expect(looksLikeSealedOAuthState(null)).toBe(false)
    expect(looksLikeSealedOAuthState(`${'a'.repeat(20)}.${'b'.repeat(20)}`)).toBe(false)
  })
})
