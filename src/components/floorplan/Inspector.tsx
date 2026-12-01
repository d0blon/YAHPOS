'use client'

/**
 * Edición numérica del fixture seleccionado, siempre en centímetros.
 *
 * Los inputs son no controlados y se remontan cuando cambia la geometría del fixture
 * (`key`), así el valor mostrado sigue al store sin `setState` dentro de un efecto.
 * Cada commit revalida con `applyFixture`: si el número deja el fixture fuera del local
 * o solapado, el store rechaza el cambio y la barra de estado explica por qué.
 */
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  FIXTURE_CATALOG,
  FIXTURE_TYPES,
  MIN_FIXTURE_CM,
  ROTATIONS,
  clampToRoom,
  type Fixture,
  type FixtureType,
  type Rotation,
} from '@/lib/floorplan'

import { FIXTURE_PALETTE } from './planRender'
import { useFloorPlanStore } from '@/lib/floorplan/store'

interface InspectorProps {
  fixture: Fixture | null
  canEdit: boolean
}

export function Inspector({ fixture, canEdit }: InspectorProps) {
  const room = useFloorPlanStore((state) => state.room)
  const applyFixture = useFloorPlanStore((state) => state.applyFixture)
  const rotate = useFloorPlanStore((state) => state.rotate)
  const remove = useFloorPlanStore((state) => state.remove)

  if (!fixture) {
    return (
      <aside className="flex w-full shrink-0 flex-col gap-2 border-t border-white/10 bg-black/30 p-4 lg:h-full lg:w-72 lg:border-l lg:border-t-0">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Propiedades</h2>
        <p className="text-[11px] leading-relaxed text-zinc-500">
          Selecciona un fixture en el plano para editar sus medidas en centímetros.
        </p>
      </aside>
    )
  }

  const etiqueta = typeof fixture.metadata?.etiqueta === 'string' ? fixture.metadata.etiqueta : ''

  const commitNumber = (field: 'x_cm' | 'y_cm' | 'ancho_cm' | 'alto_cm', raw: string) => {
    if (!canEdit) return
    const parsed = Number.parseInt(raw, 10)
    if (!Number.isFinite(parsed)) return
    const value = field === 'ancho_cm' || field === 'alto_cm' ? Math.max(MIN_FIXTURE_CM, parsed) : parsed
    const next = clampToRoom({ ...fixture, [field]: value }, room)
    applyFixture(next)
  }

  const commitTipo = (tipo: FixtureType) => {
    if (!canEdit) return
    applyFixture({ ...fixture, tipo })
  }

  const commitEtiqueta = (value: string) => {
    if (!canEdit) return
    const metadata = { ...fixture.metadata }
    if (value.trim().length === 0) delete metadata.etiqueta
    else metadata.etiqueta = value.trim()
    applyFixture({ ...fixture, metadata })
  }

  const commitRotacion = (target: Rotation) => {
    if (!canEdit) return
    const current = useFloorPlanStore.getState().fixtures.find((item) => item.id === fixture.id)
    if (!current) return
    const delta = (target - current.rotacion_deg + 360) % 360
    const steps = delta / 90
    const dir = steps === 3 ? 'ccw' : 'cw'
    const count = steps === 3 ? 1 : steps
    for (let index = 0; index < count; index += 1) {
      if (!useFloorPlanStore.getState().rotate(fixture.id, dir)) return
    }
  }

  const remountKey = [
    fixture.id,
    fixture.tipo,
    fixture.x_cm,
    fixture.y_cm,
    fixture.ancho_cm,
    fixture.alto_cm,
    fixture.rotacion_deg,
    etiqueta,
  ].join(':')

  const palette = FIXTURE_PALETTE[fixture.tipo]

  return (
    <aside className="flex w-full shrink-0 flex-col gap-3 border-t border-white/10 bg-black/30 p-4 lg:h-full lg:w-72 lg:overflow-y-auto lg:border-l lg:border-t-0">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Propiedades</h2>
        <span
          aria-hidden
          className="size-4 rounded border"
          style={{ backgroundColor: palette.fill, borderColor: palette.stroke }}
        />
      </div>

      <div key={remountKey} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
          Tipo
          <select
            className="h-9 rounded-md border border-white/15 bg-black/40 px-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent disabled:opacity-50"
            value={fixture.tipo}
            disabled={!canEdit}
            onChange={(event) => commitTipo(event.target.value as FixtureType)}
          >
            {FIXTURE_TYPES.map((tipo) => (
              <option key={tipo} value={tipo} className="bg-zinc-900">
                {FIXTURE_CATALOG[tipo].etiqueta}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
          Etiqueta
          <Input
            glass
            defaultValue={etiqueta}
            disabled={!canEdit}
            placeholder="ej. Góndola 1"
            onBlur={(event) => commitEtiqueta(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur()
            }}
          />
        </label>

        <div className="grid grid-cols-2 gap-2">
          <NumberField label="X (cm)" value={fixture.x_cm} disabled={!canEdit} onCommit={(raw) => commitNumber('x_cm', raw)} />
          <NumberField label="Y (cm)" value={fixture.y_cm} disabled={!canEdit} onCommit={(raw) => commitNumber('y_cm', raw)} />
          <NumberField
            label="Ancho (cm)"
            value={fixture.ancho_cm}
            disabled={!canEdit}
            onCommit={(raw) => commitNumber('ancho_cm', raw)}
          />
          <NumberField
            label="Alto (cm)"
            value={fixture.alto_cm}
            disabled={!canEdit}
            onCommit={(raw) => commitNumber('alto_cm', raw)}
          />
        </div>

        <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
          Rotación
          <select
            className="h-9 rounded-md border border-white/15 bg-black/40 px-2 text-sm text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent disabled:opacity-50"
            value={fixture.rotacion_deg}
            disabled={!canEdit}
            onChange={(event) => commitRotacion(Number(event.target.value) as Rotation)}
          >
            {ROTATIONS.map((rotation) => (
              <option key={rotation} value={rotation} className="bg-zinc-900">
                {rotation}°
              </option>
            ))}
          </select>
        </label>
      </div>

      <dl className="rounded-md border border-white/5 bg-white/5 p-2 text-[10px] text-zinc-400">
        <div className="flex justify-between gap-2">
          <dt>Huella (AABB)</dt>
          <dd className="font-mono text-zinc-200">
            {fixture.rotacion_deg === 90 || fixture.rotacion_deg === 270
              ? `${fixture.alto_cm} × ${fixture.ancho_cm}`
              : `${fixture.ancho_cm} × ${fixture.alto_cm}`}{' '}
            cm
          </dd>
        </div>
        <div className="mt-1 flex justify-between gap-2">
          <dt>z-index</dt>
          <dd className="font-mono text-zinc-200">{fixture.z_index}</dd>
        </div>
      </dl>

      <div className="mt-auto flex flex-col gap-2">
        <Button variant="glass" size="sm" disabled={!canEdit} onClick={() => rotate(fixture.id, 'cw')}>
          Rotar 90° (R)
        </Button>
        <Button
          variant="glass"
          size="sm"
          disabled={!canEdit}
          className="text-red-300 hover:text-red-200"
          onClick={() => remove(fixture.id)}
        >
          Eliminar fixture
        </Button>
      </div>
    </aside>
  )
}

interface NumberFieldProps {
  label: string
  value: number
  disabled: boolean
  onCommit: (raw: string) => void
}

function NumberField({ label, value, disabled, onCommit }: NumberFieldProps) {
  return (
    <label className="flex flex-col gap-1 text-[11px] text-zinc-400">
      {label}
      <Input
        glass
        type="number"
        inputMode="numeric"
        defaultValue={value}
        disabled={disabled}
        className="font-mono"
        onBlur={(event) => onCommit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
    </label>
  )
}
