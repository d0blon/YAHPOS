import { headers } from 'next/headers'
import Header from '@/components/layout/Header'
import BottomNav from '@/components/layout/BottomNav'
import RouteTransition from '@/components/gsap/RouteTransition'
import { ConsentBoundary } from '@/components/consent'

/**
 * Layout de las páginas legales (/privacidad, /politica-de-cookies, /terminos).
 *
 * Vive fuera de `(shop)` a propósito: el layout de `(shop)` devuelve
 * `EcommerceUpgradePage` para los tenants sin ecommerce (tier `austral`), y eso
 * dejaba estas rutas inaccesibles justo en la tienda donde el usuario tiene que
 * poder leer las políticas (Ley 19.496 y Ley 19.628).
 *
 * Acá se replica solo el chrome de tienda (header, navegación, transición), nunca
 * el gate: las políticas tienen que ser públicas en todos los tiers.
 */
export default async function LegalLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const headersList = await headers()
  const storeId = headersList.get('x-store-id')
  const tier = headersList.get('x-store-tier')

  // Dominio raíz (plataforma): no hay tienda, el documento se renderiza solo.
  if (!storeId) {
    return <ConsentBoundary>{children}</ConsentBoundary>
  }

  const hasEcommerce = tier === 'archipielago' || tier === 'patagonia' || tier === 'premium'

  // Tenant sin ecommerce (tier `austral`): el legal sigue accesible, sin chrome de tienda.
  if (!hasEcommerce) {
    return <ConsentBoundary>{children}</ConsentBoundary>
  }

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
