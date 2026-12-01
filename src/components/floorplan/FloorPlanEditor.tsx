'use client'

/**
 * Entrada del editor de planos.
 *
 * `next/dynamic` con `ssr: false` tiene que vivir en un componente `'use client'` (§6.2):
 * Konva toca `window`/`document` al importarse, así que el chunk del canvas solo se
 * descarga en el navegador. Sin esto el build falla o la hidratación revienta.
 *
 * `persistence` es inyectable: hoy recibe el stub (`persistenceStub`), mañana el adapter
 * real de `t_a936873e` contra `/api/floor-plans`, sin tocar este archivo.
 */
import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'

import { validateLayout } from '@/lib/floorplan'
import { useFloorPlanStore } from '@/lib/floorplan/store'
import { stubPersistence, type PlanPersistence } from '@/lib/floorplan/persistenceStub'

import { EditorError, EditorSkeleton } from './EditorSkeleton'

const EditorShell = dynamic(() => import('./EditorShell').then((module) => module.EditorShell), {
  ssr: false,
  loading: () => <EditorSkeleton label="Cargando editor…" />,
})

export interface FloorPlanEditorProps {
  planId: string
  canEdit?: boolean
  persistence?: PlanPersistence
}

export default function FloorPlanEditor({ planId, canEdit = true, persistence = stubPersistence }: FloorPlanEditorProps) {
  const loadLayout = useFloorPlanStore((state) => state.loadLayout)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    persistence
      .loadPlan(planId)
      .then((plan) => {
        if (cancelled) return
        const parsed = validateLayout(plan.layout)
        if (!parsed.success) {
          setError(
            `El layout guardado no cumple el contrato: ${parsed.issues
              .map((issue) => `${issue.path || '(raíz)'}: ${issue.message}`)
              .join(' · ')}`,
          )
          return
        }
        loadLayout(parsed.layout, {
          planId: plan.id,
          planName: plan.nombre,
          branchName: plan.branch.name,
          planVersion: plan.version,
          canEdit,
        })
        setReady(true)
      })
      .catch(() => {
        if (!cancelled) setError('La persistencia del plano no está disponible. Revisa la conexión e intenta de nuevo.')
      })

    return () => {
      cancelled = true
    }
  }, [canEdit, loadLayout, persistence, planId])

  if (error) return <EditorError message={error} />
  if (!ready) return <EditorSkeleton label="Cargando plano…" />

  return <EditorShell planId={planId} persistence={persistence} />
}
