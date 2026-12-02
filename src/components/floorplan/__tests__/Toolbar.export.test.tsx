/**
 * Toolbar: el botón "Exportar PDF" vive junto al PNG, comparte estilo y estado de
 * carga, y el export sigue disponible en solo lectura (decisión D-05).
 */
import { fireEvent, render, screen } from '@testing-library/react'

import { Toolbar } from '../Toolbar'

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))

const baseProps = {
  planName: 'Plano sala principal',
  branchName: 'Sucursal Ñuñoa',
  planStatus: 'draft' as const,
  zoom: 1,
  dirty: false,
  saving: 'idle' as const,
  publishing: false,
  canEdit: true,
  hasSelection: false,
  onSave: jest.fn(),
  onPublish: jest.fn(),
  onExport: jest.fn(),
  onExportPdf: jest.fn(),
  onRotate: jest.fn(),
  onDelete: jest.fn(),
  onFit: jest.fn(),
  onZoomIn: jest.fn(),
  onZoomOut: jest.fn(),
}

function exportButtons() {
  return {
    png: screen.getByRole('button', { name: /exportar png/i }),
    pdf: screen.getByRole('button', { name: /exportar pdf/i }),
  }
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('Toolbar · exportar PDF', () => {
  it('muestra "Exportar PDF" inmediatamente después de "Exportar PNG"', () => {
    render(<Toolbar {...baseProps} />)

    const { png, pdf } = exportButtons()
    expect(pdf.previousElementSibling).toBe(png)
    expect(pdf).toHaveAttribute('title', expect.stringMatching(/PDF/i))
  })

  it('dispara la exportación al hacer click', () => {
    render(<Toolbar {...baseProps} />)

    fireEvent.click(exportButtons().pdf)

    expect(baseProps.onExportPdf).toHaveBeenCalledTimes(1)
    expect(baseProps.onExport).not.toHaveBeenCalled()
  })

  it('se deshabilita mientras genera y bloquea también el PNG', () => {
    const { rerender } = render(<Toolbar {...baseProps} />)
    expect(exportButtons().pdf).toBeEnabled()

    rerender(<Toolbar {...baseProps} exportingPdf />)

    const { png, pdf } = exportButtons()
    expect(pdf).toBeDisabled()
    expect(png).toBeDisabled()
  })

  it('permite exportar en solo lectura, pero no editar', () => {
    render(<Toolbar {...baseProps} canEdit={false} />)

    const { png, pdf } = exportButtons()
    expect(pdf).toBeEnabled()
    expect(png).toBeEnabled()
    // Las acciones que mutan el layout siguen gateadas.
    expect(screen.getByRole('button', { name: /guardar/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /rotar 90/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /eliminar/i })).toBeDisabled()
  })
})
