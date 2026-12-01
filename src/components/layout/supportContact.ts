/**
 * Canales de contacto públicos de la plataforma — fuente única.
 *
 * Origen del cambio: `docs/auditorias/HARDCODES_2026-12-01.md` A-01…A-05 y
 * `docs/diseno/brief-landing-shop.md` §5.1 (C-04, C-05). Antes de este módulo la
 * landing, `/vender` y `/contacto` publicaban `wa.me/tu_numero`,
 * `wa.me/569XXXXXXXX` y `wa.me/56912345678`, y el footer/contacto mostraban
 * teléfonos, direcciones y correos de dominios de terceros.
 *
 * Reglas:
 * 1. Ningún canal se inventa: si `NEXT_PUBLIC_SUPPORT_WHATSAPP` no está
 *    configurado, `whatsapp` es `null` y el CTA no se renderiza como WhatsApp.
 * 2. El correo cae al buzón publicado en las políticas legales vigentes
 *    (`docs/legal/POLITICA_DE_PRIVACIDAD.md`), que es el único canal de la
 *    plataforma con respaldo documental en el repo.
 * 3. `getContactHref()` nunca devuelve un placeholder: usa WhatsApp si existe y
 *    si no deja el CTA en `/contacto`, que es una ruta real. Así ningún botón
 *    queda apuntando a un número ficticio ni a un enlace muerto.
 */

/** Razón social y RUT publicados en `docs/legal/POLITICA_DE_PRIVACIDAD.md`. */
export const PLATFORM_LEGAL_NAME = 'Austral Market SpA'
export const PLATFORM_LEGAL_RUT = '21012281-8'

/** Buzones publicados en las políticas de privacidad y cookies. */
export const PLATFORM_CONTACT_EMAIL = 'contacto@yahpos.com'
export const PLATFORM_PRIVACY_EMAIL = 'privacidad@yahpos.com'

/** Ruta pública de contacto, usada como destino cuando no hay WhatsApp. */
export const CONTACT_PAGE_PATH = '/contacto'

/**
 * Normaliza un número chileno a la forma que exige `wa.me` (`569XXXXXXXX`).
 * Devuelve `null` para cualquier valor que no sea un celular chileno válido,
 * de modo que un placeholder tipo `569XXXXXXXX` nunca llegue al DOM.
 */
export function normalizeWhatsAppNumber(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const compact = raw.replace(/[\s-]/g, '')
  const match = compact.match(/^(?:\+?56)?9(\d{8})$/)
  if (!match) return null
  return `569${match[1]}`
}

/** Número de soporte configurado, o `null` si no hay uno válido. */
export function getSupportWhatsAppNumber(): string | null {
  return normalizeWhatsAppNumber(process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP)
}

/** URL de WhatsApp con mensaje opcional, o `null` si no hay número válido. */
export function getSupportWhatsAppUrl(message?: string): string | null {
  const phone = getSupportWhatsAppNumber()
  if (phone === null) return null
  const url = `https://wa.me/${phone}`
  return message ? `${url}?text=${encodeURIComponent(message)}` : url
}

/** Correo de contacto de la plataforma (nunca vacío: cae al buzón publicado). */
export function getSupportEmail(): string {
  const configured = process.env.NEXT_PUBLIC_SUPPORT_EMAIL
  if (typeof configured === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(configured.trim())) {
    return configured.trim()
  }
  return PLATFORM_CONTACT_EMAIL
}

export interface ContactLink {
  href: string
  /** `true` cuando el destino es externo (WhatsApp): usar `target="_blank"`. */
  external: boolean
  /** `false` cuando el canal es el formulario de `/contacto` y no WhatsApp. */
  isWhatsApp: boolean
}

/**
 * Destino de un CTA de contacto. Preferencia: WhatsApp configurado; si no hay,
 * `/contacto`. Nunca devuelve un placeholder.
 */
export function getContactLink(message?: string): ContactLink {
  const whatsapp = getSupportWhatsAppUrl(message)
  if (whatsapp !== null) {
    return { href: whatsapp, external: true, isWhatsApp: true }
  }
  return { href: CONTACT_PAGE_PATH, external: false, isWhatsApp: false }
}
