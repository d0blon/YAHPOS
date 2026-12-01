'use client'

/**
 * Barra de estado: medidas del local, escala, fixtures, colisiones y aviso de edición
 * rechazada. Solo lee del store; no muta nada.
 */
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react'

import { findCollisions } from '@/lib/floorplan'

import { formatScale } from './planRender'
import { useFloorPlanStore } from '@/lib/floorplan/store'
import { cn } from '@/lib/utils'

export function StatusBar() {
  const room = useFloorPlanStore((state) => state.room)
  const fixtures = useFloorPlanStore((state) => state.fixtures)
  const zoom = useFloorPlanStore((state) => state.zoom)
  const dirty = useFloorPlanStore((state) => state.dirty)
  const saving = useFloorPlanStore((state) => state.saving)
  const message = useFloorPlanStore((state) => state.message)

  const collisions = findCollisions({ fixtures })

  return (
    <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/10 bg-black/40 px-4 py-1.5 text-[11px] text-zinc-400">
      <span className="font-mono">
        Local {(room.ancho_cm / 100).toFixed(1)} × {(room.alto_cm / 100).toFixed(1)} m
      </span>
      <span>
        {fixtures.length} fixture{fixtures.length === 1 ? '' : 's'}
      </span>
      <span className="font-mono">{formatScale(zoom)}</span>

      {collisions.length > 0 ? (
        <span className="inline-flex items-center gap-1 text-red-400">
          <AlertTriangle className="size-3" />
          {collisions.length} colisión{collisions.length === 1 ? '' : 'es'}
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 text-emerald-400">
          <CheckCircle2 className="size-3" />
          Sin colisiones
        </span>
      )}

      <span className={cn('inline-flex items-center gap-1', dirty ? 'text-amber-300' : 'text-zinc-500')}>
        {saving === 'saving' && <Loader2 className="size-3 animate-spin" />}
        {dirty ? 'Cambios sin guardar' : 'Sin cambios pendientes'}
      </span>

      {message && <span className="truncate text-red-300">{message}</span>}
    </footer>
  )
}
