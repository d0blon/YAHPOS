/** @jest-environment node */
import { DELETE, GET, POST } from '../consent/route'
import { GET as purgeGET, POST as purgePOST } from '../consent/purge/route'
import { createAdminClient, createClient } from '@/lib/supabase'
import { rateLimit } from '@/lib/ratelimit'
import { CONSENT_COOKIE_NAME, hashConsentIdentifier } from '@/lib/consent'

jest.mock('@/lib/supabase', () => ({ createClient: jest.fn(), createAdminClient: jest.fn() }))
jest.mock('@/lib/ratelimit', () => ({
  rateLimit: { consent: { limit: jest.fn() }, critical: { limit: jest.fn() } },
}))

type QueryResult = { data: unknown; error: unknown }

interface Query {
  select: jest.Mock
  eq: jest.Mock
  limit: jest.Mock
  insert: jest.Mock
  delete: jest.Mock
  single: jest.Mock
  maybeSingle: jest.Mock
  then: (resolve: (value: QueryResult) => unknown, reject?: (reason: unknown) => unknown) => Promise<unknown>
}

function buildQuery(result: QueryResult): Query {
  const query = {} as Query
  const chain = () => query
  query.select = jest.fn(chain)
  query.eq = jest.fn(chain)
  query.limit = jest.fn(chain)
  query.insert = jest.fn(chain)
  query.delete = jest.fn(chain)
  query.single = jest.fn(() => Promise.resolve(result))
  query.maybeSingle = jest.fn(() => Promise.resolve(result))
  query.then = (resolve, reject) => Promise.resolve(result).then(resolve, reject)
  return query
}

const STORE_ID = '22222222-2222-4222-8222-222222222222'
const ROW_ID = '33333333-3333-4333-8333-333333333333'
const OTHER_ID = '44444444-4444-4444-8444-444444444444'
const HOST = 'tienda.yahpos.cl'
const CLIENT_IP = '203.0.113.9'
const USER_AGENT = 'Mozilla/5.0 (lab)'
const ACCEPTED_AT = '2026-11-30T12:00:00.000Z'

const VALID_BODY = {
  consentVersion: '2026-12-01',
  categories: { necessary: true, preferences: true, analytics: false, marketing: false },
}

const CONSENT_ROW = {
  id: ROW_ID,
  store_id: STORE_ID,
  domain: HOST,
  consent_version: '2026-12-01',
  categories: VALID_BODY.categories,
  accepted_at: ACCEPTED_AT,
}

const consentLimit = jest.mocked(rateLimit.consent.limit)
const criticalLimit = jest.mocked(rateLimit.critical.limit)
const createClientMock = jest.mocked(createClient)
const createAdminClientMock = jest.mocked(createAdminClient)

const ORIGINAL_HOPS = process.env.TRUSTED_PROXY_HOPS
const ORIGINAL_CRON_SECRET = process.env.CRON_SECRET
const ORIGINAL_HASH_SECRET = process.env.CONSENT_HASH_SECRET

function allowRateLimits() {
  const result = { success: true, limit: 60, remaining: 59, reset: Date.now() + 600_000 }
  consentLimit.mockResolvedValue(result)
  criticalLimit.mockResolvedValue(result)
}

function useAdmin(query: Query, rpc: jest.Mock = jest.fn(() => Promise.resolve({ data: 0, error: null }))) {
  const client = { from: jest.fn(() => query), rpc }
  createAdminClientMock.mockReturnValue(client as never)
  return client
}

function useAnon(storeId: string | null = STORE_ID) {
  const busySingle = jest.fn(() => Promise.resolve({ data: storeId ? { id: storeId } : null, error: null }))
  const client = { rpc: jest.fn(() => ({ maybeSingle: busySingle })) }
  createClientMock.mockResolvedValue(client as never)
  return client
}

function postRequest(body: unknown, headers: Record<string, string> = {}) {
  return new Request('http://localhost/api/consent', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      host: HOST,
      'x-forwarded-for': CLIENT_IP,
      'user-agent': USER_AGENT,
      ...headers,
    },
    body: JSON.stringify(body),
  })
}

function cookieRequest(method: 'GET' | 'DELETE', cookie?: string) {
  return new Request('http://localhost/api/consent', {
    method,
    headers: cookie ? { cookie } : {},
  })
}

function purgeRequest(method: 'GET' | 'POST', authorization?: string) {
  return new Request('http://localhost/api/consent/purge', {
    method,
    headers: authorization ? { authorization } : {},
  })
}

