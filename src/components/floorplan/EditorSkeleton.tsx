'use client'

/** Placeholder mientras el chunk del canvas (client-only) se carga. */
import { Loader2, TriangleAlert } from 'lucide-react'

export function EditorSkeleton({ label = 'Cargando editor…' }: { label?: string }) {
  return (
    <div className="flex h-[calc(100dvh-10rem)] min-h-[560px] flex-col items-center justify-center gap-3 rounded-xl border border-white/10 bg-[#0b0b10] text-zinc-400">
      <Loader2 className="size-6 animate-spin text-brand-accent" />
      <p className="text-sm">{label}</p>
    </div>
  )
}

export function EditorError({ message }: { message: string }) {
  return (
    <div className="flex h-[calc(100dvh-10rem)] min-h-[560px] flex-col items-center justify-center gap-3 rounded-xl border border-red-500/30 bg-red-950/20 px-6 text-center">
      <TriangleAlert className="size-7 text-red-400" />
      <p className="text-sm font-medium text-red-200">No se pudo abrir el plano</p>
      <p className="max-w-md text-xs leading-relaxed text-red-200/70">{message}</p>
    </div>
  )
}
