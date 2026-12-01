import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ManagerPinModal } from '@/components/pos/ManagerPinModal'
import { PosSettingsModal } from '@/components/pos/PosSettingsModal'
import { isMissingRpc, isValidSupervisorPinFormat } from '@/components/pos/supervisorPin'

const mockRpc = jest.fn()
const mockLogEvent = jest.fn()
const mockUpdateSettings = jest.fn(async () => {})

jest.mock('@/lib/supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => mockRpc(...args) },
}))

jest.mock('@/stores/posStore', () => ({
  usePosStore: () => ({
    logEvent: mockLogEvent,
    updateSettings: mockUpdateSettings,
    settings: {
      blindClosureEnabled: true,
      pinRequiredForDelete: true,
      loyaltyEnabled: true,
      loyalty: { accumulationRate: 0.01, redemptionRate: 1, redemptionMultiple: 100 },
      junaebEnabled: false,
      pluxeEnabled: false,
      edenredEnabled: false,
      region: 'REGIONES',
      maxSeals: 2,
      siiModel: 'SII_ALWAYS',
      siiEmission: 'always',
    },
  }),
}))

const mockHardwareState = {
  printer: { connected: false, name: null, vendorId: null, productId: null },
  scanner: { connected: false, name: null },
  webusbAvailable: false,
  bluetoothAvailable: false,
  connectPrinter: jest.fn(),
  disconnectPrinter: jest.fn(),
  openCashDrawer: jest.fn(),
  connectScanner: jest.fn(),
  disconnectScanner: jest.fn(),
}

jest.mock('@/lib/hardware/hardwareStore', () => ({
  useHardwareStore: (selector: (state: typeof mockHardwareState) => unknown) => selector(mockHardwareState),
}))

jest.mock('sonner', () => ({
  toast: { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() },
}))

const toast = jest.requireMock<{ toast: { success: jest.Mock; error: jest.Mock } }>('sonner').toast

const RPC = {
  verify: 'verify_store_supervisor_pin',
  set: 'set_store_supervisor_pin',
  has: 'store_has_supervisor_pin',
} as const

type RpcResult = { data: unknown; error: { code?: string; message?: string } | null }

const mockRpcAs = (handler: (fn: string, args?: Record<string, unknown>) => RpcResult) => {
  mockRpc.mockImplementation(async (fn: string, args?: Record<string, unknown>) => handler(fn, args))
}

const typePin = (pin: string) => {
  for (const digit of pin.split('')) {
    fireEvent.click(screen.getByRole('button', { name: digit }))
  }
}

const submitPin = () => fireEvent.click(screen.getByRole('button', { name: 'Verificar PIN' }))

const openPinForm = () => {
  fireEvent.click(screen.getByText('Cambiar PIN Maestro'))
  return screen.getByPlaceholderText('4 a 8 dígitos')
}

const auditDetails = () => mockLogEvent.mock.calls.map(call => String(call[0]?.details)).join(' | ')

beforeEach(() => {
  mockRpc.mockReset()
  mockLogEvent.mockClear()
  mockUpdateSettings.mockClear()
  toast.success.mockClear()
  toast.error.mockClear()
})

describe('supervisorPin helpers (A-05 / migración 048)', () => {
  it('acepta solo 4 a 8 dígitos', () => {
    expect(isValidSupervisorPinFormat('1234')).toBe(true)
    expect(isValidSupervisorPinFormat('12345678')).toBe(true)
    expect(isValidSupervisorPinFormat('123')).toBe(false)
    expect(isValidSupervisorPinFormat('123456789')).toBe(false)
    expect(isValidSupervisorPinFormat('12a4')).toBe(false)
    expect(isValidSupervisorPinFormat('')).toBe(false)
  })

  it('reconoce la RPC inexistente (048 sin aplicar) como no disponible', () => {
    expect(isMissingRpc({ code: 'PGRST202', message: 'Could not find the function' })).toBe(true)
    expect(isMissingRpc({ code: '42883', message: 'function does not exist' })).toBe(true)
    expect(isMissingRpc({ code: '42501', message: 'prohibido' })).toBe(false)
    expect(isMissingRpc(null)).toBe(false)
  })
})

