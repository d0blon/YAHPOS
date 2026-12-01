/**
 * Matriz de acceso del plano 2D (D-02, ratificada por el dueño el 2026-12-01):
 * owner y admin editan; el resto del staff solo lee; customer y anon no ven.
 */
import { canReadFloorPlans, canWriteFloorPlans } from './access'

describe('canReadFloorPlans', () => {
  it.each(['owner', 'admin', 'manager', 'cashier', 'warehouse', 'developer'])('deja leer a %s', (role) => {
    expect(canReadFloorPlans(role)).toBe(true)
  })

  it.each(['customer', '', null, undefined])('no deja leer a %p', (role) => {
    expect(canReadFloorPlans(role)).toBe(false)
  })
})

describe('canWriteFloorPlans', () => {
  it.each(['owner', 'admin', 'developer'])('deja escribir a %s', (role) => {
    expect(canWriteFloorPlans(role)).toBe(true)
  })

  it.each(['manager', 'cashier', 'warehouse', 'customer', '', null, undefined])(
    'no deja escribir a %p (D-02)',
    (role) => {
      expect(canWriteFloorPlans(role)).toBe(false)
    },
  )

  it('normaliza mayúsculas como roleIn', () => {
    expect(canWriteFloorPlans('OWNER')).toBe(true)
    expect(canWriteFloorPlans('Admin')).toBe(true)
    expect(canWriteFloorPlans('MANAGER')).toBe(false)
  })
})
