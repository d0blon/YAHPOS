/**
 * QA t_d8e3433e — Gate de autorización por rol (A-01/A-02 y withAuth({roles})).
 *
 * A diferencia de los tests existentes de rutas (que mockean `withAuth`), este
 * test NO mockea el gate: ejecuta el `withAuth` real y los handlers reales, y
 * sólo sustituye la frontera de Supabase (createClient). Así verifica que:
 *   - sin sesión -> 401
 *   - sesión sin tienda -> 403
 *   - rol insuficiente -> 403 (con el mensaje del gate)
 *   - rol suficiente -> pasa el gate
 *   - una ruta con withAuth() SIN `roles` deja pasar a un `customer`
 *     (documenta el alcance no cubierto A-07, diferido a t_f91f8a8b).
 *
 * @jest-environment node
 */
import { withAuth, MANAGEMENT_ROLES, STAFF_ROLES } from '@/lib/api-utils'
import { createClient } from '@/lib/supabase'
import { GET as settingsGET, PATCH as settingsPATCH } from '../settings/route'
import { PATCH as ordersPATCH } from '../orders/route'
import { POST as productsPOST } from '../products/route'
import { PATCH as productPATCH, DELETE as productDELETE } from '../products/[id]/route'
import { GET as terminalsGET, POST as terminalsPOST } from '../terminals/route'
import { PATCH as terminalPATCH, DELETE as terminalDELETE } from '../terminals/[id]/route'
import { POST as approvePOST } from '../admin/inventory/adjustments/[id]/approve/route'
import { POST as invoiceUploadPOST } from '../admin/inventory/adjustments/upload/route'
import { POST as customerVerifyPOST } from '../customers/verify/route'
import { POST as settingsInitPOST } from '../settings/init/route'
import { POST as logoUploadPOST } from '../settings/upload-logo/route'
import { GET as staffGET } from '../staff/route'
import { GET as customersGET, POST as customersPOST, DELETE as customersDELETE } from '../customers/route'
import { GET as cashSessionsGET, POST as cashSessionsPOST } from '../cash-sessions/route'
import { GET as cashMovementsGET } from '../cash-movements/route'
import { GET as posDraftGET } from '../pos/draft/route'
import { GET as adjustmentsGET } from '../admin/inventory/adjustments/route'
import { GET as adminSessionsGET } from '../admin/cash-sessions/route'
import { GET as sessionSalesGET } from '../admin/cash-sessions/[id]/sales/route'
import { GET as branchesGET } from '../branches/route'
import { GET as categoriesGET } from '../categories/route'
import { PATCH as subscriptionsPATCH } from '../subscriptions/route'

jest.mock('@/lib/supabase', () => ({ createClient: jest.fn(), createAdminClient: jest.fn() }))

type Row = Record<string, unknown>

function builder(result: { data: unknown; error: unknown }) {
  const self: Record<string, unknown> = {}
  const chain = () => self
  self.select = jest.fn(chain)
  self.eq = jest.fn(chain)
  self.in = jest.fn(chain)
  self.is = jest.fn(chain)
  self.order = jest.fn(chain)
  self.update = jest.fn(chain)
  self.insert = jest.fn(chain)
  self.delete = jest.fn(chain)
  self.single = jest.fn(() => Promise.resolve(result))
  self.limit = jest.fn(() => Promise.resolve(result))
  self.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject)
  return self
}

const USER = { id: 'aaaaaaaa-0000-0000-0000-000000000006', email: 'customer@test.cl' }

function fakeClient(opts: { user?: { id: string; email?: string } | null; profile?: Row | null }) {
  const user = opts.user === undefined ? USER : opts.user
  const profile = opts.profile === undefined ? { store_id: 'store-A', role: 'customer' } : opts.profile
  return {
    auth: {
      getUser: jest.fn(() =>
        user
          ? Promise.resolve({ data: { user }, error: null })
          : Promise.resolve({ data: { user: null }, error: { message: 'invalid JWT' } })
      ),
    },
    from: jest.fn((table: string) => {
      if (table === 'profiles') return builder({ data: profile, error: null })
      if (table === 'stores') return builder({ data: { city: 'X', commune: 'Y', region: 'Z' }, error: null })
      if (table === 'settings') return builder({ data: [], error: null })
      return builder({ data: null, error: null })
    }),
  }
}

function useClient(opts: Parameters<typeof fakeClient>[0]) {
  const client = fakeClient(opts)
  jest.mocked(createClient).mockResolvedValue(client as never)
  return client
}

