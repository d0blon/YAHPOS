/**
 * Flujo de consentimiento: banner → decisión → cookie → bloqueo de scripts.
 *
 * Se mockean `next/link` y `next/script` para que el test sea determinista y no
 * dependa del router ni de la inyección real de tags. El store es de módulo, así
 * que cada caso lo resetea junto con la cookie.
 */

import { fireEvent, render, screen } from '@testing-library/react'
import { ConsentBoundary } from '../ConsentBoundary'
import { ConsentScript } from '../ConsentScript'
import { CookiePreferencesLink } from '../CookiePreferencesLink'
import {
  buildConsentCookie,
  CONSENT_COOKIE_NAME,
  createConsentState,
  readCookieValue,
} from '../consent-cookie'
import { __resetConsentStoreForTests } from '../consent-store'

jest.mock('next/link', () => ({
  __esModule: true,
  default: (props: { href: string; children?: unknown }) =>
    jest
      .requireActual<typeof import('react')>('react')
      .createElement('a', { href: props.href }, props.children as React.ReactNode),
}))

jest.mock('next/script', () => ({
  __esModule: true,
  default: (props: { id?: string; src?: string }) =>
    jest.requireActual<typeof import('react')>('react').createElement('div', {
      'data-testid': 'consent-script',
      'data-src': props.src ?? '',
      'data-id': props.id ?? '',
    }),
}))

function readConsentParams(): URLSearchParams {
  const value = readCookieValue(document.cookie, CONSENT_COOKIE_NAME)
  return new URLSearchParams(value ?? '')
}

function seedConsent(analytics: boolean, marketing: boolean): void {
  document.cookie = buildConsentCookie(createConsentState({ analytics, marketing }), {
    hostname: 'localhost',
  })
}

function renderBoundary(children: React.ReactNode = <CookiePreferencesLink />) {
  return render(<ConsentBoundary>{children}</ConsentBoundary>)
}

beforeEach(() => {
  __resetConsentStoreForTests()
})

describe('CookieBanner', () => {
  it('aparece cuando no hay decisión previa y ofrece las tres salidas', () => {
    renderBoundary()

    expect(screen.getByTestId('cookie-banner')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Aceptar todas' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Rechazar no esenciales' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /configurar/i })).toBeInTheDocument()
  })

  it('no aparece si ya hay una decisión guardada', () => {
    seedConsent(false, false)
    renderBoundary()

    expect(screen.queryByTestId('cookie-banner')).not.toBeInTheDocument()
  })

  it('vuelve a aparecer si la cookie es de una versión anterior', () => {
    document.cookie = `${CONSENT_COOKIE_NAME}=v=99&necessary=1&analytics=1&marketing=1&date=${new Date().toISOString()}; Path=/`

    renderBoundary()

    expect(screen.getByTestId('cookie-banner')).toBeInTheDocument()
  })
})

describe('CookieBanner — acciones', () => {
  it('"Aceptar todas" escribe analítica y marketing en la cookie', () => {
    renderBoundary()

    fireEvent.click(screen.getByRole('button', { name: 'Aceptar todas' }))

    const params = readConsentParams()
    expect(readCookieValue(document.cookie, CONSENT_COOKIE_NAME)).not.toBeNull()
    expect(params.get('v')).toBe('1')
    expect(params.get('analytics')).toBe('1')
    expect(params.get('marketing')).toBe('1')
    expect(params.get('necessary')).toBe('1')
    expect(params.get('date')).toBeTruthy()
    expect(screen.queryByTestId('cookie-banner')).not.toBeInTheDocument()
  })

  it('"Rechazar no esenciales" deja ambas categorías en 0 y guarda la fecha', () => {
    renderBoundary()

    fireEvent.click(screen.getByRole('button', { name: 'Rechazar no esenciales' }))

    const params = readConsentParams()
    expect(params.get('analytics')).toBe('0')
    expect(params.get('marketing')).toBe('0')
    expect(params.get('date')).toBeTruthy()
    expect(screen.queryByTestId('cookie-banner')).not.toBeInTheDocument()
  })
})

