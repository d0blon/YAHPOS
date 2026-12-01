/**
 * Guardas del helper de contacto público (C-04/C-05 del brief de landing/shop).
 *
 * El caso que motivó el módulo: `569XXXXXXXX`, `tu_numero` y `56912345678`
 * llegaban al DOM publicados como si fueran un canal real.
 */
import {
  CONTACT_PAGE_PATH,
  PLATFORM_CONTACT_EMAIL,
  getContactLink,
  getSupportEmail,
  getSupportWhatsAppNumber,
  getSupportWhatsAppUrl,
  normalizeWhatsAppNumber,
} from '../supportContact';

const ENV_KEYS = ['NEXT_PUBLIC_SUPPORT_WHATSAPP', 'NEXT_PUBLIC_SUPPORT_EMAIL'] as const;
const original: Record<string, string | undefined> = {};
for (const key of ENV_KEYS) original[key] = process.env[key];

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

describe('normalizeWhatsAppNumber', () => {
  it('normaliza los formatos válidos a 569XXXXXXXX (forma que exige wa.me)', () => {
    expect(normalizeWhatsAppNumber('56912345678')).toBe('56912345678');
    expect(normalizeWhatsAppNumber('+56912345678')).toBe('56912345678');
    expect(normalizeWhatsAppNumber('+56 9 8888 7777')).toBe('56988887777');
    expect(normalizeWhatsAppNumber('9 8888 7777')).toBe('56988887777');
  });

  it('rechaza placeholders, vacíos y números que no son celulares chilenos', () => {
    expect(normalizeWhatsAppNumber('569XXXXXXXX')).toBeNull();
    expect(normalizeWhatsAppNumber('tu_numero')).toBeNull();
    expect(normalizeWhatsAppNumber('')).toBeNull();
    expect(normalizeWhatsAppNumber(undefined)).toBeNull();
    expect(normalizeWhatsAppNumber(null)).toBeNull();
    // fijo de Santiago: no es un celular
    expect(normalizeWhatsAppNumber('+56 2 2345 6789')).toBeNull();
  });
});

describe('getSupportWhatsAppUrl', () => {
  it('devuelve null cuando no hay número configurado', () => {
    delete process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP;
    expect(getSupportWhatsAppNumber()).toBeNull();
    expect(getSupportWhatsAppUrl()).toBeNull();
  });

  it('devuelve null cuando la variable trae un placeholder', () => {
    process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP = '569XXXXXXXX';
    expect(getSupportWhatsAppUrl('hola')).toBeNull();
  });

  it('arma la URL con mensaje escapado cuando el número es válido', () => {
    process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP = '+56 9 8888 7777';
    expect(getSupportWhatsAppUrl('Hola! ¿Ventas?')).toBe(
      'https://wa.me/56988887777?text=Hola!%20%C2%BFVentas%3F'
    );
  });
});

describe('getSupportEmail', () => {
  it('cae al buzón publicado en las políticas legales si no hay variable', () => {
    delete process.env.NEXT_PUBLIC_SUPPORT_EMAIL;
    expect(getSupportEmail()).toBe(PLATFORM_CONTACT_EMAIL);
  });

  it('ignora valores con formato inválido', () => {
    process.env.NEXT_PUBLIC_SUPPORT_EMAIL = 'no-es-un-correo';
    expect(getSupportEmail()).toBe(PLATFORM_CONTACT_EMAIL);
  });

  it('usa la variable cuando es un correo válido', () => {
    process.env.NEXT_PUBLIC_SUPPORT_EMAIL = 'soporte@tienda.cl';
    expect(getSupportEmail()).toBe('soporte@tienda.cl');
  });
});

describe('getContactLink', () => {
  it('sin WhatsApp, el CTA cae en /contacto (nunca en un número ficticio)', () => {
    delete process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP;
    const link = getContactLink('hola');
    expect(link).toEqual({ href: CONTACT_PAGE_PATH, external: false, isWhatsApp: false });
    expect(link.href).not.toMatch(/wa\.me/);
  });

  it('con WhatsApp válido, el CTA es externo', () => {
    process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP = '56988887777';
    const link = getContactLink('hola');
    expect(link.external).toBe(true);
    expect(link.isWhatsApp).toBe(true);
    expect(link.href.startsWith('https://wa.me/56988887777')).toBe(true);
  });
});
