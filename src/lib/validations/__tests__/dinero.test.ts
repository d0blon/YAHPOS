/**
 * Montos CLP: todo campo de dinero debe rechazar centavos, NaN y negativos.
 *
 * El peso no tiene subunidad y el SII exige cifras enteras (JA 3257/2009). Estas
 * pruebas son la evidencia de que los bordes de entrada ya no aceptan `1490.9`.
 */
import { productSchema } from '../products';
import { orderSchema } from '../orders';
import { cashMovementSchema, cashSessionCloseSchema, cashSessionOpenSchema, webpayCreateSchema, productPatchSchema } from '../api';
import { dtePayloadSchema, siiEmitSchema } from '../sii';
import {
  MONTO_CAJA_MAXIMO,
  MONTO_CLP_MAXIMO,
  pesos,
  pesosCaja,
  pesosCajaCoercible,
  pesosPositivos,
  tieneMaximoDecimales,
} from '../dinero';

const detalleValido = {
  NmbItem: 'BEBIDA 1.5L',
  QtyItem: 2,
  PrcItem: 990,
  MontoItem: 1980,
};

const dteValido = {
  Encabezado: {
    TipoDTE: 39,
    Folio: 0,
    FchEmis: '2026-11-28',
    RUTRecep: '66666666-6',
    MntTotal: 1980,
  },
  Detalles: [detalleValido],
};

describe('esquemas de pesos (dinero.ts)', () => {
  it('acepta enteros no negativos dentro de MontoType', () => {
    for (const valor of [0, 1, 990, 9_999_999_999]) {
      expect(pesos.safeParse(valor).success).toBe(true);
    }
  });

  it('rechaza centavos, negativos, NaN, Infinity y sobrepasar MontoType', () => {
    for (const valor of [1490.9, 0.01, -1, Number.NaN, Infinity, 10_000_000_000]) {
      expect(pesos.safeParse(valor).success).toBe(false);
    }
  });

  it('pesosPositivos exige al menos 1 peso', () => {
    expect(pesosPositivos.safeParse(0).success).toBe(false);
    expect(pesosPositivos.safeParse(1).success).toBe(true);
  });

  it('tieneMaximoDecimales corta en 6 decimales (Dec6Type)', () => {
    expect(tieneMaximoDecimales(0.5, 6)).toBe(true);
    expect(tieneMaximoDecimales(1.123456, 6)).toBe(true);
    expect(tieneMaximoDecimales(1.1234567, 6)).toBe(false);
  });
});

describe('catálogo y órdenes', () => {
  it('productSchema rechaza un precio con centavos', () => {
    const base = {
      name: 'Producto',
      price: 1490.9,
      stock: 1,
      category: 'Bebidas',
    };
    expect(productSchema.safeParse(base).success).toBe(false);
    expect(productSchema.safeParse({ ...base, price: 1490 }).success).toBe(true);
  });

  it('productPatchSchema rechaza un precio con centavos y acepta entero', () => {
    expect(productPatchSchema.safeParse({ price: 1490.5 }).success).toBe(false);
    expect(productPatchSchema.safeParse({ price: '1490' }).success).toBe(true);
  });

  it('orderSchema rechaza total/subtotal/descuento fraccionarios o negativos', () => {
    const orden = {
      total: 10_000,
      paymentMethod: 'cash',
      items: [{ productId: '550e8400-e29b-41d4-a716-446655440001', quantity: 1, unitPrice: 5000 }],
    };
    expect(orderSchema.safeParse(orden).success).toBe(true);
    for (const total of [10_000.5, -1, Number.NaN]) {
      expect(orderSchema.safeParse({ ...orden, total }).success).toBe(false);
    }
    expect(orderSchema.safeParse({ ...orden, discount: 100.5 }).success).toBe(false);
    expect(orderSchema.safeParse({ ...orden, total: 10_000, discount: 100 }).success).toBe(true);
    expect(
      orderSchema.safeParse({ ...orden, items: [{ ...orden.items[0], unitPrice: 4999.99 }] }).success
    ).toBe(false);
  });
});