describe('Panel de preferencias', () => {
  it('"Configurar" lo abre con todo desmarcado y las necesarias bloqueadas', () => {
    renderBoundary()

    fireEvent.click(screen.getByRole('button', { name: /configurar/i }))

    expect(screen.getByTestId('cookie-preferences-dialog')).toBeInTheDocument()

    const necessary = screen.getByRole('switch', { name: 'Necesarias' })
    expect(necessary).toHaveAttribute('aria-checked', 'true')
    expect(necessary).toBeDisabled()

    expect(screen.getByRole('switch', { name: 'Analítica' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('switch', { name: 'Marketing' })).toHaveAttribute('aria-checked', 'false')
  })

  it('las necesarias no se pueden desactivar', () => {
    renderBoundary()
    fireEvent.click(screen.getByRole('button', { name: /configurar/i }))

    const necessary = screen.getByRole('switch', { name: 'Necesarias' })
    fireEvent.click(necessary)

    expect(necessary).toHaveAttribute('aria-checked', 'true')
  })

  it('guardar persiste solo lo marcado', () => {
    renderBoundary()
    fireEvent.click(screen.getByRole('button', { name: /configurar/i }))

    fireEvent.click(screen.getByRole('switch', { name: 'Analítica' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar preferencias' }))

    const params = readConsentParams()
    expect(params.get('analytics')).toBe('1')
    expect(params.get('marketing')).toBe('0')
    expect(screen.queryByTestId('cookie-preferences-dialog')).not.toBeInTheDocument()
  })

  it('guardar sin tocar nada equivale a rechazar lo opcional', () => {
    renderBoundary()
    fireEvent.click(screen.getByRole('button', { name: /configurar/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar preferencias' }))

    const params = readConsentParams()
    expect(params.get('analytics')).toBe('0')
    expect(params.get('marketing')).toBe('0')
    expect(params.get('date')).toBeTruthy()
  })

  it('el link del footer abre el mismo panel', () => {
    renderBoundary()

    fireEvent.click(screen.getByTestId('cookie-preferences-link'))

    expect(screen.getByTestId('cookie-preferences-dialog')).toBeInTheDocument()
  })
})

describe('ConsentScript', () => {
  it('no monta ningún script no esencial sin consentimiento', () => {
    renderBoundary(
      <ConsentScript category="analytics" id="ga4" src="https://example.test/gtag.js" />
    )

    expect(screen.queryByTestId('consent-script')).not.toBeInTheDocument()
  })

  it('monta el script cuando la categoría está concedida', () => {
    seedConsent(true, false)

    renderBoundary(
      <ConsentScript category="analytics" id="ga4" src="https://example.test/gtag.js" />
    )

    expect(screen.getByTestId('consent-script')).toHaveAttribute(
      'data-src',
      'https://example.test/gtag.js'
    )
  })

  it('respeta cada categoría por separado', () => {
    seedConsent(true, false)

    renderBoundary(
      <>
        <ConsentScript category="analytics" id="ga4" src="https://example.test/ga.js" />
        <ConsentScript category="marketing" id="pixel" src="https://example.test/pixel.js" />
      </>
    )

    const scripts = screen.getAllByTestId('consent-script')
    expect(scripts).toHaveLength(1)
    expect(scripts[0]).toHaveAttribute('data-src', 'https://example.test/ga.js')
  })

  it('deja de montar el script si se revoca el consentimiento', () => {
    seedConsent(true, false)
    renderBoundary(
      <>
        <CookiePreferencesLink />
        <ConsentScript category="analytics" id="ga4" src="https://example.test/gtag.js" />
      </>
    )

    expect(screen.getByTestId('consent-script')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('cookie-preferences-link'))
    fireEvent.click(screen.getByRole('switch', { name: 'Analítica' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar preferencias' }))

    expect(screen.queryByTestId('consent-script')).not.toBeInTheDocument()
  })
})