beforeAll(() => {
  // resolveClientIp deja de compartir bucket global y toma la IP del header.
  process.env.TRUSTED_PROXY_HOPS = '1'
  delete process.env.CONSENT_HASH_SECRET
})

afterAll(() => {
  if (ORIGINAL_HOPS === undefined) delete process.env.TRUSTED_PROXY_HOPS
  else process.env.TRUSTED_PROXY_HOPS = ORIGINAL_HOPS
  if (ORIGINAL_CRON_SECRET === undefined) delete process.env.CRON_SECRET
  else process.env.CRON_SECRET = ORIGINAL_CRON_SECRET
  if (ORIGINAL_HASH_SECRET === undefined) delete process.env.CONSENT_HASH_SECRET
  else process.env.CONSENT_HASH_SECRET = ORIGINAL_HASH_SECRET
})

beforeEach(() => {
  jest.clearAllMocks()
  allowRateLimits()
  useAnon()
})

describe('POST /api/consent', () => {
  it('201 registra el consentimiento con hashes y devuelve la cookie httpOnly', async () => {
    const query = buildQuery({ data: CONSENT_ROW, error: null })
    const admin = useAdmin(query)

    const res = await POST(postRequest(VALID_BODY))
    const body = (await res.json()) as { consent: Record<string, unknown> }

    expect(res.status).toBe(201)
    expect(admin.from).toHaveBeenCalledWith('cookie_consents')

    const inserted = query.insert.mock.calls[0][0] as Record<string, unknown>
    expect(inserted).toMatchObject({
      store_id: STORE_ID,
      domain: HOST,
      consent_version: '2026-12-01',
      categories: VALID_BODY.categories,
    })
    expect(inserted.ip_hash).toBe(hashConsentIdentifier('ip', CLIENT_IP))
    expect(inserted.user_agent_hash).toBe(hashConsentIdentifier('ua', USER_AGENT))
    expect(inserted.ip_hash).toMatch(/^[0-9a-f]{64}$/)
    // Nunca sale la IP/UA en claro ni una columna llamada `ip`.
    expect(Object.keys(inserted)).not.toContain('ip')
    expect(JSON.stringify(inserted)).not.toContain(CLIENT_IP)
    expect(JSON.stringify(inserted)).not.toContain(USER_AGENT)

    expect(body.consent).toMatchObject({ id: ROW_ID, storeId: STORE_ID, consentVersion: '2026-12-01' })
    expect(JSON.stringify(body)).not.toContain('ip_hash')
    expect(JSON.stringify(body)).not.toContain('user_agent_hash')

    const setCookie = res.headers.get('set-cookie') ?? ''
    expect(setCookie).toContain(`${CONSENT_COOKIE_NAME}=${ROW_ID}`)
    expect(setCookie).toMatch(/HttpOnly/i)
    expect(setCookie).toMatch(/SameSite=lax/i)
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('normaliza el puerto del header Host', async () => {
    const query = buildQuery({ data: CONSENT_ROW, error: null })
    useAdmin(query)

    const res = await POST(postRequest(VALID_BODY, { host: 'Tienda.YAHPOS.cl:3000' }))

    expect(res.status).toBe(201)
    expect((query.insert.mock.calls[0][0] as Record<string, unknown>).domain).toBe(HOST)
  })

  it('deja store_id en NULL cuando el host no es de una tienda (host raíz)', async () => {
    useAnon(null)
    const query = buildQuery({ data: { ...CONSENT_ROW, store_id: null }, error: null })
    useAdmin(query)

    const res = await POST(postRequest(VALID_BODY))

    expect(res.status).toBe(201)
    expect((query.insert.mock.calls[0][0] as Record<string, unknown>).store_id).toBeNull()
  })

  it('400 sin escribir si el body trae campos extra (p. ej. domain o ip)', async () => {
    const query = buildQuery({ data: CONSENT_ROW, error: null })
    useAdmin(query)

    const res = await POST(postRequest({ ...VALID_BODY, domain: 'otra.cl' }))

    expect(res.status).toBe(400)
    expect(query.insert).not.toHaveBeenCalled()
  })

  it.each([
    ['necessary=false', { necessary: false, preferences: true, analytics: false, marketing: false }],
    ['falta marketing', { necessary: true, preferences: true, analytics: false }],
    ['categoría no booleana', { necessary: true, preferences: 'si', analytics: false, marketing: false }],
    ['clave extra', { necessary: true, preferences: false, analytics: false, marketing: false, ads: true }],
  ])('400 sin escribir con categories inválidas (%s)', async (_label, categories) => {
    const query = buildQuery({ data: CONSENT_ROW, error: null })
    useAdmin(query)

    const res = await POST(postRequest({ consentVersion: '2026-12-01', categories }))

    expect(res.status).toBe(400)
    expect(query.insert).not.toHaveBeenCalled()
  })

  it('400 sin escribir si consentVersion es inválida', async () => {
    const query = buildQuery({ data: CONSENT_ROW, error: null })
    useAdmin(query)

    const res = await POST(postRequest({ ...VALID_BODY, consentVersion: '../admin' }))

    expect(res.status).toBe(400)
    expect(query.insert).not.toHaveBeenCalled()
  })

  it('429 con Retry-After cuando el rate limit bloquea, sin tocar la base', async () => {
    consentLimit.mockResolvedValue({
      success: false,
      limit: 60,
      remaining: 0,
      reset: Date.now() + 120_000,
    })
    const query = buildQuery({ data: CONSENT_ROW, error: null })
    useAdmin(query)

    const res = await POST(postRequest(VALID_BODY))

    expect(res.status).toBe(429)
    expect(res.headers.get('retry-after')).toBe('120')
    expect(query.insert).not.toHaveBeenCalled()
    expect(createAdminClientMock).not.toHaveBeenCalled()
  })

  it('503 fail-closed cuando el limitador no está disponible en producción', async () => {
    consentLimit.mockResolvedValue({
      success: false,
      limit: 60,
      remaining: 0,
      reset: Date.now() + 60_000,
      unavailable: true,
    })
    const query = buildQuery({ data: CONSENT_ROW, error: null })
    useAdmin(query)

    const res = await POST(postRequest(VALID_BODY))

    expect(res.status).toBe(503)
    expect(query.insert).not.toHaveBeenCalled()
  })

  it('400 si no hay Host válido y no escribe', async () => {
    const query = buildQuery({ data: CONSENT_ROW, error: null })
    useAdmin(query)

    const res = await POST(postRequest(VALID_BODY, { host: 'evil.com/path' }))

    expect(res.status).toBe(400)
    expect(query.insert).not.toHaveBeenCalled()
  })

  it('500 opaco si el INSERT falla (sin filtrar el error de PostgREST)', async () => {
    const query = buildQuery({ data: null, error: { message: 'permission denied for table cookie_consents' } })
    useAdmin(query)

    const res = await POST(postRequest(VALID_BODY))
    const body = (await res.json()) as Record<string, unknown>

    expect(res.status).toBe(500)
    expect(body.errorId).toMatch(/^err_[a-z0-9]+$/)
    expect(JSON.stringify(body)).not.toContain('permission denied')
  })
})

describe('GET /api/consent', () => {
  it('200 con el propio consentimiento sin hashes', async () => {
    const query = buildQuery({ data: CONSENT_ROW, error: null })
    const admin = useAdmin(query)

    const res = await GET(cookieRequest('GET', `${CONSENT_COOKIE_NAME}=${ROW_ID}`))
    const body = (await res.json()) as { consent: Record<string, unknown> }

    expect(res.status).toBe(200)
    expect(admin.from).toHaveBeenCalledWith('cookie_consents')
    expect(query.eq).toHaveBeenCalledWith('id', ROW_ID)
    expect(query.limit).toHaveBeenCalledWith(1)
    // Columnas explícitas: nunca `select('*')` ni hashes.
    expect(query.select).toHaveBeenCalledWith('id, store_id, domain, consent_version, categories, accepted_at')
    expect(body.consent).toMatchObject({ id: ROW_ID, consentVersion: '2026-12-01' })
    expect(JSON.stringify(body)).not.toContain('ip_hash')
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('200 { consent: null } sin cookie, sin consultar la base', async () => {
    const query = buildQuery({ data: CONSENT_ROW, error: null })
    useAdmin(query)

    const res = await GET(cookieRequest('GET'))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body).toEqual({ consent: null })
    expect(query.select).not.toHaveBeenCalled()
  })

  it('200 { consent: null } con un id de cookie malformado (no enumerable)', async () => {
    const query = buildQuery({ data: CONSENT_ROW, error: null })
    useAdmin(query)

    const res = await GET(cookieRequest('GET', `${CONSENT_COOKIE_NAME}=../../etc/passwd`))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ consent: null })
    expect(query.select).not.toHaveBeenCalled()
  })

  it('200 { consent: null } si la cookie apunta a un registro inexistente', async () => {
    const query = buildQuery({ data: null, error: null })
    useAdmin(query)

    const res = await GET(cookieRequest('GET', `${CONSENT_COOKIE_NAME}=${OTHER_ID}`))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ consent: null })
  })

  it('200 { consent: null } si el registro está fuera de la retención (730 días)', async () => {
    const old = new Date(Date.now() - 731 * 86_400_000).toISOString()
    const query = buildQuery({ data: { ...CONSENT_ROW, accepted_at: old }, error: null })
    useAdmin(query)

    const res = await GET(cookieRequest('GET', `${CONSENT_COOKIE_NAME}=${ROW_ID}`))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ consent: null })
  })

  it('500 opaco si la consulta falla', async () => {
    const query = buildQuery({ data: null, error: { message: 'relation does not exist' } })
    useAdmin(query)

    const res = await GET(cookieRequest('GET', `${CONSENT_COOKIE_NAME}=${ROW_ID}`))

    expect(res.status).toBe(500)
  })
})