describe('caja y pagos', () => {
  it('cashMovementSchema exige monto entero', () => {
    const movimiento = { sessionId: '550e8400-e29b-41d4-a716-446655440000', type: 'OUT', category: 'retiro', cashier: 'Ana' };
    expect(cashMovementSchema.safeParse({ ...movimiento, amount: 5000 }).success).toBe(true);
    expect(cashMovementSchema.safeParse({ ...movimiento, amount: 5000.5 }).success).toBe(false);
    expect(cashMovementSchema.safeParse({ ...movimiento, amount: '5000' }).success).toBe(true);
  });

  it('el cierre de caja rechaza montos con centavos y acepta nulos', () => {
    expect(cashSessionCloseSchema.safeParse({ closing_amount: 12_345.67 }).success).toBe(false);
    expect(cashSessionCloseSchema.safeParse({ closing_amount: 12_345 }).success).toBe(true);
    expect(cashSessionCloseSchema.safeParse({ closing_amount: null }).success).toBe(true);
    expect(cashSessionCloseSchema.safeParse({ total_cash_sales: 100.5 }).success).toBe(false);
  });

  it('webpay exige un monto entero y positivo', () => {
    const pago = { orderId: 'orden-1', returnUrl: 'https://tienda.cl/retorno' };
    expect(webpayCreateSchema.safeParse({ ...pago, amount: 1000 }).success).toBe(true);
    for (const amount of [1000.5, 0, -1000]) {
      expect(webpayCreateSchema.safeParse({ ...pago, amount }).success).toBe(false);
    }
  });
});

describe('techo de caja (int32, ADR-011)', () => {
  // Capacidad de `int32`: lo que aguanta cada columna de montos de `cash_sessions`.
  const TOPE_CAJA = 2_147_483_647;
  const SOBRE_TOPE_CAJA = 2_147_483_648;
  const MENSAJE_TOPE_CAJA = 'El monto de caja no puede superar 2147483647';

  type Resultado = { success: true } | { success: false; error: { issues: readonly { message: string }[] } };

  /** Mensajes del fallo de zod (deben nombrar el tope). Falla el test si el parse no falló. */
  function mensajesDeFallo(resultado: Resultado): string {
    if (resultado.success) throw new Error('se esperaba un fallo de validación');
    return resultado.error.issues.map((issue) => issue.message).join(' | ');
  }

  it('MONTO_CAJA_MAXIMO es la capacidad de un int32 y no supera el techo de producto', () => {
    expect(MONTO_CAJA_MAXIMO).toBe(2 ** 31 - 1);
    expect(MONTO_CAJA_MAXIMO).toBe(TOPE_CAJA);
    expect(MONTO_CAJA_MAXIMO).toBeLessThanOrEqual(MONTO_CLP_MAXIMO);
  });

  it('pesosCaja y pesosCajaCoercible aceptan el tope y rechazan un peso más', () => {
    for (const esquema of [pesosCaja, pesosCajaCoercible]) {
      expect(esquema.safeParse(0).success).toBe(true);
      expect(esquema.safeParse(TOPE_CAJA).success).toBe(true);
      const sobre = esquema.safeParse(SOBRE_TOPE_CAJA);
      expect(sobre.success).toBe(false);
      expect(mensajesDeFallo(sobre)).toContain(MENSAJE_TOPE_CAJA);
    }
    // El borde coerciona strings (el modal puede mandar el monto como texto).
    expect(pesosCajaCoercible.safeParse(String(TOPE_CAJA)).success).toBe(true);
    expect(pesosCajaCoercible.safeParse(String(SOBRE_TOPE_CAJA)).success).toBe(false);
  });

  it('cashMovementSchema.amount no puede superar el techo de la columna', () => {
    const movimiento = {
      sessionId: '550e8400-e29b-41d4-a716-446655440000',
      type: 'OUT',
      category: 'retiro',
      cashier: 'Ana',
    };
    expect(cashMovementSchema.safeParse({ ...movimiento, amount: TOPE_CAJA }).success).toBe(true);
    expect(cashMovementSchema.safeParse({ ...movimiento, amount: String(TOPE_CAJA) }).success).toBe(true);
    const sobre = cashMovementSchema.safeParse({ ...movimiento, amount: SOBRE_TOPE_CAJA });
    expect(sobre.success).toBe(false);
    expect(mensajesDeFallo(sobre)).toContain(MENSAJE_TOPE_CAJA);
  });

  it('la apertura y los 7 montos del cierre aceptan el tope y rechazan uno más', () => {
    expect(
      cashSessionOpenSchema.safeParse({
        terminal_id: '550e8400-e29b-41d4-a716-446655440000',
        opening_amount: TOPE_CAJA,
      }).success
    ).toBe(true);

    const camposDeCaja = [
      'opening_amount',
      'closing_amount',
      'total_cash_sales',
      'total_card_sales',
      'total_transfer_sales',
      'total_incomes',
      'total_expenses',
    ] as const;

    for (const campo of camposDeCaja) {
      expect(cashSessionCloseSchema.safeParse({ [campo]: TOPE_CAJA }).success).toBe(true);
      const sobre = cashSessionCloseSchema.safeParse({ [campo]: SOBRE_TOPE_CAJA });
      expect(sobre.success).toBe(false);
      expect(mensajesDeFallo(sobre)).toContain(MENSAJE_TOPE_CAJA);
    }
  });

  it('el techo de DTE/catálogo no se movió: pesos sigue aceptando 9.999.999.999', () => {
    expect(pesos.safeParse(9_999_999_999).success).toBe(true);
    // La asimetría es deliberada: un monto que el DTE acepta no cabe en caja.
    expect(pesos.safeParse(2_147_483_648).success).toBe(true);
    expect(cashSessionCloseSchema.safeParse({ closing_amount: 2_147_483_648 }).success).toBe(false);
  });
});

