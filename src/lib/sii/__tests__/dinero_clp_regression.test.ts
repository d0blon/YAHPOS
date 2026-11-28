/**
 * Regresión de dinero CLP en el motor DTE (hallazgos H-01 y H-02).
 *
 * - `calculateTaxes` ya no es fail-open: una línea sin monto numérico producía
 *   `<MntTotal>NaN</MntTotal>` (`NaN < 0` es false) y una línea negativa se neteaba.
 * - `payloadDesdeVentaPos` exige total y precios enteros: con `1000.567` repartía
 *   `MontoItem` con centavos y declaraba $1.001 sobre $1.000,567 cobrados.
 * - La plantilla de boleta emite `<IVA>0</IVA>` cuando el IVA es 0 (no lo omite).
 */
import { SiiEngine } from '@/lib/sii/engine';
import { payloadDesdeVentaPos, type VentaPos } from '@/lib/sii/payload-pos';
import { generateBoletaXml } from '@/lib/sii/templates/boleta';
import { dtePayloadSchema } from '@/lib/validations/sii';
import type { DteDetail, DtePayload, SiiConfig } from '@/lib/sii/types';

process.env.SII_ENCRYPTION_KEY = 'test-key-32-chars-long-1234567890';

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({})),
}));

interface MotorConCalculo {
  calculateTaxes(payload: DtePayload): void;
}

function calcular(payload: DtePayload): DtePayload {
  const motor = new SiiEngine() as unknown as MotorConCalculo;
  motor.calculateTaxes(payload);
  return payload;
}

const CONFIG: SiiConfig = {
  rutEmisor: '77777777-7',
  razonSocial: 'TIENDA DE PRUEBA',
  giro: 'VENTA AL POR MENOR',
  direccion: 'AV SIEMPRE VIVA 123',
  comuna: 'SANTIAGO',
  ciudad: 'SANTIAGO',
  environment: 'certification',
};

function venta(overrides: Partial<VentaPos> = {}): VentaPos {
  return {
    fecha: '2026-11-28',
    items: [
      { nombre: 'PRODUCTO A', cantidad: 2, precioBruto: 500 },
      { nombre: 'PRODUCTO B', cantidad: 1, precioBruto: 500 },
    ],
    totalBruto: 1000,
    ...overrides,
  };
}

describe('payloadDesdeVentaPos exige montos CLP enteros (H-02)', () => {
  it('rechaza un total pagado con centavos', () => {
    expect(() => payloadDesdeVentaPos(venta({ totalBruto: 1000.567 }))).toThrow(
      /Total pagado no es un monto CLP entero/
    );
  });

  it('rechaza un precio unitario con centavos', () => {
    const conCentavos = venta({
      items: [{ nombre: 'PRODUCTO A', cantidad: 1, precioBruto: 999.9 }],
      totalBruto: 999,
    });
    expect(() => payloadDesdeVentaPos(conCentavos)).toThrow(/Precio inválido en el ítem 1/);
  });

  it('rechaza un total NaN', () => {
    expect(() => payloadDesdeVentaPos(venta({ totalBruto: Number.NaN }))).toThrow(
      /Total pagado no es un monto CLP entero/
    );
  });

  it('con total entero, la suma de MontoItem es exactamente lo cobrado', () => {
    const payload = payloadDesdeVentaPos(venta({ totalBruto: 1001 }));
    const suma = payload.Detalles.reduce((total, detalle) => total + detalle.MontoItem, 0);
    expect(suma).toBe(1001);
    expect(payload.Encabezado.MntTotal).toBe(1001);
    for (const detalle of payload.Detalles) {
      expect(Number.isSafeInteger(detalle.MontoItem)).toBe(true);
      // PrcItem admite hasta 6 decimales (Dec6Type)
      expect(Number(detalle.PrcItem.toFixed(6))).toBe(detalle.PrcItem);
    }
  });

  it('un ítem con cantidad 0 no se emite, pero uno con precio inválido corta la venta', () => {
    const conItemVacio = venta({
      items: [
        { nombre: 'PRODUCTO A', cantidad: 2, precioBruto: 500 },
        { nombre: 'BORRADO', cantidad: 0, precioBruto: 300 },
      ],
      totalBruto: 1000,
    });
    expect(payloadDesdeVentaPos(conItemVacio).Detalles).toHaveLength(1);
    expect(() =>
      payloadDesdeVentaPos(
        venta({
          items: [{ nombre: 'MALO', cantidad: 1, precioBruto: 100.5 }],
          totalBruto: 100,
        })
      )
    ).toThrow(/Precio inválido/);
  });

  it('el payload que arma el POS pasa el borde DTE sin cambios', () => {
    const payload = payloadDesdeVentaPos(venta({ totalBruto: 1001 }));
    const parsed = dtePayloadSchema.safeParse(payload);
    expect(parsed.error?.issues ?? []).toEqual([]);
    expect(parsed.success).toBe(true);
  });
});