describe('ManagerPinModal delega la validación en la RPC', () => {
  it('no autoriza cuando la RPC responde false y no filtra el PIN a la auditoría', async () => {
    const onSuccess = jest.fn()
    mockRpcAs((fn, args) => {
      if (fn === RPC.has) return { data: true, error: null }
      if (fn === RPC.verify) {
        expect(args).toEqual({ p_pin: '1234' })
        return { data: false, error: null }
      }
      throw new Error(`RPC inesperada: ${fn}`)
    })

    render(<ManagerPinModal isOpen onClose={jest.fn()} onSuccess={onSuccess} actionDisplayName="Anular venta" />)
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith(RPC.has))

    typePin('1234')
    submitPin()

    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith(RPC.verify, { p_pin: '1234' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('PIN de Supervisor incorrecto'))

    expect(onSuccess).not.toHaveBeenCalled()
    expect(auditDetails()).toContain('Fallo de PIN')
    expect(auditDetails()).not.toContain('1234')
  })

  it('autoriza solo cuando la RPC confirma el PIN', async () => {
    const onSuccess = jest.fn()
    mockRpcAs((fn) => {
      if (fn === RPC.has) return { data: true, error: null }
      if (fn === RPC.verify) return { data: true, error: null }
      throw new Error(`RPC inesperada: ${fn}`)
    })

    render(<ManagerPinModal isOpen onClose={jest.fn()} onSuccess={onSuccess} actionDisplayName="Anular venta" />)
    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith(RPC.has))

    typePin('987654')
    submitPin()

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
    expect(mockRpc).toHaveBeenCalledWith(RPC.verify, { p_pin: '987654' })
    expect(mockLogEvent).toHaveBeenCalledWith({ type: 'AUTH_SUCCESS', details: 'Autorización exitosa para: Anular venta' })
  })

  it('falla cerrado si la RPC todavía no existe en la base', async () => {
    const onSuccess = jest.fn()
    mockRpcAs((fn) => {
      if (fn === RPC.has) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }
      if (fn === RPC.verify) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }
      throw new Error(`RPC inesperada: ${fn}`)
    })

    render(<ManagerPinModal isOpen onClose={jest.fn()} onSuccess={onSuccess} actionDisplayName="Anular venta" />)

    await waitFor(() => expect(screen.getByText(/no tiene un PIN de supervisor configurado/i)).toBeInTheDocument())

    typePin('1234')
    submitPin()

    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith(RPC.verify, { p_pin: '1234' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/No se pudo verificar el PIN/i)
    expect(onSuccess).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('PIN de supervisor no disponible')
  })

  it('falla cerrado cuando la base rechaza por rol (42501)', async () => {
    const onSuccess = jest.fn()
    mockRpcAs((fn) => {
      if (fn === RPC.has) return { data: true, error: null }
      if (fn === RPC.verify) return { data: null, error: { code: '42501', message: 'prohibido' } }
      throw new Error(`RPC inesperada: ${fn}`)
    })

    render(<ManagerPinModal isOpen onClose={jest.fn()} onSuccess={onSuccess} actionDisplayName="Anular venta" />)

    typePin('1234')
    submitPin()

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('PIN de Supervisor incorrecto'))
    expect(onSuccess).not.toHaveBeenCalled()
  })

  it('no consulta la base con un PIN demasiado corto', async () => {
    const onSuccess = jest.fn()
    mockRpcAs((fn) => {
      if (fn === RPC.has) return { data: true, error: null }
      throw new Error(`RPC inesperada: ${fn}`)
    })

    render(<ManagerPinModal isOpen onClose={jest.fn()} onSuccess={onSuccess} actionDisplayName="Anular venta" />)

    typePin('12')
    submitPin()

    expect(await screen.findByRole('alert')).toHaveTextContent(/entre 4 y 8 dígitos/i)
    expect(mockRpc).not.toHaveBeenCalledWith(RPC.verify, expect.anything())
    expect(onSuccess).not.toHaveBeenCalled()
  })
})

describe('PosSettingsModal guarda el PIN por RPC y nunca en stores.config', () => {
  it('envía el PIN a set_store_supervisor_pin sin tocar updateSettings', async () => {
    mockRpcAs((fn, args) => {
      if (fn === RPC.set) {
        expect(args).toEqual({ p_pin: '1234' })
        return { data: true, error: null }
      }
      throw new Error(`RPC inesperada: ${fn}`)
    })

    render(<PosSettingsModal isOpen onClose={jest.fn()} />)
    const input = openPinForm()
    fireEvent.change(input, { target: { value: '1234' } })
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }))

    await waitFor(() => expect(mockRpc).toHaveBeenCalledWith(RPC.set, { p_pin: '1234' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('PIN de Supervisor actualizado'))
    expect(mockUpdateSettings).not.toHaveBeenCalled()
  })

  it('recorta a 8 dígitos y no permite guardar con menos de 4', () => {
    render(<PosSettingsModal isOpen onClose={jest.fn()} />)
    const input = openPinForm()
    const saveButton = screen.getByRole('button', { name: /guardar/i })

    fireEvent.change(input, { target: { value: '123' } })
    expect(saveButton).toBeDisabled()

    fireEvent.change(input, { target: { value: '123456789' } })
    expect(input).toHaveValue('12345678')
    expect(saveButton).toBeEnabled()
  })

  it('muestra error genérico y no persiste nada si la RPC rechaza', async () => {
    mockRpcAs((fn) => {
      if (fn === RPC.set) return { data: null, error: { code: '42501', message: 'prohibido' } }
      throw new Error(`RPC inesperada: ${fn}`)
    })

    render(<PosSettingsModal isOpen onClose={jest.fn()} />)
    const input = openPinForm()
    fireEvent.change(input, { target: { value: '1234' } })
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }))

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('No tenés permisos para cambiar el PIN de supervisor'),
    )
    expect(mockUpdateSettings).not.toHaveBeenCalled()
  })

  it('avisa cuando la RPC no está disponible (048 sin aplicar)', async () => {
    mockRpcAs((fn) => {
      if (fn === RPC.set) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }
      throw new Error(`RPC inesperada: ${fn}`)
    })

    render(<PosSettingsModal isOpen onClose={jest.fn()} />)
    const input = openPinForm()
    fireEvent.change(input, { target: { value: '1234' } })
    fireEvent.click(screen.getByRole('button', { name: /guardar/i }))

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('No se pudo guardar el PIN: la verificación segura no está disponible'),
    )
    expect(mockUpdateSettings).not.toHaveBeenCalled()
  })
})
