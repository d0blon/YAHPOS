/**
 * Contrato de `POST /api/sii/sync` ante payloads DTE no emitibles.
 *
 * El cliente de la cola offline (`OfflineSyncManager.tsx:112-132`) solo descarta
 * el ítem con 422/409 y con cualquier otro status hace `updateAttempts`. Si un
 * ítem con un payload viejo (`{items, totals, type, folio}`, sin `Encabezado`)
 * recibe 400, queda muerto en la cola para siempre. Este test fija ese contrato:
 *
 *   200  el DTE se emitió.
 *   400  el ítem está mal formado (sobre inválido) o el rol no opera el SII.
 *   403  el ítem es de otra tienda / el rol no tiene permiso.
 *   409  la venta es voucher.
 *   422  el payload no es emitible: el cliente lo descarta sin gastar folio.
 *   500  infraestructura (CAF, certificado, base): se reintenta, no se descarta.
 *
 * @jest-environment node
 */
import { POST } from '../route'
import { withAuth } from '@/lib/api-utils'
import { SiiEngine } from '@/lib/sii/engine'
import { payloadDesdeVentaPos } from '@/lib/sii/payload-pos'
import type { DtePayload } from '@/lib/sii/types'

jest.mock('@/lib/api-utils', () => {
  const actual = jest.requireActual('@/lib/api-utils')
  return { ...actual, withAuth: jest.fn() }
})

jest.mock('@/lib/sii/engine', () => ({ SiiEngine: jest.fn() }))

const STORE_ID = '11111111-1111-4111-8111-111111111111'

type QueryBuilder = {
  select: jest.Mock
  eq: jest.Mock
  contains: jest.Mock
  update: jest.Mock
  maybeSingle: jest.Mock
  then: (
    resolve: (value: unknown) => unknown,
    reject?: (reason: unknown) => unknown,
  ) => Promise<unknown>
}

function query(singleResult: unknown): QueryBuilder {
  const builder = {} as QueryBuilder
  builder.select = jest.fn(() => builder)
  builder.eq = jest.fn(() => builder)
  builder.contains = jest.fn(() => builder)
  builder.update = jest.fn(() => builder)
  builder.maybeSingle = jest.fn(() => Promise.resolve(singleResult))
  // `update(...).eq(...).eq(...)` se espera sin `.select()`: el builder es thenable.
  builder.then = (resolve, reject) => Promise.resolve({ error: null }).then(resolve, reject)
  return builder
}

const engine = {
  initForStore: jest.fn(),
  emitirDocumento: jest.fn(),
}

function setup(role = 'cashier') {
  // Ninguna orden previa (no es voucher) y ningún documento ya emitido.
  const orders = query({ data: null, error: null })
  const documentos = query({ data: null, error: null })
  const supabase = {
    from: jest.fn((table: string) => (table === 'orders' ? orders : documentos)),
  }

  jest.mocked(withAuth).mockResolvedValue({
    user: { id: 'user-1' },
    profile: { id: 'user-1', role, store_id: STORE_ID },
    storeId: STORE_ID,
    role,
    supabase,
  } as unknown as Awaited<ReturnType<typeof withAuth>>)

  return { orders, documentos }
}

function makeRequest(body: unknown): Request {
  return new Request('http://localhost/api/sii/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** Payload real del POS: lo que `payloadDesdeVentaPos()` encola en producción. */
function payloadValido(): DtePayload {
  return payloadDesdeVentaPos({
    tipo: 39,
    fecha: '2026-11-28',
    folio: 1001,
    items: [{ nombre: 'Pan amasado', cantidad: 2, precioBruto: 1500 }],
    totalBruto: 3000,
  })
}

/** Ítem tal como quedó en la cola antes de `payloadDesdeVentaPos`. */
function itemFormatoViejo() {
  return {
    id: 'offline-viejo-1',
    storeId: STORE_ID,
    payload: {
      items: [{ name: 'Pan amasado', price: 1500, quantity: 2 }],
      totals: { total: 3000 },
      type: 39,
      folio: 1001,
    },
  }
}

beforeEach(() => {
  jest.clearAllMocks()
  ;(SiiEngine as unknown as jest.Mock).mockImplementation(() => engine)
  engine.initForStore.mockResolvedValue(undefined)
  engine.emitirDocumento.mockResolvedValue({ success: true, folio: 1001, documentId: 'doc-1' })
})

describe('POST /api/sii/sync — payloads no emitibles', () => {
  it('descarta con 422 el ítem viejo de la cola (sin Encabezado) y no llega al motor', async () => {
    setup()

    const res = await POST(makeRequest(itemFormatoViejo()))
    const body = await res.json()

    expect(res.status).toBe(422)
    expect(body.code).toBe('DTE_NO_EMITIBLE')
    expect(body.error).toContain('no emitible')
    expect(body.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'Encabezado' })]),
    )
    // Sin motor no se reserva folio: un ítem inservible no puede costar un CAF.
    expect(SiiEngine).not.toHaveBeenCalled()
    expect(engine.emitirDocumento).not.toHaveBeenCalled()
  })

  it('descarta con 422 un Detalle que no cuadra con QtyItem × PrcItem', async () => {
    setup()
    const payload = payloadValido()
    payload.Detalles[0].MontoItem = 1000 // 2 × 1500 = 3000

    const res = await POST(makeRequest({ id: 'offline-2', storeId: STORE_ID, payload }))
    const body = await res.json()

    expect(res.status).toBe(422)
    expect(body.code).toBe('DTE_NO_EMITIBLE')
    expect(body.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'Detalles.0.MontoItem' })]),
    )
    expect(engine.emitirDocumento).not.toHaveBeenCalled()
  })

  it('mantiene 400 cuando lo que está mal formado es el sobre (no el DTE)', async () => {
    setup()

    const res = await POST(makeRequest({ payload: payloadValido() })) // falta id/storeId
    const body = await res.json()

    expect(res.status).toBe(400)
    expect(body.error).toBe('Datos inválidos')
    expect(engine.emitirDocumento).not.toHaveBeenCalled()
  })
})

