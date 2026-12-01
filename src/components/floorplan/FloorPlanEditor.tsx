'use client'

/**
 * Entrada del editor de planos.
 *
 * `next/dynamic` con `ssr: false` tiene que vivir en un componente `'use client'` (§6.2):
 * Konva toca `window`/`document` al importarse, así que el chunk del canvas solo se
 * descarga en el navegador. Sin esto el build falla o la hidratación revienta.
 *
 * Persistencia real (`t_a936873e`): `floorPlansPersistence` habla con `/api/floor-plans`
 * usando la cookie de sesión, así que la RLS de `store_floor_plans` aplica. `persistence`
 * sigue siendo inyectable para pruebas/probes.
 */
import dynamic from 'next/dynamic'
import { useCallback, useEffect, useState } from 'react'

import { validateLayout } from '@/lib/floorplan'
import {
  floorPlansPersistence,
  PlanPersistenceError,
  type PlanPersistence,
} from '@/lib/floorplan/persistence'
import { useFloorPlanStore } from '@/lib/floorplan/store'

import { EditorError, EditorSkeleton } from './EditorSkeleton'

const EditorShell = dynamic(() => import('./EditorShell').then((module) => module.EditorShell), {
  ssr: false,
  loading: () => <EditorSkeleton label="Cargando editor…" />,
})

export interface FloorPlanEditorProps {
  planId: string
  /** Override para probes/tests. Si falta, manda `can_edit` que devuelve la API. */
  canEdit?: boolean
  persistence?: PlanPersistence
}

function describeLoadError(error: unknown): string {
  if (error instanceof PlanPersistenceError) {
    switch (error.code) {
      case 'FORBIDDEN':
        return 'No tienes permiso para ver los planos de esta tienda. Pide acceso a un administrador.'
      case 'UNAUTHORIZED':
        return 'Tu sesión expiró. Vuelve a iniciar sesión para cargar el plano.'
      case 'NOT_FOUND':
        return 'El plano no existe o no pertenece a tu tienda.'
      case 'NETWORK':
        return 'No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.'
      default:
        return error.message
    }
  }
  return 'La persistencia del plano no está disponible. Revisa la conexión e intenta de nuevo.'
}

export default function FloorPlanEditor({
  planId,
  canEdit,
  persistence = floorPlansPersistence,
}: FloorPlanEditorProps) {
  const loadLayout = useFloorPlanStore((state) => state.loadLayout)
  const [ready, setReady] = useState(false)
  const [reloadToken, setReloadToken] = useState(0)
  const [loadError, setLoadError] = useState<string | null>(null)

  const reload = useCallback(() => {
    setLoadError(null)
    setReady(false)
    setReloadToken((token) => token + 1)
  }, [])

  useEffect(() => {
    // `reloadToken` es la señal de "Recargar plano" (409/permiso): reinicia la carga.
    void reloadToken
    let cancelled = false

    persistence
      .loadPlan(planId)
      .then((plan) => {
        if (cancelled) return
        const parsed = validateLayout(plan.layout)
        if (!parsed.success) {
          setLoadError(
            `El layout guardado no cumple el contrato: ${parsed.issues
              .map((issue) => `${issue.path || '(raíz)'}: ${issue.message}`)
              .join(' · ')}`,
          )
          return
        }
        loadLayout(parsed.layout, {
          planId: plan.id,
          planName: plan.name,
          branchName: plan.branch.name,
          planVersion: plan.version,
          planStatus: plan.status,
          canEdit: canEdit ?? plan.canEdit,
        })
        setReady(true)
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(describeLoadError(error))
      })

    return () => {
      cancelled = true
    }
  }, [canEdit, loadLayout, persistence, planId, reloadToken])

  if (loadError) return <EditorError message={loadError} onRetry={reload} />
  if (!ready) return <EditorSkeleton label="Cargando plano…" />

  return <EditorShell planId={planId} persistence={persistence} onReloadPlan={reload} />
}
