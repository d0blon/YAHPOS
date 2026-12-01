import {
  ASSIGNABLE_STAFF_ROLES,
  AppRole,
  ROLE_LABELS,
  normalizeRole,
  roleLabel,
} from '@/lib/constants/roles'

describe('roles: fuente única de roles y etiquetas', () => {
  it('ROLE_LABELS cubre exactamente todos los valores de AppRole', () => {
    expect(Object.keys(ROLE_LABELS).sort()).toEqual(Object.values(AppRole).sort())
    for (const role of Object.values(AppRole)) {
      expect(ROLE_LABELS[role]).toBeTruthy()
    }
  })

  it('etiqueta los roles reales del negocio, incluido warehouse', () => {
    expect(ROLE_LABELS[AppRole.OWNER]).toBe('Dueño')
    expect(ROLE_LABELS[AppRole.ADMIN]).toBe('Administrador')
    expect(ROLE_LABELS[AppRole.MANAGER]).toBe('Encargado')
    expect(ROLE_LABELS[AppRole.CASHIER]).toBe('Cajero')
    expect(ROLE_LABELS[AppRole.WAREHOUSE]).toBe('Bodega')
    expect(ROLE_LABELS[AppRole.DEVELOPER]).toBe('Desarrollador')
    expect(ROLE_LABELS[AppRole.CUSTOMER]).toBe('Cliente')
  })

  it('ASSIGNABLE_STAFF_ROLES solo contiene roles canónicos', () => {
    const canonical = Object.values(AppRole)
    for (const role of ASSIGNABLE_STAFF_ROLES) {
      expect(canonical).toContain(role)
    }
  })

  describe('normalizeRole', () => {
    it('normaliza los roles canónicos', () => {
      expect(normalizeRole('owner')).toBe(AppRole.OWNER)
      expect(normalizeRole('admin')).toBe(AppRole.ADMIN)
      expect(normalizeRole('manager')).toBe(AppRole.MANAGER)
      expect(normalizeRole('cashier')).toBe(AppRole.CASHIER)
      expect(normalizeRole('warehouse')).toBe(AppRole.WAREHOUSE)
      expect(normalizeRole('developer')).toBe(AppRole.DEVELOPER)
      expect(normalizeRole('customer')).toBe(AppRole.CUSTOMER)
    })

    it('normaliza alias legacy', () => {
      expect(normalizeRole('cajero')).toBe(AppRole.CASHIER)
      expect(normalizeRole('merchant')).toBe(AppRole.OWNER)
      expect(normalizeRole('dev')).toBe(AppRole.DEVELOPER)
      expect(normalizeRole('bodega')).toBe(AppRole.WAREHOUSE)
      expect(normalizeRole('bodeguero')).toBe(AppRole.WAREHOUSE)
      expect(normalizeRole('encargado')).toBe(AppRole.MANAGER)
      expect(normalizeRole('cliente')).toBe(AppRole.CUSTOMER)
    })

    it('tolera mayúsculas y espacios', () => {
      expect(normalizeRole('  WAREHOUSE  ')).toBe(AppRole.WAREHOUSE)
      expect(normalizeRole('Cajero')).toBe(AppRole.CASHIER)
      expect(normalizeRole('  Manager ')).toBe(AppRole.MANAGER)
    })

    it('devuelve null para roles desconocidos: no asume CUSTOMER', () => {
      expect(normalizeRole('employee')).toBeNull()
      expect(normalizeRole('picker')).toBeNull()
      expect(normalizeRole('superadmin')).toBeNull()
      expect(normalizeRole('vendedor')).toBeNull()
      expect(normalizeRole('')).toBeNull()
      expect(normalizeRole('   ')).toBeNull()
      expect(normalizeRole(null)).toBeNull()
      expect(normalizeRole(undefined)).toBeNull()
    })
  })

  describe('contrato con proxy.ts (gate de POS)', () => {
    // proxy.ts:291 → if (isPosRoute && !isSuperUser && normalizeRole(userRole) !== AppRole.CASHIER)
    const passesPosGate = (role: string) => normalizeRole(role) === AppRole.CASHIER

    it('solo cashier (o alias) pasa el chequeo de rol del proxy', () => {
      expect(passesPosGate('cashier')).toBe(true)
      expect(passesPosGate('cajero')).toBe(true)
      expect(passesPosGate('warehouse')).toBe(false) // preexistente: bodega no entra a /pos por esta rama
      expect(passesPosGate('employee')).toBe(false)
      expect(passesPosGate('superadmin')).toBe(false)
    })
  })

  describe('roleLabel', () => {
    it('usa la etiqueta canónica en vez del string crudo', () => {
      expect(roleLabel('warehouse')).toBe('Bodega')
      expect(roleLabel('cashier')).toBe('Cajero')
      expect(roleLabel('owner')).toBe('Dueño')
    })

    it('respeta alias legacy', () => {
      expect(roleLabel('cajero')).toBe('Cajero')
      expect(roleLabel('bodega')).toBe('Bodega')
    })

    it('devuelve el string original para roles desconocidos, sin mentir con "Cliente"', () => {
      expect(roleLabel('employee')).toBe('employee')
      expect(roleLabel('picker')).toBe('picker')
    })

    it('cae a Cliente cuando no hay rol', () => {
      expect(roleLabel(null)).toBe('Cliente')
      expect(roleLabel(undefined)).toBe('Cliente')
      expect(roleLabel('   ')).toBe('Cliente')
    })
  })
})