const req = (body: unknown = {}) =>
  new Request('http://localhost/api/x', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

beforeEach(() => {
  jest.clearAllMocks()
})

describe('withAuth — autenticación', () => {
  it('sin sesión devuelve 401', async () => {
    useClient({ user: null })
    const res = await withAuth()
    expect('error' in res).toBe(true)
    if ('error' in res) expect(res.error.status).toBe(401)
  })

  it('sesión sin tienda devuelve 403 (no llega a evaluar rol)', async () => {
    useClient({ profile: { store_id: null, role: 'customer' } })
    const res = await withAuth()
    if (!('error' in res)) throw new Error('debió rechazar')
    expect(res.error.status).toBe(403)
  })
})

describe('withAuth — autorización por rol', () => {
  it('customer contra MANAGEMENT_ROLES -> 403', async () => {
    useClient({ profile: { store_id: 'store-A', role: 'customer' } })
    const res = await withAuth({ roles: MANAGEMENT_ROLES })
    if (!('error' in res)) throw new Error('debió rechazar')
    expect(res.error.status).toBe(403)
    expect(await res.error.json()).toMatchObject({ error: expect.stringContaining('Prohibido') })
  })

  it('customer contra STAFF_ROLES -> 403', async () => {
    useClient({ profile: { store_id: 'store-A', role: 'customer' } })
    const res = await withAuth({ roles: STAFF_ROLES })
    expect('error' in res && res.error.status).toBe(403)
  })

  it('warehouse contra STAFF_ROLES -> 403 (RLS sí le deja leer órdenes: inconsistencia conocida)', async () => {
    useClient({ profile: { store_id: 'store-A', role: 'warehouse' } })
    const res = await withAuth({ roles: STAFF_ROLES })
    expect('error' in res && res.error.status).toBe(403)
  })

  it('cashier contra STAFF_ROLES -> pasa', async () => {
    useClient({ profile: { store_id: 'store-A', role: 'cashier' } })
    const res = await withAuth({ roles: STAFF_ROLES })
    expect('error' in res).toBe(false)
  })

  it('owner contra MANAGEMENT_ROLES -> pasa', async () => {
    useClient({ profile: { store_id: 'store-A', role: 'owner' } })
    const res = await withAuth({ roles: MANAGEMENT_ROLES })
    expect('error' in res).toBe(false)
  })

  it('rol con mayúsculas se normaliza (OWNER pasa MANAGEMENT_ROLES)', async () => {
    useClient({ profile: { store_id: 'store-A', role: 'OWNER' } })
    const res = await withAuth({ roles: MANAGEMENT_ROLES })
    expect('error' in res).toBe(false)
  })

  it('withAuth() SIN roles deja pasar a un customer (alcance A-07 no cubierto)', async () => {
    useClient({ profile: { store_id: 'store-A', role: 'customer' } })
    const res = await withAuth()
    expect('error' in res).toBe(false)
  })
})

describe('handlers reales — 403 por rol insuficiente', () => {
  it('GET /api/settings como customer -> 403', async () => {
    useClient({ profile: { store_id: 'store-A', role: 'customer' } })
    const res = await settingsGET()
    expect(res.status).toBe(403)
  })

  it('PATCH /api/settings como customer -> 403', async () => {
    useClient({ profile: { store_id: 'store-A', role: 'customer' } })
    const res = await settingsPATCH(req({ store_name: 'X' }))
    expect(res.status).toBe(403)
  })

  it('PATCH /api/settings como cashier -> 403 (solo gestión)', async () => {
    useClient({ profile: { store_id: 'store-A', role: 'cashier' } })
    const res = await settingsPATCH(req({ store_name: 'X' }))
    expect(res.status).toBe(403)
  })

  it('PATCH /api/orders como customer -> 403 (A-02)', async () => {
    useClient({ profile: { store_id: 'store-A', role: 'customer' } })
    const res = await ordersPATCH(req({ id: '00000000-0000-0000-0000-000000000001', payment_status: 'paid' }))
    expect(res.status).toBe(403)
  })

  it('GET /api/settings como cashier -> 200 (gate deja pasar staff)', async () => {
    useClient({ profile: { store_id: 'store-A', role: 'cashier' } })
    const res = await settingsGET()
    expect(res.status).toBe(200)
  })
})

// ---------------------------------------------------------------------------
// A-07 / M-06 / M-07 — contrato de las rutas mutantes y lecturas sensibles:
// un `customer` (miembro del tenant) recibe 403 en todas ellas.
// ---------------------------------------------------------------------------
const UUID = '00000000-0000-0000-0000-000000000001'

const jsonReq = (body: unknown = {}, method = 'POST') =>
  new Request('http://localhost/api/x', {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

const formReq = (method = 'POST') =>
  new Request('http://localhost/api/x', { method, body: new FormData() })

const getReq = (path = '/api/x') => new Request(`http://localhost${path}`)

const routeParams = (id = UUID) => ({ params: Promise.resolve({ id }) })

type DeniedCase = { name: string; call: () => Promise<Response> }

const deniedForCustomer: DeniedCase[] = [
  { name: 'POST /api/products', call: () => productsPOST(jsonReq({ name: 'X', price: 10, stock: 1, category: 'c' })) },
  { name: 'PATCH /api/products/[id]', call: () => productPATCH(jsonReq({ price: 1 }, 'PATCH'), routeParams()) },
  { name: 'DELETE /api/products/[id]', call: () => productDELETE(getReq(), routeParams()) },
  { name: 'POST /api/terminals', call: () => terminalsPOST(jsonReq({ name: 'Caja 1', description: '' })) },
  { name: 'PATCH /api/terminals/[id]', call: () => terminalPATCH(jsonReq({ name: 'Caja' }, 'PATCH'), routeParams()) },
  { name: 'DELETE /api/terminals/[id]', call: () => terminalDELETE(getReq(), routeParams()) },
  { name: 'POST /api/admin/inventory/adjustments/[id]/approve', call: () => approvePOST(jsonReq({ items: [] }), routeParams()) },
  { name: 'POST /api/admin/inventory/adjustments/upload', call: () => invoiceUploadPOST(formReq()) },
  { name: 'POST /api/customers/verify', call: () => customerVerifyPOST(jsonReq({ userId: UUID })) },
  { name: 'POST /api/settings/init', call: () => settingsInitPOST() },
  { name: 'POST /api/settings/upload-logo', call: () => logoUploadPOST(formReq()) },
  { name: 'GET /api/staff', call: () => staffGET() },
  { name: 'GET /api/customers', call: () => customersGET(getReq('/api/customers?rut=12345678-9')) },
  { name: 'POST /api/customers', call: () => customersPOST(jsonReq({ rut: '12345678-9', name: 'Cliente X' })) },
  { name: 'DELETE /api/customers', call: () => customersDELETE(getReq(`/api/customers?id=${UUID}`)) },
  { name: 'GET /api/cash-sessions', call: () => cashSessionsGET(getReq()) },
  { name: 'POST /api/cash-sessions', call: () => cashSessionsPOST(jsonReq({ terminal_id: UUID, cashier_name: 'X', opening_amount: 0 })) },
  { name: 'GET /api/cash-movements', call: () => cashMovementsGET(getReq(`/api/cash-movements?session_id=${UUID}`)) },
  { name: 'GET /api/pos/draft', call: () => posDraftGET(getReq(`/api/pos/draft?sessionId=${UUID}`)) },
  { name: 'GET /api/admin/inventory/adjustments', call: () => adjustmentsGET() },
  { name: 'GET /api/admin/cash-sessions', call: () => adminSessionsGET() },
  { name: 'GET /api/admin/cash-sessions/[id]/sales', call: () => sessionSalesGET(getReq(), routeParams()) },
  { name: 'GET /api/branches', call: () => branchesGET() },
  { name: 'GET /api/categories', call: () => categoriesGET() },
  { name: 'PATCH /api/subscriptions', call: () => subscriptionsPATCH(jsonReq({ tier_id: 'pro' }, 'PATCH')) },
]

describe('handlers reales — customer recibe 403 en rutas de staff/gestión', () => {
  it.each(deniedForCustomer)('$name como customer -> 403', async ({ call }) => {
    useClient({ profile: { store_id: 'store-A', role: 'customer' } })
    const res = await call()
    if (res.status !== 403) {
      throw new Error(`esperaba 403, recibió ${res.status}: ${await res.text()}`)
    }
  })
})

describe('handlers reales — staff/gestión pasa el gate', () => {
  it('POST /api/products como manager -> 201', async () => {
    useClient({ profile: { store_id: 'store-A', role: 'manager' } })
    const res = await productsPOST(
      jsonReq({ name: 'Producto X', price: 1000, stock: 1, category: 'categoria' })
    )
    expect(res.status).toBe(201)
  })

  it('GET /api/terminals como cashier -> 200', async () => {
    useClient({ profile: { store_id: 'store-A', role: 'cashier' } })
    const res = await terminalsGET()
    expect(res.status).toBe(200)
  })

  it('PATCH /api/subscriptions como owner -> 403 por falta de pago (no por rol)', async () => {
    useClient({ profile: { store_id: 'store-A', role: 'owner' } })
    const res = await subscriptionsPATCH(jsonReq({ tier_id: 'pro' }, 'PATCH'))
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ error: expect.stringContaining('pago confirmado') })
  })
})
