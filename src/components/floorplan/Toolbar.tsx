'use client'

/**
 * Barra de acciones del editor. No hace fetch ni conoce el contrato: solo dispara
 * callbacks que `EditorShell` resuelve contra el store y el adapter de persistencia.
 */
import Link from 'next/link'
import {
  ArrowLeft,
  Download,
  Maximize,
  RotateCw,
  Save,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { formatScale } from './planRender'
import type { SavingState } from '@/lib/floorplan/store'

interface ToolbarProps {
  planName: string
  branchName: string
  zoom: number
  dirty: boolean
  saving: SavingState
  canEdit: boolean
  hasSelection: boolean
  onSave: () => void
  onExport: () => void
  onRotate: () => void
  onDelete: () => void
  onFit: () => void
  onZoomIn: () => void
  onZoomOut: () => void
}

const SAVING_LABEL: Record<SavingState, string> = {
  idle: 'Sin cambios',
  saving: 'Guardando…',
  saved: 'Guardado',
  error: 'Error al guardar',
}

export function Toolbar({
  planName,
  branchName,
  zoom,
  dirty,
  saving,
  canEdit,
  hasSelection,
  onSave,
  onExport,
  onRotate,
  onDelete,
  onFit,
  onZoomIn,
  onZoomOut,
}: ToolbarProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-black/40 px-4 py-3 backdrop-blur-xl">
      <div className="flex min-w-0 items-center gap-3">
        <Button asChild variant="glass" size="icon-sm" aria-label="Volver a la lista de planos">
          <Link href="/admin/planos">
            <ArrowLeft />
          </Link>
        </Button>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold text-white">{planName}</h1>
          <p className="truncate text-[11px] text-zinc-400">{branchName}</p>
        </div>
        <Badge
          variant={saving === 'error' ? 'destructive' : dirty ? 'warning' : 'success'}
          className="shrink-0"
        >
          {saving === 'error' ? 'Error al guardar' : dirty ? 'Sin guardar' : SAVING_LABEL[saving]}
        </Badge>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-1">
          <Button variant="ghost" size="icon-sm" onClick={onZoomOut} aria-label="Alejar">
            <ZoomOut />
          </Button>
          <span className="min-w-[86px] text-center font-mono text-[11px] text-zinc-300">{formatScale(zoom)}</span>
          <Button variant="ghost" size="icon-sm" onClick={onZoomIn} aria-label="Acercar">
            <ZoomIn />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={onFit} aria-label="Ajustar al contenedor">
            <Maximize />
          </Button>
        </div>

        <Button
          variant="glass"
          size="sm"
          onClick={onRotate}
          disabled={!canEdit || !hasSelection}
          title="Rotar 90° (R)"
        >
          <RotateCw />
          Rotar 90°
        </Button>
        <Button
          variant="glass"
          size="sm"
          onClick={onDelete}
          disabled={!canEdit || !hasSelection}
          className="text-red-300 hover:text-red-200"
          title="Eliminar (Supr)"
        >
          <Trash2 />
          Eliminar
        </Button>
        <Button variant="glass" size="sm" onClick={onExport} title="Descargar PNG 2×">
          <Download />
          Exportar PNG
        </Button>
        <Button
          variant="glass-primary"
          size="sm"
          onClick={onSave}
          disabled={!canEdit || saving === 'saving'}
          isLoading={saving === 'saving'}
          className={cn(dirty && 'ring-1 ring-brand-accent/60')}
        >
          <Save />
          Guardar
        </Button>
      </div>
    </header>
  )
}
