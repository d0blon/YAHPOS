'use client'

/**
 * Lista y creación de planos por sucursal (`/admin/planos`, §6.2).
 *
 * La tienda sale de la sesión (RLS); acá solo se elige la sucursal. Toda lectura y
 * escritura pasa por `/api/floor-plans` con la cookie del usuario: no hay Supabase
 * directo en el navegador ni service role.
 */
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { Loader2, Map, Plus, RefreshCw, TriangleAlert } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  createFloorPlan,
  listBranchPlans,
  PlanPersistenceError,
  type PlanListResult,
} from '@/lib/floorplan/persistence'
import { cn } from '@/lib/utils'

interface Branch {
  id: string
  name: string
}

function describeError(error: unknown): string {
  if (error instanceof PlanPersistenceError) {
    if (error.code === 'FORBIDDEN' || error.code === 'UNAUTHORIZED') {
      return 'No tienes permiso para gestionar los planos de esta tienda.'
    }
    return error.message
  }
  return 'No se pudo completar la operación. Revisa la conexión e intenta de nuevo.'
}

function formatUpdatedAt(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })
}

export default function FloorPlansPage() {
  const router = useRouter()
  const [branches, setBranches] = useState<Branch[]>([])
  const [branchId, setBranchId] = useState('')
  const [list, setList] = useState<PlanListResult | null>(null)
  const [loadingBranches, setLoadingBranches] = useState(true)
  const [loadingPlans, setLoadingPlans] = useState(true)
  const [reloadToken, setReloadToken] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('Plano principal')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  // Sucursales de la tienda (mismo endpoint que usa el resto del admin).
  useEffect(() => {
    let cancelled = false

    fetch('/api/branches', { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(
            response.status === 403
              ? 'No tienes permiso para ver las sucursales de esta tienda.'
              : 'No se pudieron cargar las sucursales.',
          )
        }
        return (await response.json()) as Branch[]
      })
      .then((rows) => {
        if (cancelled) return
        setBranches(rows)
        setLoadingBranches(false)
        setBranchId((current) => current || rows[0]?.id || '')
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        setLoadingBranches(false)
        setLoadingPlans(false)
        setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las sucursales.')
      })

    return () => {
      cancelled = true
    }
  }, [])

  // Planos de la sucursal elegida; `published` primero (lo ordena la API).
  useEffect(() => {
    if (!branchId) return
    let cancelled = false

    listBranchPlans(branchId)
      .then((result) => {
        if (cancelled) return
        setList(result)
        setError(null)
        setLoadingPlans(false)
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        setList(null)
        setError(describeError(reason))
        setLoadingPlans(false)
      })

    return () => {
      cancelled = true
    }
  }, [branchId, reloadToken])

  const handleBranchChange = (nextBranchId: string) => {
    setBranchId(nextBranchId)
    setList(null)
    setError(null)
    setLoadingPlans(true)
  }

  const handleRetry = useCallback(() => {
    setError(null)
    setLoadingPlans(true)
    setReloadToken((token) => token + 1)
  }, [])

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!branchId || creating) return
    setCreating(true)
    setCreateError(null)
    try {
      const plan = await createFloorPlan({ branchId, name: name.trim() || undefined })
      router.push(`/admin/planos/${plan.id}`)
    } catch (reason) {
      setCreateError(describeError(reason))
      setCreating(false)
    }
  }

  const plans = list?.plans ?? []
  const preferredPlanId = list?.preferredPlanId ?? null
  const branchName = branches.find((branch) => branch.id === branchId)?.name ?? ''

  return (
    <div className="animate-fade-in mx-auto w-full max-w-6xl space-y-6 px-4 py-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-white">Planos de sala</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Dibuja el layout de cada sucursal en centímetros y publícalo para el equipo.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="floorplan-branch">
            Sucursal
          </label>
          <select
            id="floorplan-branch"
            value={branchId}
            onChange={(event) => handleBranchChange(event.target.value)}
            disabled={loadingBranches || branches.length === 0}
            className="h-9 rounded-md border border-white/15 bg-white/5 px-3 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-brand-accent disabled:opacity-50"
          >
            {branches.length === 0 && <option value="">{loadingBranches ? 'Cargando…' : 'Sin sucursales'}</option>}
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id} className="bg-zinc-900">
                {branch.name}
              </option>
            ))}
          </select>
          <Button
            variant="glass"
            size="icon-sm"
            onClick={handleRetry}
            aria-label="Recargar planos"
            disabled={!branchId || loadingPlans}
          >
            <RefreshCw className={cn(loadingPlans && 'animate-spin')} />
          </Button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/30 bg-red-950/20 px-4 py-3 text-sm text-red-200"
        >
          <span className="inline-flex items-center gap-2">
            <TriangleAlert className="size-4" />
            {error}
          </span>
          <Button variant="glass" size="sm" onClick={handleRetry}>
            Reintentar
          </Button>
        </div>
      )}

      {loadingBranches || loadingPlans ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/30 py-16 text-sm text-zinc-400">
          <Loader2 className="size-4 animate-spin text-brand-accent" />
          Cargando planos…
        </div>
      ) : branches.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-black/30 px-6 py-12 text-center">
          <Map className="mx-auto size-8 text-zinc-500" />
          <p className="mt-3 text-sm font-medium text-white">Todavía no hay sucursales</p>
          <p className="mt-1 text-xs text-zinc-400">Crea una sucursal para poder dibujar su plano de sala.</p>
          <Button asChild variant="glass" size="sm" className="mt-4">
            <Link href="/admin/sucursales">Ir a sucursales</Link>
          </Button>
        </div>
      ) : !error && plans.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 bg-black/20 px-6 py-12 text-center">
          <Map className="mx-auto size-8 text-zinc-500" />
          <p className="mt-3 text-sm font-medium text-white">Sin planos en {branchName || 'esta sucursal'}</p>
          <p className="mt-1 text-xs text-zinc-400">Crea el primer plano y ábrelo en el editor.</p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((plan) => (
            <li key={plan.id}>
              <Link
                href={`/admin/planos/${plan.id}`}
                className={cn(
                  'group flex h-full flex-col gap-2 rounded-xl border border-white/10 bg-black/30 p-4 transition-colors',
                  'hover:border-brand-accent/50 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent',
                  plan.id === preferredPlanId && 'border-brand-accent/40',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <h2 className="min-w-0 truncate text-sm font-semibold text-white">{plan.name}</h2>
                  <Badge variant={plan.status === 'published' ? 'success' : 'warning'} className="shrink-0">
                    {plan.status === 'published' ? 'Publicado' : 'Borrador'}
                  </Badge>
                </div>
                <p className="text-[11px] text-zinc-400">
                  v{plan.version} · {formatUpdatedAt(plan.updatedAt)}
                </p>
                {plan.id === preferredPlanId && (
                  <p className="mt-auto text-[11px] font-medium text-brand-accent-300">Plano activo de la sucursal</p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <form
        onSubmit={handleCreate}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-white/10 bg-black/30 p-4"
      >
        <div className="min-w-[220px] flex-1">
          <label htmlFor="floorplan-name" className="mb-1 block text-xs font-medium text-zinc-300">
            Nombre del plano nuevo
          </label>
          <input
            id="floorplan-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            required
            className="h-9 w-full rounded-md border border-white/15 bg-white/5 px-3 text-sm text-white outline-none placeholder:text-zinc-500 focus-visible:ring-2 focus-visible:ring-brand-accent"
            placeholder="Plano principal"
          />
        </div>
        <Button type="submit" variant="glass-primary" size="sm" isLoading={creating} disabled={!branchId || creating}>
          <Plus />
          Crear plano
        </Button>
        {createError && (
          <p role="alert" className="basis-full text-xs text-red-300">
            {createError}
          </p>
        )}
      </form>
    </div>
  )
}