describe('DELETE /api/consent', () => {
  it('200 deleted=true y limpia la cookie cuando borra el propio registro', async () => {
    const query = buildQuery({ data: [{ id: ROW_ID }], error: null })
    useAdmin(query)

    const res = await DELETE(cookieRequest('DELETE', `${CONSENT_COOKIE_NAME}=${ROW_ID}`))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body).toEqual({ deleted: true })
    expect(query.delete).toHaveBeenCalled()
    expect(query.eq).toHaveBeenCalledWith('id', ROW_ID)
    const setCookie = res.headers.get('set-cookie') ?? ''
    expect(setCookie).toContain(`${CONSENT_COOKIE_NAME}=`)
    expect(setCookie).toMatch(/Max-Age=0/i)
  })

  it('200 deleted=false sin cookie y sin tocar la base', async () => {
    const query = buildQuery({ data: [{ id: ROW_ID }], error: null })
    useAdmin(query)

    const res = await DELETE(cookieRequest('DELETE'))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ deleted: false })
    expect(query.delete).not.toHaveBeenCalled()
    const setCookie = res.headers.get('set-cookie') ?? ''
    expect(setCookie).toMatch(/Max-Age=0/i)
    expect(setCookie).toMatch(/HttpOnly/i)
  })

  it('200 deleted=false si el registro ya no existe', async () => {
    const query = buildQuery({ data: [], error: null })
    useAdmin(query)

    const res = await DELETE(cookieRequest('DELETE', `${CONSENT_COOKIE_NAME}=${OTHER_ID}`))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ deleted: false })
  })
})

