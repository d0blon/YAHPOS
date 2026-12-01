import { headers } from 'next/headers'
import Header from '@/components/layout/Header'
import BottomNav from '@/components/layout/BottomNav'
import EcommerceUpgradePage from '@/components/saas/EcommerceUpgradePage'
import RouteTransition from '@/components/gsap/RouteTransition'
import { ConsentBoundary } from '@/components/consent'

export default async function ShopLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const headersList = await headers()
  const tier = headersList.get('x-store-tier')
  const storeId = headersList.get('x-store-id')

  // Caso 1: Dominio Raíz (Plataforma YAHPOS!)
  // Si no hay storeId, estamos en el landing corporativo
  if (!storeId) {
    return <ConsentBoundary>{children}</ConsentBoundary>
  }

  // Caso 2: Tiendas con Ecommerce (Archipiélago, Patagonia, Premium)
  //
  // OJO: /privacidad, /politica-de-cookies y /terminos NO viven acá. Están en
  // `src/app/(legal)/` porque este gate las devolvía como EcommerceUpgradePage
  // en tenants tier `austral` y las políticas quedaban inaccesibles (R-06).
  const currentTier = tier || 'austral'
  const hasEcommerce = currentTier === 'archipielago' || currentTier === 'patagonia' || currentTier === 'premium'

  if (!hasEcommerce) {
    return (
      <ConsentBoundary>
        <EcommerceUpgradePage />
      </ConsentBoundary>
    )
  }

  // Plan Archipiélago / Patagonia: mostrar el ecommerce completo
  return (
    <ConsentBoundary>
      <RouteTransition />
      <Header />
      <main className="relative z-10 min-h-screen flex flex-col pt-0">
        {children}
      </main>
      <BottomNav />
    </ConsentBoundary>
  )
}

