'use client'

/**
 * Catálogo de fixtures arrastrables.
 *
 * Cada tarjeta se puede (a) arrastrar al canvas con HTML5 drag & drop — el canvas
 * convierte el punto de soltado a cm — o (b) clickear para insertar en el centro del
 * local. El tipo viaja por `dataTransfer`, nunca la posición en px.
 */
import { Plus } from 'lucide-react'

import { FIXTURE_CATALOG, FIXTURE_TYPES, type FixtureType } from '@/lib/floorplan'
import { cn } from '@/lib/utils'

import { FIXTURE_DND_MIME, FIXTURE_PALETTE } from './planRender'
import { useFloorPlanStore } from '@/lib/floorplan/store'

interface FixtureSidebarProps {
  canEdit: boolean
}

export function FixtureSidebar({ canEdit }: FixtureSidebarProps) {
  const room = useFloorPlanStore((state) => state.room)
  const addFixture = useFloorPlanStore((state) => state.addFixture)

  const insertAtCenter = (tipo: FixtureType) => {
    addFixture(tipo, { x: room.ancho_cm / 2, y: room.alto_cm / 2 })
  }

  return (
    <aside className="flex w-full shrink-0 flex-col gap-3 border-b border-white/10 bg-black/30 p-4 lg:h-full lg:w-64 lg:border-b-0 lg:border-r lg:overflow-y-auto">
      <div>
        <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Fixtures</h2>
        <p className="mt-1 text-[11px] text-zinc-500">Arrastra al plano o haz clic para insertar.</p>
      </div>

      <ul className="grid grid-cols-2 gap-2 lg:grid-cols-1">
        {FIXTURE_TYPES.map((tipo) => {
          const entry = FIXTURE_CATALOG[tipo]
          const palette = FIXTURE_PALETTE[tipo]
          return (
            <li key={tipo}>
              <button
                type="button"
                draggable={canEdit}
                disabled={!canEdit}
                data-fixture-type={tipo}
                onDragStart={(event) => {
                  event.dataTransfer.setData(FIXTURE_DND_MIME, tipo)
                  event.dataTransfer.setData('text/plain', tipo)
                  event.dataTransfer.effectAllowed = 'copy'
                }}
                onClick={() => insertAtCenter(tipo)}
                className={cn(
                  'group flex w-full cursor-grab items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-left transition-colors',
                  'hover:border-brand-accent/50 hover:bg-white/10 active:cursor-grabbing',
                  'disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent',
                )}
                title={`${entry.etiqueta} · ${entry.ancho_cm} × ${entry.alto_cm} cm`}
              >
                <span
                  aria-hidden
                  className="size-6 shrink-0 rounded border"
                  style={{ backgroundColor: palette.fill, borderColor: palette.stroke }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium text-white">{entry.etiqueta}</span>
                  <span className="block font-mono text-[10px] text-zinc-400">
                    {entry.ancho_cm} × {entry.alto_cm} cm
                  </span>
                </span>
                <Plus className="size-3.5 shrink-0 text-zinc-500 group-hover:text-brand-accent-300" />
              </button>
            </li>
          )
        })}
      </ul>

      <p className="mt-auto hidden rounded-md border border-white/5 bg-white/5 p-2 text-[10px] leading-relaxed text-zinc-500 lg:block">
        Grilla de 10 cm. El snap se aplica al soltar: mientras arrastras ves la posición cruda.
      </p>
    </aside>
  )
}