describe('/api/consent/purge', () => {
  const SECRET = 'cron-secret-de-prueba-1234567890'

  beforeEach(() => {
    process.env.CRON_SECRET = SECRET
  })

  it('503 fail-closed si CRON_SECRET no está configurada', async () => {
    delete process.env.CRON_SECRET
    const rpc = jest.fn()
    useAdmin(buildQuery({ data: null, error: null }), rpc)

    const res = await purgePOST(purgeRequest('POST', `Bearer ${SECRET}`))

    expect(res.status).toBe(503)
    expect(rpc).not.toHaveBeenCalled()
  })

  it.each([
    ['sin header', undefined],
    ['token incorrecto', 'Bearer otro-token'],
    ['sin esquema Bearer', `Basic ${SECRET}`],
  ])('401 con %s', async (_label, header) => {
    const rpc = jest.fn()
    useAdmin(buildQuery({ data: null, error: null }), rpc)

    const res = await purgePOST(purgeRequest('POST', header))

    expect(res.status).toBe(401)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('200 borra por retención con el bearer correcto (POST)', async () => {
    const rpc = jest.fn(() => Promise.resolve({ data: 3, error: null }))
    useAdmin(buildQuery({ data: null, error: null }), rpc)

    const res = await purgePOST(purgeRequest('POST', `Bearer ${SECRET}`))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body).toEqual({ deleted: 3, retentionDays: 730 })
    expect(rpc).toHaveBeenCalledWith('purge_expired_cookie_consents', { p_retention_days: 730 })
  })

  it('GET también purga (compatibilidad con Vercel Cron)', async () => {
    const rpc = jest.fn(() => Promise.resolve({ data: 0, error: null }))
    useAdmin(buildQuery({ data: null, error: null }), rpc)

    const res = await purgeGET(purgeRequest('GET', `Bearer ${SECRET}`))

    expect(res.status).toBe(200)
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('500 opaco si la RPC falla', async () => {
    const rpc = jest.fn(() => Promise.resolve({ data: null, error: { message: 'function not found' } }))
    useAdmin(buildQuery({ data: null, error: null }), rpc)

    const res = await purgePOST(purgeRequest('POST', `Bearer ${SECRET}`))

    expect(res.status).toBe(500)
    expect(JSON.stringify(await res.json())).not.toContain('function not found')
  })
})