describe('calculateTaxes rechaza montos no finitos o negativos (H-01)', () => {
  it('lanza si una línea no trae MontoItem ni QtyItem/PrcItem (antes firmaba NaN)', () => {
    const payload: DtePayload = {
      Encabezado: { TipoDTE: 39, Folio: 1, FchEmis: '2026-11-28', MntTotal: 0 },
      Detalles: [{ NmbItem: 'SIN MONTOS' } as unknown as DteDetail],
    };
    expect(() => calcular(payload)).toThrow(/monto no numérico/);
  });

  it('lanza si una línea trae MontoItem negativo (antes lo neteaba)', () => {
    const payload: DtePayload = {
      Encabezado: { TipoDTE: 39, Folio: 1, FchEmis: '2026-11-28', MntTotal: 0 },
      Detalles: [
        { NmbItem: 'PRODUCTO', QtyItem: 1, PrcItem: 1000, MontoItem: 1000 },
        { NmbItem: 'DESCUENTO MANUAL', QtyItem: 1, PrcItem: -500, MontoItem: -500 },
      ],
    };
    expect(() => calcular(payload)).toThrow(/MontoItem negativo/);
  });

  it('lanza si el total directo (sin detalles) no es numérico', () => {
    const payload: DtePayload = {
      Encabezado: { TipoDTE: 33, Folio: 1, FchEmis: '2026-11-28', MntTotal: Number.NaN },
      Detalles: [],
    };
    expect(() => calcular(payload)).toThrow(/MntTotal no numérico/);
  });

  it('el desglose siempre cuadra: neto + IVA + exento === total', () => {
    for (const bruto of [1, 2, 3, 19, 100, 999, 1000, 12345, 999_999, 10_000_000]) {
      const payload: DtePayload = {
        Encabezado: { TipoDTE: 39, Folio: 1, FchEmis: '2026-11-28', MntTotal: 0 },
        Detalles: [{ NmbItem: 'PRODUCTO', QtyItem: 1, PrcItem: bruto, MontoItem: bruto }],
      };
      calcular(payload);
      const { MntNeto, IVA, MntExe, MntTotal } = payload.Encabezado;
      expect((MntNeto ?? 0) + (IVA ?? 0) + (MntExe ?? 0)).toBe(MntTotal);
      expect(Number.isSafeInteger(MntTotal)).toBe(true);
    }
  });

  it('con detalles fraccionarios redondea el total a peso entero', () => {
    const payload: DtePayload = {
      Encabezado: { TipoDTE: 39, Folio: 1, FchEmis: '2026-11-28', MntTotal: 0 },
      Detalles: [{ NmbItem: 'PESABLE', QtyItem: 3, PrcItem: 1579.5, MontoItem: 4738.5 }],
    };
    calcular(payload);
    expect(payload.Encabezado.MntTotal).toBe(4739);
    expect(payload.Encabezado.MntNeto).toBe(3982);
    expect(payload.Encabezado.IVA).toBe(757);
  });
});

describe('plantilla de boleta no firma montos inválidos (H-01)', () => {
  function payloadBoleta(parcial: Partial<DtePayload['Encabezado']>): DtePayload {
    return {
      Encabezado: { TipoDTE: 39, Folio: 1, FchEmis: '2026-11-28', MntTotal: 1190, ...parcial },
      Detalles: [{ NmbItem: 'PRODUCTO', QtyItem: 1, PrcItem: 1190, MontoItem: 1190 }],
    };
  }

  it('emite <IVA>0</IVA> cuando el IVA vale 0 (boleta de $1)', () => {
    const payload = calcular({
      Encabezado: { TipoDTE: 39, Folio: 1, FchEmis: '2026-11-28', MntTotal: 1 },
      Detalles: [{ NmbItem: 'PRODUCTO', QtyItem: 1, PrcItem: 1, MontoItem: 1 }],
    });
    expect(payload.Encabezado).toMatchObject({ MntNeto: 1, IVA: 0, MntTotal: 1 });
    const xml = generateBoletaXml(payload, CONFIG);
    expect(xml).toContain('<MntNeto>1</MntNeto>');
    expect(xml).toContain('<IVA>0</IVA>');
    expect(xml).toContain('<MntTotal>1</MntTotal>');
  });

  it('no emite MntNeto/MntExe/IVA cuando vienen undefined (boleta exenta)', () => {
    const xml = generateBoletaXml(
      payloadBoleta({ MntTotal: 5000, MntExe: 5000, MntNeto: undefined, IVA: undefined }),
      CONFIG
    );
    expect(xml).not.toContain('<MntNeto>');
    expect(xml).not.toContain('<IVA>');
    expect(xml).toContain('<MntExe>5000</MntExe>');
  });

  it('lanza si MntTotal no es un entero seguro (nunca <MntTotal>NaN</MntTotal>)', () => {
    const conNaN = payloadBoleta({ MntTotal: Number.NaN });
    expect(() => generateBoletaXml(conNaN, CONFIG)).toThrow(/MntTotal inválido/);
  });
});
