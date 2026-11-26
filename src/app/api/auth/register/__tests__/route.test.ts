/**
 * A-06 — el registro público NO puede borrar perfiles ajenos ni transferir
 * puntos usando solo el RUT. Este test ejecuta el handler real con la frontera
 * de Supabase mockeada y verifica explícitamente que no hay `delete` de
 * `profiles` y que `loyalty_points` arranca en 0.
 *
 * @jest-environment node
 */
import { POST } from '../route'
import { createClient, createAdminClient } from '@/lib/supabase'

jest.mock('@/lib/supabase', () => ({ createClient: jest.fn(), createAdminClient: jest.fn() }))

const STORE_ID = 'c828f16e-4572-4700-97e6-66b6180d6a9d'
const USER_ID = 'aaaaaaaa-1111-2222-3333-444444444444'
const EMAIL = 'intruso-probe@example.org'

const profileUpsert = jest.fn()
const profileDelete = jest.fn()
const userStoresUpsert = jest.fn()
const signUp = jest.fn()
const rpcMaybeSingle = jest.fn()

function wireMocks() {
  profileUpsert.mockReturnValue({
    select: () => ({
      single: async () => ({
        data: {
          id: USER_ID,
          email: EMAIL,
          first_name: 'Intruso',
          last_name: 'Probe',
          phone: null,
          rut: '123456789',
          role: 'customer',
          loyalty_points: 0,
          is_full_account: true,
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
        },
        error: null,
      }),
    }),
  })
  profileDelete.mockResolvedValue({ error: null })
  userStoresUpsert.mockResolvedValue({ error: null })
  signUp.mockResolvedValue({ data: { user: { id: USER_ID, email: EMAIL } }, error: null })
  rpcMaybeSingle.mockResolvedValue({ data: { id: STORE_ID }, error: null })

  const supabase = {
    auth: { signUp },
    rpc: jest.fn(() => ({ maybeSingle: rpcMaybeSingle })),
    from: jest.fn((table: string) => {
      if (table === 'user_stores') return { upsert: userStoresUpsert }
      return {}
    }),
  }
  const admin = {
    from: jest.fn(() => ({
      upsert: profileUpsert,
      delete: profileDelete,
    })),
  }
  jest.mocked(createClient).mockResolvedValue(supabase as never)
  jest.mocked(createAdminClient).mockReturnValue(admin as never)
  return { supabase, admin }
}

function registerRequest() {
  return new Request('http://localhost/api/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json', host: 'master.localhost:3000' },
    body: JSON.stringify({
      email: EMAIL,
      password: 'QaRegistro-123456!',
      rut: '12.345.678-9',
      firstName: 'Intruso',
      lastName: 'Probe',
      acceptMarketing: false,
    }),
  })
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('POST /api/auth/register — A-06', () => {
  it('no borra el perfil de otro auth.uid con el mismo RUT', async () => {
    wireMocks()
    const res = await POST(registerRequest())

    expect(res.status).toBe(200)
    expect(profileDelete).not.toHaveBeenCalled()
  })

  it('crea el perfil con loyalty_points = 0 (no transfiere puntos ajenos)', async () => {
    wireMocks()
    const res = await POST(registerRequest())
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.user.loyaltyPoints).toBe(0)
    expect(profileUpsert).toHaveBeenCalledTimes(1)
    expect(profileUpsert.mock.calls[0][0]).toMatchObject({
      id: USER_ID,
      store_id: STORE_ID,
      role: 'customer',
      loyalty_points: 0,
    })
  })

  it('devuelve un error genérico (sin mensaje de GoTrue) si signUp falla', async () => {
    wireMocks()
    signUp.mockResolvedValueOnce({ data: { user: null }, error: { message: 'User already registered: secret@example.org' } })
    const res = await POST(registerRequest())
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body.error).toBe('No se pudo completar el registro')
    expect(JSON.stringify(body)).not.toContain('secret@example.org')
    expect(profileUpsert).not.toHaveBeenCalled()
  })
})
