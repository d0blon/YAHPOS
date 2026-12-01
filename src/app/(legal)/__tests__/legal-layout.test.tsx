import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

jest.mock('next/headers', () => ({ headers: jest.fn() }))
jest.mock('@/components/layout/Header', () => ({
  __esModule: true,
  default: () => <header data-testid="store-header" />,
}))
jest.mock('@/components/layout/BottomNav', () => ({
  __esModule: true,
  default: () => <nav data-testid="store-bottom-nav" />,
}))
jest.mock('@/components/gsap/RouteTransition', () => ({
  __esModule: true,
  default: () => null,
}))
jest.mock('@/components/consent', () => ({
  ConsentBoundary: ({ children }: { children?: ReactNode }) => <>{children}</>,
}))

import { headers } from 'next/headers'
import LegalLayout from '../layout'

const mockHeaders = (values: Record<string, string>) => {
  const store = new Map(Object.entries(values))
  ;(headers as unknown as jest.Mock).mockResolvedValue({
    get: (key: string) => store.get(key) ?? null,
  })
}

const renderLayout = async () =>
  renderToStaticMarkup(await LegalLayout({ children: <p>POLICY-BODY</p> }))

/**
 * R-06: las políticas tienen que ser legibles en CUALQUIER tier. Antes vivían
 * bajo `(shop)`, cuyo layout devolvía `EcommerceUpgradePage` para tier `austral`
 * y dejaba `/privacidad`, `/politica-de-cookies` y `/terminos` inaccesibles.
 */
describe('LegalLayout — rutas legales fuera del gate de ecommerce (R-06)', () => {
  it('dominio raíz: renderiza el documento sin chrome de tienda', async () => {
    mockHeaders({})
    const html = await renderLayout()
    expect(html).toContain('POLICY-BODY')
    expect(html).not.toContain('store-header')
  })

  it('tenant tier austral: renderiza el documento (no lo reemplaza el upgrade)', async () => {
    mockHeaders({ 'x-store-id': 'store-austral', 'x-store-tier': 'austral' })
    const html = await renderLayout()
    expect(html).toContain('POLICY-BODY')
    expect(html).not.toContain('store-header')
  })

  it('tenant con ecommerce: mantiene el chrome de tienda', async () => {
    mockHeaders({ 'x-store-id': 'store-patagonia', 'x-store-tier': 'patagonia' })
    const html = await renderLayout()
    expect(html).toContain('POLICY-BODY')
    expect(html).toContain('store-header')
    expect(html).toContain('store-bottom-nav')
  })
})
