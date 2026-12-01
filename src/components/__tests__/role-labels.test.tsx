/**
 * Etiquetas de rol: AdminSidebar y UserDropdown deben leerlas de
 * `@/lib/constants/roles` (fuente única), no de mapas locales.
 *
 * Cubre el criterio de aceptación de la tarjeta:
 *  - rol `warehouse` → 'Bodega' en ambos componentes;
 *  - `cashier` → 'Cajero' (la copia 'Colaborador' del UserDropdown desaparece);
 *  - `owner` → paleta brand-* (indigo-* está prohibido en YAHPOS);
 *  - un rol legacy desconocido muestra el string crudo, nunca una etiqueta
 *    que mienta diciendo 'Cliente'.
 */

import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { AppRole } from '@/lib/constants/roles'
import type { User } from '@/types'
import AdminSidebar from '@/components/admin/AdminSidebar'
import { UserDropdown } from '@/components/layout/UserDropdown'
import { useAuthStore } from '@/stores/authStore'

jest.mock('next/link', () => ({
  __esModule: true,
  default: (props: { href: string; children?: unknown }) =>
    jest
      .requireActual<typeof import('react')>('react')
      .createElement('a', { href: props.href }, props.children as React.ReactNode),
}))

jest.mock('@/providers/SaaSProvider', () => ({
  useSaaS: () => ({
    config: { tier: 'austral' },
    isFeatureEnabled: () => false,
  }),
}))

jest.mock('@/stores/authStore', () => ({
  useAuthStore: jest.fn(),
}))

const authStoreMock = useAuthStore as unknown as jest.Mock
const logout = jest.fn()

function makeUser(role: string): User {
  return {
    id: 'user-1',
    email: 'bodega@example.com',
    firstName: 'Ana',
    lastName: 'Pérez',
    role: role as AppRole,
    addresses: [],
    loyaltyPoints: 0,
    identityVerified: false,
    wishlist: [],
    purchaseHistory: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

function mockSession(role: string) {
  authStoreMock.mockReturnValue({
    user: makeUser(role),
    isAuthenticated: true,
    logout,
  })
}

function openUserDropdown() {
  const trigger = document.getElementById('user-dropdown-trigger')
  expect(trigger).not.toBeNull()
  fireEvent.click(trigger as HTMLElement)
}

describe('etiquetas de rol desde roles.ts', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('AdminSidebar', () => {
    it('muestra Bodega para el rol warehouse', () => {
      mockSession('warehouse')
      render(<AdminSidebar activePath="/admin" />)
      expect(screen.getByText('Bodega')).toBeInTheDocument()
    })

    it('muestra Cajero (no Colaborador) para el rol cashier', () => {
      mockSession('cashier')
      render(<AdminSidebar activePath="/admin" />)
      expect(screen.getByText('Cajero')).toBeInTheDocument()
      expect(screen.queryByText('Colaborador')).not.toBeInTheDocument()
    })
  })

  describe('UserDropdown', () => {
    it('muestra Bodega con paleta slate para el rol warehouse', () => {
      mockSession('warehouse')
      render(<UserDropdown />)
      openUserDropdown()

      const badge = screen.getByText('Bodega')
      expect(badge).toBeInTheDocument()
      expect(badge.className).toContain('bg-slate-100')
      expect(badge.className).toContain('text-slate-700')
    })

    it('muestra Cajero (no Colaborador) para el rol cashier', () => {
      mockSession('cashier')
      render(<UserDropdown />)
      openUserDropdown()

      expect(screen.getByText('Cajero')).toBeInTheDocument()
      expect(screen.queryByText('Colaborador')).not.toBeInTheDocument()
    })

    it('usa brand-* para owner y no indigo-*', () => {
      mockSession('owner')
      render(<UserDropdown />)
      openUserDropdown()

      const badge = screen.getByText('Dueño')
      expect(badge.className).toContain('bg-brand-100')
      expect(badge.className).toContain('text-brand-700')
      expect(badge.className).not.toMatch(/indigo-/)
    })

    it('muestra el rol legacy crudo y cae a los estilos de Cliente', () => {
      mockSession('employee')
      render(<UserDropdown />)
      openUserDropdown()

      const badge = screen.getByText('employee')
      expect(badge.className).toContain('bg-gray-100')
      expect(screen.queryByText('Cliente')).not.toBeInTheDocument()
    })
  })
})