describe('POST /api/sii/sync — camino emitible', () => {
  it('emite el payload de payloadDesdeVentaPos y responde 200', async () => {
    const { orders } = setup()
    const payload = payloadValido()

    const res = await POST(makeRequest({ id: 'offline-3', storeId: STORE_ID, payload }))
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body).toEqual({ success: true, folio: 1001, documentId: 'doc-1' })
    expect(engine.emitirDocumento).toHaveBeenCalledTimes(1)

    const [enviado, storeId, metadata] = engine.emitirDocumento.mock.calls[0]
    expect(storeId).toBe(STORE_ID)
    expect(metadata).toEqual({ offline_id: 'offline-3' })
    expect(enviado.Encabezado.TipoDTE).toBe(39)
    expect(enviado.Encabezado.Folio).toBe(1001)
    expect(enviado.Detalles).toHaveLength(1)
    // La orden queda enlazada al documento emitido.
    expect(orders.update).toHaveBeenCalledWith(
      expect.objectContaining({ sii_document_id: 'doc-1', sii_status: 'firmado', folio: 1001 }),
    )
  })

  it('completa folio y fecha cuando el payload llega sin ellos', async () => {
    setup()
    const payload = payloadValido()
    delete (payload.Encabezado as Partial<DtePayload['Encabezado']>).Folio
    delete (payload.Encabezado as Partial<DtePayload['Encabezado']>).FchEmis

    const res = await POST(makeRequest({ id: 'offline-4', storeId: STORE_ID, payload }))

    expect(res.status).toBe(200)
    const [enviado] = engine.emitirDocumento.mock.calls[0]
    expect(enviado.Encabezado.Folio).toBe(0) // el motor pide el siguiente folio del CAF
    expect(enviado.Encabezado.FchEmis).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('POST /api/sii/sync — fallos del motor', () => {
  it('mapea a 422 el fallo que depende solo del payload (TipoDTE sin plantilla)', async () => {
    setup()
    const payload = payloadValido()
    payload.Encabezado.TipoDTE = 52
    engine.emitirDocumento.mockResolvedValue({
      success: false,
      error: 'Tipo de DTE 52 no soportado por plantillas.',
    })

    const res = await POST(makeRequest({ id: 'offline-5', storeId: STORE_ID, payload }))
    const body = await res.json()

    expect(res.status).toBe(422)
    expect(body.code).toBe('DTE_NO_EMITIBLE')
  })

  it('deja en 500 el fallo de infraestructura para no perder la venta', async () => {
    setup()
    engine.emitirDocumento.mockResolvedValue({
      success: false,
      error: 'Folio 1001 fuera de rango o CAF no encontrado.',
    })

    const res = await POST(makeRequest({ id: 'offline-6', storeId: STORE_ID, payload: payloadValido() }))

    expect(res.status).toBe(500)
    expect(res.status).not.toBe(422)
  })
})

describe('POST /api/sii/sync — autorización', () => {
  it('un rol sin permiso SII no puede emitir (403) y el payload ni se valida', async () => {
    setup('customer')

    const res = await POST(makeRequest(itemFormatoViejo()))

    expect(res.status).toBe(403)
    expect(SiiEngine).not.toHaveBeenCalled()
  })

  it('un ítem de otra tienda responde 403 sin devolver detalles de validación', async () => {
    setup()
    const otraTienda = '22222222-2222-4222-8222-222222222222'

    const res = await POST(
      makeRequest({ id: 'offline-7', storeId: otraTienda, payload: payloadValido() }),
    )

    expect(res.status).toBe(403)
    expect(engine.emitirDocumento).not.toHaveBeenCalled()
  })
})
