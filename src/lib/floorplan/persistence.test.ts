/**
 * Tests del adapter de persistencia: publicar habla con
 * `POST /api/floor-plans/[id]/publish` y traduce 403/409/422 al mismo
 * `PlanPersistenceError` que usa el guardado (§5.4).
 */
import { floorPlansPersistence, PlanPersistenceError } from './persistence'

const fetchMock = jest.fn()
const originalFetch = global.fetch
const FIXTURE_ID = '6f1c2a9e-3b7d-4c5a-9e21-8d4f0b6a1c33'

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response
}

const publishedRow = {
  id: '55555555-5555-4555-8555-555555555555',
  store_id: '11111111-1111-4111-8111-111111111111',
  branch_id: '33333333-3333-4333-8333-333333333333',
  name: 'Plano principal',
  layout: { version: 1, room: { ancho_cm: 1200, alto_cm: 800 }, fixtures: [] },
  status: 'published',
  version: 3,
  created_by: null,
  updated_by: null,
  created_at: '2026-12-01T22:00:00.000Z',
  updated_at: '2026-12-01T22:05:00.000Z',
  published_at: '2026-12-01T22:05:00.000Z',
  published_by: null,
}

async function captureError(promise: Promise<unknown>): Promise<PlanPersistenceError> {
  const reason = await promise.then(
    () => {
      throw new Error('La promesa debía rechazar y resolvió')
    },
    (error: unknown) => error,
  )
  expect(reason).toBeInstanceOf(PlanPersistenceError)
  return reason as PlanPersistenceError
}

beforeEach(() => {
  fetchMock.mockReset()
  global.fetch = fetchMock as unknown as typeof fetch
})

afterAll(() => {
  if (originalFetch) {
    global.fetch = originalFetch
  } else {
    delete (global as { fetch?: typeof fetch }).fetch
  }
})

describe('publishPlan', () => {
  it('hace POST al endpoint de publicar con expected_version y devuelve el plan publicado', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { plan: publishedRow }))

    const result = await floorPlansPersistence.publishPlan(publishedRow.id, 3)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/floor-plans/${publishedRow.id}/publish`,
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        body: JSON.stringify({ expected_version: 3 }),
      }),
    )
    expect(result).toEqual({
      version: 3,
      updatedAt: '2026-12-01T22:05:00.000Z',
      status: 'published',
    })
  })

  it('mapea el 409 a VERSION_CONFLICT con la versión vigente', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(409, {
        error: 'Otra sesión guardó cambios en este plano. Recárgalo para continuar.',
        code: 'VERSION_CONFLICT',
        current_version: 9,
      }),
    )

    const error = await captureError(floorPlansPersistence.publishPlan(publishedRow.id, 3))

    expect(error.status).toBe(409)
    expect(error.code).toBe('VERSION_CONFLICT')
    expect(error.currentVersion).toBe(9)
  })

  it('mapea el 403 a FORBIDDEN conservando el mensaje de la API', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(403, { error: 'No tienes permiso para publicar este plano', code: 'FORBIDDEN' }),
    )

    const error = await captureError(floorPlansPersistence.publishPlan(publishedRow.id, 3))

    expect(error.status).toBe(403)
    expect(error.code).toBe('FORBIDDEN')
    expect(error.message).toBe('No tienes permiso para publicar este plano')
  })

  it('mapea el 422 a GEOMETRY_INVALID y conserva los solapes', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(422, {
        error: 'No se puede publicar un plano con solapes',
        code: 'GEOMETRY_INVALID',
        details: [
          {
            fixture_id: FIXTURE_ID,
            code: 'COLLISION',
            message: 'La góndola G-01 se solapa con el refrigerador R-01',
          },
        ],
      }),
    )

    const error = await captureError(floorPlansPersistence.publishPlan(publishedRow.id, 3))

    expect(error.status).toBe(422)
    expect(error.code).toBe('GEOMETRY_INVALID')
    expect(error.details).toEqual([
      {
        fixture_id: FIXTURE_ID,
        code: 'COLLISION',
        message: 'La góndola G-01 se solapa con el refrigerador R-01',
      },
    ])
  })

  it('traduce una caída de red a NETWORK', async () => {
    fetchMock.mockRejectedValue(new TypeError('failed to fetch'))

    const error = await captureError(floorPlansPersistence.publishPlan(publishedRow.id, 3))

    expect(error.status).toBe(0)
    expect(error.code).toBe('NETWORK')
  })
})