describe('borde DTE', () => {
  it('acepta un payload coherente con montos enteros', () => {
    expect(dtePayloadSchema.safeParse(dteValido).success).toBe(true);
  });

  it('rechaza MontoItem con centavos, negativo o NaN', () => {
    for (const MontoItem of [1980.5, -500, Number.NaN]) {
      const payload = { ...dteValido, Detalles: [{ ...detalleValido, MontoItem }] };
      expect(dtePayloadSchema.safeParse(payload).success).toBe(false);
    }
  });

  it('rechaza PrcItem con más de 6 decimales y MontoItem desalineado', () => {
    const demasiadosDecimales = {
      ...dteValido,
      Detalles: [{ ...detalleValido, PrcItem: 1234.5678901234, MontoItem: 2469 }],
    };
    expect(dtePayloadSchema.safeParse(demasiadosDecimales).success).toBe(false);

    const descuadrado = { ...dteValido, Detalles: [{ ...detalleValido, MontoItem: 1500 }] };
    expect(dtePayloadSchema.safeParse(descuadrado).success).toBe(false);
  });

  it('tolera la cuadratura de una línea con descuento propio', () => {
    const conDescuento = {
      ...dteValido,
      Detalles: [{ ...detalleValido, MontoItem: 1800, Descuento: 180 }],
    };
    expect(dtePayloadSchema.safeParse(conDescuento).success).toBe(true);
  });

  it('permite cantidad fraccionaria si el monto cuadra dentro de 1 peso', () => {
    const pesable = {
      ...dteValido,
      Detalles: [{ NmbItem: 'PALTA', QtyItem: 0.5, PrcItem: 3980.5, MontoItem: 1990 }],
    };
    expect(dtePayloadSchema.safeParse(pesable).success).toBe(true);
  });

  it('rechaza el encabezado con MntTotal fraccionario o negativo', () => {
    for (const MntTotal of [1980.5, -1]) {
      const payload = { ...dteValido, Encabezado: { ...dteValido.Encabezado, MntTotal } };
      expect(dtePayloadSchema.safeParse(payload).success).toBe(false);
    }
  });

  it('siiEmitSchema (legacy) exige price y total enteros', () => {
    const body = {
      items: [{ name: 'Producto', price: 1000, quantity: 1 }],
      totals: { total: 1000 },
    };
    expect(siiEmitSchema.safeParse(body).success).toBe(true);
    expect(siiEmitSchema.safeParse({ ...body, items: [{ ...body.items[0], price: 999.9 }] }).success).toBe(false);
    expect(siiEmitSchema.safeParse({ ...body, totals: { total: 1000.4 } }).success).toBe(false);
  });
});
