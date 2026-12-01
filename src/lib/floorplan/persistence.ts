/**
 * Adapter real de persistencia del plano (`docs/operacion/futuro/floor-plan-2d-mvp-spec.md` §5).
 *
 * Corre en el navegador y habla **solo** con `/api/floor-plans`: nunca instancia
 * Supabase ni conoce `service_role`. Las cookies de sesión viajan solas
 * (`credentials: 'same-origin'`), así que la API opera con el usuario y la RLS aplica.
 *
 * Los errores se tipan para que el editor pueda distinguir 403 (permiso) de 409
 * (conflicto de versión) y ofrecer "Recargar plano" (§5.4).
 */
import type { Layout } from './types'

export interface PlanBranch {
  id: string
  name: string
}

export type PlanStatus = 'draft' | 'published'

/** Fila completa de `store_floor_plans` tal como la devuelve la API (snake_case). */
export interface FloorPlanRow {
  id: string
  store_id: string
  branch_id: string
  name: string
  layout: Layout
  status: PlanStatus
  version: number
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
  published_at: string | null
  published_by: string | null
}

export interface PlanSummary {
  id: string
  branchId: string
  name: string
  status: PlanStatus
  version: number
  updatedAt: string
  publishedAt: string | null
}

export interface PlanListResult {
  plans: PlanSummary[]
  /** `published` primero y, si no hay, el último draft (§5.1 + D-03). */
  preferredPlanId: string | null
}

export interface PlanRecord {
  id: string
  name: string
  branch: PlanBranch
  layout: Layout
  status: PlanStatus
  version: number
  updatedAt: string
  canEdit: boolean
}

export interface SavePlanResult {
  version: number
  updatedAt: string
  status: PlanStatus
}

export type PlanErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VERSION_CONFLICT'
  | 'DUPLICATE_NAME'
  | 'PAYLOAD_TOO_LARGE'
  | 'GEOMETRY_INVALID'
  | 'NETWORK'
  | 'UNKNOWN'

export interface PlanErrorDetail {
  fixture_id?: string
  path?: string
  code?: string
  message: string
}

export interface PlanPersistenceErrorOptions {
  status: number
  code: PlanErrorCode
  details?: PlanErrorDetail[]
  currentVersion?: number
}

export class PlanPersistenceError extends Error {
  readonly status: number
  readonly code: PlanErrorCode
  readonly details: PlanErrorDetail[]
  readonly currentVersion?: number

  constructor(message: string, options: PlanPersistenceErrorOptions) {
    super(message)
    this.name = 'PlanPersistenceError'
    this.status = options.status
    this.code = options.code
    this.details = options.details ?? []
    this.currentVersion = options.currentVersion
  }
}

export interface PlanPersistence {
  loadPlan: (planId: string) => Promise<PlanRecord>
  savePlan: (planId: string, layout: Layout, version: number) => Promise<SavePlanResult>
  /** `POST /api/floor-plans/[id]/publish` — draft → published (§5.1). */
  publishPlan: (planId: string, version: number) => Promise<SavePlanResult>
}

interface ApiErrorBody {
  error?: string
  code?: string
  details?: PlanErrorDetail[]
  current_version?: number
}

function errorCodeForStatus(status: number): PlanErrorCode {
  switch (status) {
    case 401:
      return 'UNAUTHORIZED'
    case 403:
      return 'FORBIDDEN'
    case 404:
      return 'NOT_FOUND'
    case 409:
      return 'VERSION_CONFLICT'
    case 413:
      return 'PAYLOAD_TOO_LARGE'
    case 422:
      return 'GEOMETRY_INVALID'
    default:
      return 'UNKNOWN'
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, {
      ...init,
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', ...init?.headers },
    })
  } catch {
    throw new PlanPersistenceError('No se pudo conectar con el servidor', {
      status: 0,
      code: 'NETWORK',
    })
  }

  const body = (await response.json().catch(() => null)) as ApiErrorBody | null

  if (!response.ok) {
    throw new PlanPersistenceError(body?.error ?? `Error ${response.status}`, {
      status: response.status,
      code: (body?.code as PlanErrorCode | undefined) ?? errorCodeForStatus(response.status),
      details: body?.details,
      currentVersion: body?.current_version,
    })
  }

  return body as T
}

function toPlanRecord(payload: { plan: FloorPlanRow; branch: PlanBranch; can_edit: boolean }): PlanRecord {
  return {
    id: payload.plan.id,
    name: payload.plan.name,
    branch: payload.branch,
    layout: payload.plan.layout,
    status: payload.plan.status,
    version: payload.plan.version,
    updatedAt: payload.plan.updated_at,
    canEdit: payload.can_edit,
  }
}

/** `GET /api/floor-plans/[id]` — carga el plano al montar el editor. */
export const floorPlansPersistence: PlanPersistence = {
  async loadPlan(planId) {
    const payload = await requestJson<{ plan: FloorPlanRow; branch: PlanBranch; can_edit: boolean }>(
      `/api/floor-plans/${encodeURIComponent(planId)}`,
    )
    return toPlanRecord(payload)
  },

  async savePlan(planId, layout, version) {
    const payload = await requestJson<{ plan: FloorPlanRow }>(
      `/api/floor-plans/${encodeURIComponent(planId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ layout, expected_version: version }),
      },
    )
    return {
      version: payload.plan.version,
      updatedAt: payload.plan.updated_at,
      status: payload.plan.status,
    }
  },

  async publishPlan(planId, version) {
    const payload = await requestJson<{ plan: FloorPlanRow }>(
      `/api/floor-plans/${encodeURIComponent(planId)}/publish`,
      {
        method: 'POST',
        body: JSON.stringify({ expected_version: version }),
      },
    )
    return {
      version: payload.plan.version,
      updatedAt: payload.plan.updated_at,
      status: payload.plan.status,
    }
  },
}

/** `GET /api/floor-plans?branch_id=` — lista de la sucursal, publicados primero. */
export async function listBranchPlans(branchId: string): Promise<PlanListResult> {
  const payload = await requestJson<{
    plans: Array<{
      id: string
      branch_id: string
      name: string
      status: PlanStatus
      version: number
      updated_at: string
      published_at: string | null
    }>
    preferred_plan_id: string | null
  }>(`/api/floor-plans?branch_id=${encodeURIComponent(branchId)}`)

  return {
    plans: payload.plans.map((plan) => ({
      id: plan.id,
      branchId: plan.branch_id,
      name: plan.name,
      status: plan.status,
      version: plan.version,
      updatedAt: plan.updated_at,
      publishedAt: plan.published_at,
    })),
    preferredPlanId: payload.preferred_plan_id ?? null,
  }
}

/** `POST /api/floor-plans` — crea el plano de una sucursal y lo abre en el editor. */
export async function createFloorPlan(input: { branchId: string; name?: string }): Promise<PlanRecord> {
  const payload = await requestJson<{ plan: FloorPlanRow; branch: PlanBranch; can_edit: boolean }>(
    '/api/floor-plans',
    {
      method: 'POST',
      body: JSON.stringify({ branch_id: input.branchId, name: input.name }),
    },
  )
  return toPlanRecord({ ...payload, can_edit: payload.can_edit ?? true })
}
