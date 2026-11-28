import { createAdminClient, createClient } from '@/lib/supabase'
import { revalidatePath } from 'next/cache'
import { verifyDeveloperRole } from '../_shared'
import { recordAdminExpenseAction } from '../financial'
import { createStoreAction } from '../stores'

jest.mock('@/lib/supabase', () => ({ createClient: jest.fn(), createAdminClient: jest.fn() }))
jest.mock('../_shared', () => ({ verifyDeveloperRole: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))

type AuthClient = Awaited<ReturnType<typeof createClient>>
type AdminClient = ReturnType<typeof createAdminClient>

const createClientMock = jest.mocked(createClient)
const createAdminClientMock = jest.mocked(createAdminClient)
const verifyDeveloperRoleMock = jest.mocked(verifyDeveloperRole)
const revalidatePathMock = jest.mocked(revalidatePath)

const STORE_ID = 'store-1'
const DESCRIPCION = 'Infraestructura'

/**
 * Doble mínimo de supabase-js para `recordAdminExpenseAction`: sólo
 * `from('admin_finances').insert(...)`. `insert` se deja como mock para probar
 * que una entrada inválida no llega a la DB.
 */
function makeFinanceDouble() {
  const insert = jest.fn(async () => ({ error: null }))
  const from = jest.fn(() => ({ insert }))
  return { from, insert }
}

/**
 * Doble de supabase-js para `createStoreAction`: cubre auth, merchant, alta de
 * tienda, perfiles y el ingreso en `admin_finances`.
 */
function makeStoreDouble() {
  const financeInsert = jest.fn(async () => ({ error: null }))
  const storeInsert = jest.fn(() => ({
    select: jest.fn(() => ({
      single: jest.fn(async () => ({ data: { id: STORE_ID }, error: null }))
    }))
  }))
  const profilesUpdate = jest.fn(() => ({
    eq: jest.fn(async () => ({ error: null })),
    in: jest.fn(async () => ({ error: null }))
  }))
  const profilesSelect = jest.fn(() => ({
    eq: jest.fn(() => ({
      single: jest.fn(async () => ({ data: null, error: null }))
    }))
  }))
  const merchantsSelect = jest.fn(() => ({
    eq: jest.fn(() => ({
      single: jest.fn(async () => ({ data: { id: 'merchant-1' }, error: null }))
    }))
  }))
  const from = jest.fn((table: string) => {
    switch (table) {
      case 'merchants':
        return { select: merchantsSelect }
      case 'stores':
        return { insert: storeInsert }
      case 'profiles':
        return { update: profilesUpdate, select: profilesSelect }
      case 'admin_finances':
        return { insert: financeInsert }
      default:
        throw new Error(`Tabla inesperada en el mock: ${table}`)
    }
  })
  const auth = {
    getUser: jest.fn(async () => ({ data: { user: { id: 'user-1' } }, error: null }))
  }
  return { from, auth, financeInsert, storeInsert }
}

const TIENDA = {
  name: 'Tienda Prueba',
  slug: 'tienda-prueba',
  tier: 'austral',
  owner_email: 'dueno@example.test',
  contact_phone: '+56 9 1111 1111',
  address: 'Av. Siempre Viva 742',
  city: 'Santiago',
  payment_months: 3
}

beforeEach(() => {
  jest.clearAllMocks()
  verifyDeveloperRoleMock.mockResolvedValue(undefined)
})

describe('recordAdminExpenseAction: contrato CLP de admin_finances.amount', () => {
  let finance: ReturnType<typeof makeFinanceDouble>

  beforeEach(() => {
    finance = makeFinanceDouble()
    createClientMock.mockResolvedValue({} as unknown as AuthClient)
    createAdminClientMock.mockReturnValue(finance as unknown as AdminClient)
  })

  it.each<[string, number, string]>([
    ['centavos', 1000.5, 'El monto debe ser un entero en pesos (sin centavos)'],
    ['negativo', -1, 'El monto no puede ser negativo'],
    ['cero', 0, 'El monto debe ser mayor que cero'],
    // zod v4 `.int()` exige entero seguro: 1e30 se rechaza por el entero (no
    // llega al `.max()`), que es igual de inválido para el contrato CLP.
    ['1e30 (fuera del rango seguro)', 1e30, 'El monto debe ser un entero en pesos (sin centavos)'],
    ['sobre el tope', 10_000_000_000, 'El monto no puede superar 9999999999']
  ])('rechaza un monto con %s sin tocar la DB', async (_caso, amount, error) => {
    const result = await recordAdminExpenseAction({ amount, description: DESCRIPCION })

    expect(result).toEqual({ success: false, error })
    expect(finance.from).not.toHaveBeenCalled()
    expect(finance.insert).not.toHaveBeenCalled()
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('no inserta si el rol no es developer (auth antes del body)', async () => {
    verifyDeveloperRoleMock.mockRejectedValue(new Error('No autorizado. Se requiere rol developer.'))

    const result = await recordAdminExpenseAction({ amount: 1000, description: DESCRIPCION })

    expect(result).toEqual({ success: false, error: 'No autorizado. Se requiere rol developer.' })
    expect(finance.insert).not.toHaveBeenCalled()
  })

  it('rechaza NaN sin tocar la DB', async () => {
    const result = await recordAdminExpenseAction({ amount: Number.NaN, description: DESCRIPCION })

    expect(result).toEqual({ success: false, error: expect.any(String) })
    expect(finance.from).not.toHaveBeenCalled()
    expect(finance.insert).not.toHaveBeenCalled()
  })

  it('rechaza una descripción vacía sin tocar la DB', async () => {
    const result = await recordAdminExpenseAction({ amount: 1000, description: '   ' })

    expect(result).toEqual({ success: false, error: 'La descripción es obligatoria' })
    expect(finance.insert).not.toHaveBeenCalled()
  })

  it('rechaza una descripción de más de 500 caracteres sin tocar la DB', async () => {
    const result = await recordAdminExpenseAction({ amount: 1000, description: 'x'.repeat(501) })

    expect(result).toEqual({ success: false, error: 'La descripción no puede superar 500 caracteres' })
    expect(finance.insert).not.toHaveBeenCalled()
  })

  it('inserta un gasto CLP entero y positivo (camino feliz intacto)', async () => {
    const result = await recordAdminExpenseAction({ amount: 1000, description: '  Vercel Pro  ' })

    expect(result).toEqual({ success: true })
    expect(finance.from).toHaveBeenCalledWith('admin_finances')
    expect(finance.insert).toHaveBeenCalledTimes(1)
    expect(finance.insert).toHaveBeenCalledWith({
      amount: 1000,
      type: 'expense',
      description: 'Vercel Pro'
    })
    expect(revalidatePathMock).toHaveBeenCalledWith('/developer')
  })

  // `admin_finances.amount` es `numeric`: el techo de int4 no aplica y el tope
  // del contrato es el de `MontoType` (9.999.999.999).
  it.each([2_147_483_648, 9_999_999_999])('acepta el borde %i', async (amount) => {
    const result = await recordAdminExpenseAction({ amount, description: DESCRIPCION })

    expect(result).toEqual({ success: true })
    expect(finance.insert).toHaveBeenCalledWith(expect.objectContaining({ amount }))
  })
})

describe('createStoreAction: el ingreso inicial también cumple el contrato CLP', () => {
  let store: ReturnType<typeof makeStoreDouble>

  beforeEach(() => {
    store = makeStoreDouble()
    createClientMock.mockResolvedValue(store as unknown as AuthClient)
    createAdminClientMock.mockReturnValue(store as unknown as AdminClient)
  })

  it('no crea la tienda cuando el monto calculado supera el tope', async () => {
    // 2,5 UF * 38.000 * 1,19 = 113.050; * 88.500 = 10.004.925.000 > 9.999.999.999
    const result = await createStoreAction({ ...TIENDA, tier: 'patagonia', payment_months: 88_500 })

    expect(result).toEqual({ success: false, error: 'El monto no puede superar 9999999999' })
    expect(store.from).not.toHaveBeenCalled()
    expect(store.storeInsert).not.toHaveBeenCalled()
    expect(store.financeInsert).not.toHaveBeenCalled()
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('no crea la tienda cuando el monto calculado tiene centavos', async () => {
    // 113.050 * 1,25 = 141.312,5
    const result = await createStoreAction({ ...TIENDA, tier: 'patagonia', payment_months: 1.25 })

    expect(result).toEqual({ success: false, error: 'El monto debe ser un entero en pesos (sin centavos)' })
    expect(store.from).not.toHaveBeenCalled()
    expect(store.financeInsert).not.toHaveBeenCalled()
  })

  it('no crea la tienda cuando payment_months es negativo', async () => {
    const result = await createStoreAction({ ...TIENDA, payment_months: -1 })

    expect(result).toEqual({ success: false, error: 'El monto no puede ser negativo' })
    expect(store.from).not.toHaveBeenCalled()
    expect(store.financeInsert).not.toHaveBeenCalled()
  })

  it('registra el ingreso cuando el monto calculado es CLP entero', async () => {
    const result = await createStoreAction({ ...TIENDA, payment_months: 3 })

    expect(result).toMatchObject({ success: true })
    expect(store.storeInsert).toHaveBeenCalledTimes(1)
    expect(store.financeInsert).toHaveBeenCalledTimes(1)
    expect(store.financeInsert).toHaveBeenCalledWith({
      store_id: STORE_ID,
      amount: 135_660,
      type: 'income',
      description: 'Pago inicial 3 meses - Plan Austral (1 UF + IVA)'
    })
    expect(revalidatePathMock).toHaveBeenCalledWith('/developer')
  })

  it('mantiene el guard amount > 0: un tier sin precio no registra ingreso', async () => {
    const result = await createStoreAction({ ...TIENDA, tier: 'inexistente', payment_months: 3 })

    expect(result).toMatchObject({ success: true })
    expect(store.storeInsert).toHaveBeenCalledTimes(1)
    expect(store.financeInsert).not.toHaveBeenCalled()
  })
})
