'use client'

/**
 * Barra de acciones del editor. No hace fetch ni conoce el contrato: solo dispara
 * callbacks que `EditorShell` resuelve contra el store y el adapter de persistencia.
 *
 * Publicar es una confirmación inline de dos pasos: el botón abre "¿Publicar este
 * plano?" y recién el "Sí, publicar" llama `onPublish`. Publicar exige el plano
 * guardado (sin cambios locales), porque la API publica el layout que está en la DB.
 */
import { useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  Download,
  FileDown,
  Maximize,
  RotateCw,
  Save,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { PlanStatus } from '@/lib/floorplan/persistence'
import { cn } from '@/lib/utils'

import { formatScale } from './planRender'
import type { SavingState } from '@/lib/floorplan/store'

interface ToolbarProps {
  planName: string
  branchName: string
  planStatus: PlanStatus
  zoom: number
  dirty: boolean
  saving: SavingState
  publishing: boolean
  canEdit: boolean
  hasSelection: boolean
  /** `true` mientras se genera el PDF: el botón queda ocupado y no se puede repetir. */
  exportingPdf?: boolean
  onSave: () => void
  onPublish: () => void
  onExport: () => void
  onExportPdf: () => void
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
  planStatus,
  zoom,
  dirty,
  saving,
  publishing,
  canEdit,
  hasSelection,
  exportingPdf = false,
  onSave,
  onPublish,
  onExport,
  onExportPdf,
  onRotate,
  onDelete,
  onFit,
  onZoomIn,
  onZoomOut,
}: ToolbarProps) {
  const [confirmingPublish, setConfirmingPublish] = useState(false)
  const publishBlocked = !canEdit || dirty || saving === 'saving' || publishing

  const handleConfirmPublish = () => {
    setConfirmingPublish(false)
    onPublish()
  }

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
          variant={planStatus === 'published' ? 'success' : 'warning'}
          className="shrink-0"
          data-testid="plan-status-badge"
        >
          {planStatus === 'published' ? 'Publicado' : 'Borrador'}
        </Badge>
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
        {/*
          Exportar es de solo lectura: ni el PNG ni el PDF pasan por `canEdit` a
          propósito (D-05). El plano ya es visible para quien tiene el editor abierto,
          así que bloquear la descarga no protege nada y deja al rol de consulta sin el
          documento que sí puede ver en pantalla. Las acciones que sí mutan el layout
          (Rotar, Eliminar, Guardar, Publicar) siguen gateadas por `canEdit`.
        */}
        <Button
          variant="glass"
          size="sm"
          onClick={onExport}
          disabled={exportingPdf}
          title="Descargar PNG 2×"
        >
          <Download />
          Exportar PNG
        </Button>
        <Button
          variant="glass"
          size="sm"
          onClick={onExportPdf}
          isLoading={exportingPdf}
          title="Descargar PDF A4 (A3 si el plano es muy grande)"
          data-testid="plan-export-pdf"
        >
          <FileDown />
          Exportar PDF
        </Button>

        {canEdit && planStatus !== 'published' && (
          confirmingPublish ? (
            <div
              data-testid="plan-publish-confirm"
              className="flex items-center gap-1 rounded-md border border-brand-accent/40 bg-brand-accent/10 px-2 py-1"
            >
              <span className="text-[11px] text-brand-accent-300">¿Publicar este plano?</span>
              <Button variant="glass-primary" size="sm" onClick={handleConfirmPublish} disabled={publishing}>
                Sí, publicar
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmingPublish(false)} disabled={publishing}>
                Cancelar
              </Button>
            </div>
          ) : (
            <Button
              variant="glass"
              size="sm"
              onClick={() => setConfirmingPublish(true)}
              disabled={publishBlocked}
              isLoading={publishing}
              title={dirty ? 'Guarda los cambios antes de publicar' : 'Publicar el plano para el equipo'}
            >
              <Upload />
              Publicar
            </Button>
          )
        )}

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
