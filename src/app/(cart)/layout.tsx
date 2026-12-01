/**
 * CartLayout — carrito, checkout y confirmación de compra.
 *
 * Estas páginas son públicas (no requieren sesión para armar el carrito) y ya
 * renderizan su propio Header/Footer dentro de cada page, así que el layout
 * solo agrega el consentimiento de cookies. Sin esto, el link "Preferencias de
 * cookies" del footer quedaría sin panel al que abrir.
 */
import { ConsentBoundary } from '@/components/consent'

export default function CartLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <ConsentBoundary>{children}</ConsentBoundary>
}
