import type { Metadata } from 'next'

import FloorPlanEditor from '@/components/floorplan/FloorPlanEditor'

export const metadata: Metadata = {
  title: 'Plano de sala de ventas | YAHPOS!',
  description: 'Editor 2D del plano de sala: fixtures en centímetros, grilla de 10 cm y export PNG.',
}

interface FloorPlanPageProps {
  params: Promise<{ planId: string }>
}

/**
 * Host del editor (§6.1/§6.2): la tienda sale de la sesión y el plano de la URL.
 * El canvas es client-only vía `next/dynamic ssr:false` dentro de `FloorPlanEditor`.
 */
export default async function FloorPlanPage({ params }: FloorPlanPageProps) {
  const { planId } = await params

  return (
    <div className="animate-fade-in">
      <FloorPlanEditor planId={planId} canEdit />
    </div>
  )
}
