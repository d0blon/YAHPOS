/**
 * Certificación — generación de XML y cálculo de totales.
 *
 * Valida la forma del DTE de cada tipo soportado (33, 39, 41, 52, 56, 61) contra las
 * reglas de los esquemas del SII, la aritmética de IVA/totales, las referencias de las
 * notas y el escapado de texto. El timbre de estos casos es el de modo prueba: la firma
 * real y su verificación criptográfica viven en `certificacion_firma_timbre.test.ts`.
 *
 * @jest-environment node
 */
import { SiiEngine } from '@/lib/sii/engine';
import { SiiTedGenerator } from '@/lib/sii/ted';
import { generateBoletaXml } from '@/lib/sii/templates/boleta';
import { generateFacturaXml } from '@/lib/sii/templates/factura';
import { generateFacturaExentaXml } from '@/lib/sii/templates/factura_exenta';
import { generateNotaCreditoXml } from '@/lib/sii/templates/nota_credito';
import { generateNotaDebitoXml } from '@/lib/sii/templates/nota_debito';
import { generateGuiaXml } from '@/lib/sii/templates/guia_despacho';
import type { DtePayload, SiiConfig } from '@/lib/sii/types';
import { exigirDteValido } from '@/lib/sii/certificacion/asercciones';
import { validarDte } from '@/lib/sii/certificacion/validacion-estructura';
import {
  CONFIG_EMISOR,
  cafVigente,
  payloadBoleta,
  payloadBoletaExenta,
  payloadBoletaMixta,
  payloadFactura,
  payloadFacturaExenta,
  payloadGuia,
  payloadNotaCredito,
  payloadNotaDebito,
} from '@/lib/sii/certificacion/fixtures';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn(() => ({})) }));

type MotorConCalculo = { calculateTaxes(payload: DtePayload): void };

/** Corre el cálculo de impuestos del motor (privado a propósito: es la regla que se certifica). */
function calcularImpuestos(payload: DtePayload): DtePayload {
  const motor = new SiiEngine() as unknown as MotorConCalculo;
  motor.calculateTaxes(payload);
  return payload;
}

function conFolio(payload: DtePayload, folio: number): DtePayload {
  payload.Encabezado.Folio = folio;
  return payload;
}

type Generador = (payload: DtePayload, config: SiiConfig, tedXml?: string) => string;

interface CasoXml {
  id: string;
  tipo: number;
  generar: Generador;
  payload: () => DtePayload;
  lineas: number;
  neto?: number;
  iva?: number;
  exento?: number;
  total: number;
}

const CASOS: CasoXml[] = [
  { id: 'F33_AFECTA', tipo: 33, generar: generateFacturaXml, payload: payloadFactura, lineas: 2, neto: 60151, iva: 11429, total: 71580 },
  { id: 'F34_EXENTA', tipo: 34, generar: generateFacturaExentaXml, payload: payloadFacturaExenta, lineas: 2, exento: 23800, total: 23800 },
  { id: 'B39_AFECTA', tipo: 39, generar: generateBoletaXml, payload: payloadBoleta, lineas: 3, neto: 15513, iva: 2947, total: 18460 },
  { id: 'B39_MIXTA', tipo: 39, generar: generateBoletaXml, payload: payloadBoletaMixta, lineas: 2, neto: 10000, iva: 1900, exento: 5000, total: 16900 },
  { id: 'B41_EXENTA', tipo: 41, generar: generateBoletaXml, payload: payloadBoletaExenta, lineas: 1, exento: 35000, total: 35000 },
  { id: 'G52_DESPACHO', tipo: 52, generar: generateGuiaXml, payload: payloadGuia, lineas: 1, neto: 30000, iva: 5700, total: 35700 },
  { id: 'ND56', tipo: 56, generar: generateNotaDebitoXml, payload: payloadNotaDebito, lineas: 1, neto: 5000, iva: 950, total: 5950 },
  { id: 'NC61', tipo: 61, generar: generateNotaCreditoXml, payload: payloadNotaCredito, lineas: 2, neto: 60151, iva: 11429, total: 71580 },
];

async function construirXml(caso: CasoXml, folio = 1): Promise<string> {
  const payload = conFolio(calcularImpuestos(caso.payload()), folio);
  // El motor copia el RUT del emisor al encabezado antes de timbrar; se replica aquí.
  payload.Encabezado.RUTEmisor = CONFIG_EMISOR.rutEmisor;
  const ted = await SiiTedGenerator.generateTed(payload, cafVigente(caso.tipo), true);
  return caso.generar(payload, CONFIG_EMISOR, ted);
}

function casoPorId(id: string): CasoXml {
  const caso = CASOS.find((c) => c.id === id);
  if (!caso) throw new Error(`Caso ${id} no existe en la tabla de la suite`);
  return caso;
}

describe('XML por tipo de documento', () => {
  it.each(CASOS)('$id genera un DTE que cumple el esquema y cuadra totales', async (caso) => {
    const xml = await construirXml(caso);
    exigirDteValido(
      caso.id,
      xml,
      { tipoEsperado: caso.tipo, folioEsperado: 1, montoTotalEsperado: caso.total },
      caso.payload(),
    );

    expect(xml).toContain(`<TipoDTE>${caso.tipo}</TipoDTE>`);
    expect(xml).toContain(`<Documento ID="F1T${caso.tipo}">`);
    expect(xml.match(/<Detalle>/g) ?? []).toHaveLength(caso.lineas);
    expect(xml).toContain(`<MntTotal>${caso.total}</MntTotal>`);
    if (caso.neto !== undefined) expect(xml).toContain(`<MntNeto>${caso.neto}</MntNeto>`);
    if (caso.iva !== undefined) expect(xml).toContain(`<IVA>${caso.iva}</IVA>`);
    if (caso.exento !== undefined) expect(xml).toContain(`<MntExe>${caso.exento}</MntExe>`);
    expect(xml).toContain('<TED version="1.0">');
  });

  it('la boleta exenta 41 no declara neto ni IVA', async () => {
    const xml = await construirXml(casoPorId('B41_EXENTA'));
    expect(xml).not.toContain('<MntNeto>');
    expect(xml).not.toContain('<IVA>');
    expect(xml).toContain('<MntExe>35000</MntExe>');
  });

  it('la factura 33 declara Acteco (obligatorio en DTE_v10.xsd)', async () => {
    const xml = await construirXml(casoPorId('F33_AFECTA'));
    expect(xml).toContain(`<Acteco>${CONFIG_EMISOR.acteco}</Acteco>`);
  });

  it('la guía 52 declara TipoDespacho e IndTraslado en el IdDoc', async () => {
    const xml = await construirXml(casoPorId('G52_DESPACHO'));
    expect(xml).toContain('<TipoDespacho>2</TipoDespacho>');
    expect(xml).toContain('<IndTraslado>1</IndTraslado>');
  });

  it('la boleta declara IndServicio (obligatorio en el IdDoc de 39/41)', async () => {
    const xml = await construirXml(casoPorId('B39_AFECTA'));
    expect(xml).toContain('<IndServicio>3</IndServicio>');
  });

  it('rechaza la factura sin Acteco: el XML no pasaría el esquema', () => {
    const config: SiiConfig = { ...CONFIG_EMISOR, acteco: undefined };
    const payload = conFolio(calcularImpuestos(payloadFactura()), 7);
    const xml = generateFacturaXml(payload, config);
    const problemas = validarDte(xml, { firmado: false });
    expect(problemas.join('\n')).toMatch(/<Acteco> es obligatorio para el tipo 33/);
  });
});

describe('cálculo de totales, IVA y redondeo', () => {
  it('IVA sobre el total afecto, no por línea (regla del SII)', () => {
    const payload = calcularImpuestos(payloadBoleta());
    // 18.460 bruto → neto 15.513, IVA 2.947 (2.947,47 redondeado a 2.947 por IVA = bruto - neto)
    expect(payload.Encabezado).toMatchObject({ MntNeto: 15513, IVA: 2947, MntTotal: 18460, TasaIVA: 19 });
  });

  it('separa ítems afectos y exentos sin cruzar montos', () => {
    const payload = calcularImpuestos(payloadBoletaMixta());
    expect(payload.Encabezado).toMatchObject({
      MntNeto: 10000,
      IVA: 1900,
      MntExe: 5000,
      MntTotal: 16900,
    });
  });

  it('boleta exenta 41: todo el monto a MntExe, sin neto ni IVA', () => {
    const payload = calcularImpuestos(payloadBoletaExenta());
    expect(payload.Encabezado).toMatchObject({ MntExe: 35000, MntTotal: 35000 });
    expect(payload.Encabezado.MntNeto).toBeUndefined();
    expect(payload.Encabezado.IVA).toBeUndefined();
  });

  it('redondea montos decimales a peso entero', () => {
    const payload: DtePayload = {
      Encabezado: { TipoDTE: 39, Folio: 3, FchEmis: '2026-11-20', MntTotal: 0, TasaIVA: 19, RUTRecep: '66666666-6' },
      Detalles: [{ NmbItem: 'ITEM CON PRECIO DECIMAL', QtyItem: 3, PrcItem: 1579.5, MontoItem: 4738.5 }],
    };
    const calculado = calcularImpuestos(payload);
    expect(calculado.Encabezado.MntTotal).toBe(4739);
    expect(calculado.Encabezado.MntNeto).toBe(3982);
    expect(calculado.Encabezado.IVA).toBe(757);
  });

  it('sin detalles, calcula neto e IVA desde MntTotal (emisión directa por montos)', () => {
    const payload: DtePayload = {
      Encabezado: { TipoDTE: 33, Folio: 9, FchEmis: '2026-11-20', MntTotal: 11900, TasaIVA: 19, RUTRecep: '77777777-7' },
      Detalles: [],
    };
    const calculado = calcularImpuestos(payload);
    expect(calculado.Encabezado).toMatchObject({ MntNeto: 10000, IVA: 1900, MntTotal: 11900 });
  });

  it('rechaza una línea negativa en vez de netearla contra las positivas', () => {
    const payload: DtePayload = {
      Encabezado: { TipoDTE: 39, Folio: 1, FchEmis: '2026-11-20', MntTotal: -1000, TasaIVA: 19 },
      Detalles: [{ NmbItem: 'ITEM', QtyItem: 1, PrcItem: -1000, MontoItem: -1000 }],
    };
    // `calculateTaxes` corta antes de calcular. Antes dejaba pasar el negativo y el
    // guard de `emitirDocumento` lo bloqueaba al final; una línea `-500` mezclada con
    // positivas se neteaba y el DTE declaraba una base menor sin que nadie lo notara.
    expect(() => calcularImpuestos(payload)).toThrow(/MontoItem negativo/);
  });
});

describe('referencias de notas de crédito y débito', () => {
  it('la nota de crédito referencia la factura con NroLinRef, CodRef y razón', async () => {
    const xml = await construirXml(casoPorId('NC61'));
    expect(xml).toMatch(
      /<Referencia>\s*<NroLinRef>1<\/NroLinRef>\s*<TpoDocRef>33<\/TpoDocRef>\s*<FolioRef>100<\/FolioRef>\s*<FchRef>2026-11-20<\/FchRef>\s*<CodRef>1<\/CodRef>\s*<RazonRef>ANULA FACTURA POR ERROR DE DIGITACION<\/RazonRef>\s*<\/Referencia>/,
    );
  });

  it('la nota de débito referencia la boleta con el código de ajuste', async () => {
    const xml = await construirXml(casoPorId('ND56'));
    expect(xml).toContain('<TpoDocRef>39</TpoDocRef>');
    expect(xml).toContain('<FolioRef>25</FolioRef>');
    expect(xml).toContain('<CodRef>3</CodRef>');
  });

  it('varias referencias se numeran 1..n en el orden recibido', async () => {
    const payload = payloadNotaCredito();
    payload.Encabezado.Referencias = [
      { TpoDocRef: 33, FolioRef: 100, FchRef: '2026-11-20', CodRef: 1, RazonRef: 'ANULA FACTURA' },
      { TpoDocRef: 39, FolioRef: 25, FchRef: '2026-11-18', CodRef: 2, RazonRef: 'CORRIGE GIRO' },
    ];
    const calculado = conFolio(calcularImpuestos(payload), 4);
    const xml = generateNotaCreditoXml(calculado, CONFIG_EMISOR);
    const numeros = [...xml.matchAll(/<NroLinRef>([^<]+)<\/NroLinRef>/g)].map((m) => m[1]);
    expect(numeros).toEqual(['1', '2']);
    expect(xml).toContain('<RazonRef>CORRIGE GIRO</RazonRef>');
  });

  // La plantilla de boleta numeraba `NroLinRef = referencias.length / 2 + 1` (1.5 en la
  // segunda referencia) y emitía CodRef/RazonRef dentro de <IdDoc>. Ambos defectos están
  // corregidos, así que la prueba vuelve a ser una aserción normal: si el numerado se
  // rompe otra vez, la suite debe caer en rojo, no quedar tapada por un `test.failing`.
  it('la boleta numera sus referencias 1..n como enteros', () => {
    const payload = payloadBoleta();
    payload.Encabezado.Referencias = [
      { TpoDocRef: 39, FolioRef: 10, FchRef: '2026-11-19', RazonRef: 'REFERENCIA UNO' },
      { TpoDocRef: 39, FolioRef: 11, FchRef: '2026-11-19', RazonRef: 'REFERENCIA DOS' },
    ];
    const xml = generateBoletaXml(conFolio(calcularImpuestos(payload), 5), CONFIG_EMISOR);
    const numeros = [...xml.matchAll(/<NroLinRef>([^<]+)<\/NroLinRef>/g)].map((m) => m[1]);
    expect(numeros).toEqual(['1', '2']);
  });
});

describe('escapado y límites de caracteres', () => {
  it('escapa &, < y > en nombres de ítem y razón social', async () => {
    const payload = payloadFactura();
    payload.Detalles[0].NmbItem = 'SERVICIO MANTENCION A&B <URGENTE>';
    payload.Encabezado.RznSocRecep = 'INVERSIONES A&B LTDA';
    const calculado = conFolio(calcularImpuestos(payload), 2);
    calculado.Encabezado.RUTEmisor = CONFIG_EMISOR.rutEmisor;
    const ted = await SiiTedGenerator.generateTed(calculado, cafVigente(33), true);
    const xml = generateFacturaXml(calculado, CONFIG_EMISOR, ted);
    expect(xml).toContain('SERVICIO MANTENCION A&amp;B &lt;URGENTE&gt;');
    expect(xml).toContain('INVERSIONES A&amp;B LTDA');
    expect(xml).not.toMatch(/A&B/);
    exigirDteValido('ESCAPADO', xml, { tipoEsperado: 33, folioEsperado: 2 }, calculado);
  });

  it('trunca NmbItem a 80 caracteres sin cortar entidades', async () => {
    const payload = payloadBoleta();
    payload.Detalles[0].NmbItem = 'X'.repeat(120);
    const xml = generateBoletaXml(conFolio(calcularImpuestos(payload), 6), CONFIG_EMISOR);
    const nombres = [...xml.matchAll(/<NmbItem>([^<]*)<\/NmbItem>/g)].map((m) => m[1]);
    expect(nombres[0]).toHaveLength(80);
  });

  it('trunca RznSocRecep a 40 caracteres (límite del esquema)', async () => {
    const payload = payloadFactura();
    payload.Encabezado.RznSocRecep = 'EMPRESA CON UN NOMBRE EXTREMADAMENTE LARGO PARA EL ESQUEMA';
    const xml = generateFacturaXml(conFolio(calcularImpuestos(payload), 8), CONFIG_EMISOR);
    const razon = /<RznSocRecep>([^<]*)<\/RznSocRecep>/.exec(xml)?.[1] ?? '';
    expect(razon).toHaveLength(40);
  });
});

describe('validarDte: contenido de <Referencia>', () => {
  /** Problemas del validador como texto, para asertar el mensaje concreto. */
  function problemasDe(xml: string): string {
    return validarDte(xml).join('\n');
  }

  /** Factura 33 con el marcador del set en la primera línea de referencia. */
  async function facturaConMarcador(): Promise<string> {
    const payload = calcularImpuestos(payloadFactura());
    payload.Encabezado.CodRef = 'SET';
    payload.Encabezado.RazonRef = 'CASO 1062-1';
    const calculado = conFolio(payload, 7);
    calculado.Encabezado.RUTEmisor = CONFIG_EMISOR.rutEmisor;
    const ted = await SiiTedGenerator.generateTed(calculado, cafVigente(33), true);
    return generateFacturaXml(calculado, CONFIG_EMISOR, ted);
  }

  /** Nota de crédito 61 con una referencia completa al documento que anula. */
  async function notaConReferencia(): Promise<string> {
    return construirXml(casoPorId('NC61'));
  }

  it('acepta el marcador del set con folio y fecha del propio DTE', async () => {
    const xml = await facturaConMarcador();
    expect(xml).toContain('<TpoDocRef>SET</TpoDocRef>');
    expect(validarDte(xml, { tipoEsperado: 33, folioEsperado: 7 })).toEqual([]);
  });

  it('rechaza un <CodRef> fuera del enum 1..3 de DTE_v10.xsd', async () => {
    const xml = (await notaConReferencia()).replace('<CodRef>1</CodRef>', '<CodRef>4</CodRef>');
    expect(problemasDe(xml)).toMatch(/<CodRef>="4" fuera del enum 1\.\.3/);
  });

  it('rechaza una referencia sin <TpoDocRef>: es obligatorio en DTE_v10.xsd', async () => {
    const xml = (await notaConReferencia()).replace('<TpoDocRef>33</TpoDocRef>', '');
    expect(problemasDe(xml)).toMatch(/falta <TpoDocRef> \(obligatorio en DTE_v10\.xsd\)/);
  });

  it('rechaza una <FchRef> que no es xs:date', async () => {
    const xml = (await notaConReferencia()).replace('<FchRef>2026-11-20</FchRef>', '<FchRef>20-11-2026</FchRef>');
    expect(problemasDe(xml)).toMatch(/<FchRef> inválida \("20-11-2026"\)/);
  });

  it('rechaza una referencia sin <FolioRef>', async () => {
    const xml = (await notaConReferencia()).replace('<FolioRef>100</FolioRef>', '');
    expect(problemasDe(xml)).toMatch(/falta <FolioRef> \(obligatorio en DTE_v10\.xsd\)/);
  });

  it('rechaza una secuencia de <NroLinRef> que no es 1..n', async () => {
    const payload = payloadNotaCredito();
    payload.Encabezado.Referencias = [
      { TpoDocRef: 33, FolioRef: 100, FchRef: '2026-11-20', CodRef: 1, RazonRef: 'ANULA FACTURA' },
      { TpoDocRef: 39, FolioRef: 25, FchRef: '2026-11-18', CodRef: 2, RazonRef: 'CORRIGE GIRO' },
    ];
    const xml = generateNotaCreditoXml(conFolio(calcularImpuestos(payload), 4), CONFIG_EMISOR);
    const roto = xml.replace('<NroLinRef>2</NroLinRef>', '<NroLinRef>1</NroLinRef>');
    expect(problemasDe(roto)).toMatch(/<NroLinRef> = 1: la secuencia debe ser 1\.\.n \(se esperaba 2\)/);
  });

  it('rechaza el marcador del set que no va en la primera línea', async () => {
    const payload = payloadNotaCredito();
    payload.Encabezado.Referencias = [
      { TpoDocRef: 33, FolioRef: 100, FchRef: '2026-11-20', CodRef: 1, RazonRef: 'ANULA FACTURA' },
      { TpoDocRef: 33, FolioRef: 101, FchRef: '2026-11-20', RazonRef: 'CASO 1062-1' },
    ];
    const xml = generateNotaCreditoXml(conFolio(calcularImpuestos(payload), 6), CONFIG_EMISOR)
      .replace('<TpoDocRef>33</TpoDocRef>\n            <FolioRef>101</FolioRef>', '<TpoDocRef>SET</TpoDocRef>\n            <FolioRef>101</FolioRef>');
    expect(problemasDe(xml)).toMatch(/el marcador del set \(tipo "SET"\) debe ir en la primera línea/);
  });

  it('rechaza el marcador con una razón que no es "CASO nnnn-n"', async () => {
    const xml = (await facturaConMarcador()).replace('<RazonRef>CASO 1062-1</RazonRef>', '<RazonRef>ANULA VENTA</RazonRef>');
    expect(problemasDe(xml)).toMatch(/el marcador del set exige <RazonRef> "CASO nnnn-n"/);
  });

  it('rechaza <TpoDocRef> dentro de una boleta: no existe en EnvioBOLETA_v11.xsd', async () => {
    const payload = payloadBoleta();
    payload.Encabezado.Referencias = [
      { TpoDocRef: 39, FolioRef: 10, FchRef: '2026-11-19', RazonRef: 'REFERENCIA UNO' },
    ];
    const xml = generateBoletaXml(conFolio(calcularImpuestos(payload), 5), CONFIG_EMISOR);
    const roto = xml.replace(
      '<NroLinRef>1</NroLinRef>',
      '<NroLinRef>1</NroLinRef>\n            <TpoDocRef>39</TpoDocRef>',
    );
    expect(problemasDe(roto)).toMatch(/elemento <TpoDocRef> no pertenece a la secuencia del XSD/);
  });

  it('rechaza un <CodRef> de boleta de más de 18 caracteres', async () => {
    const payload = payloadBoleta();
    payload.Encabezado.Referencias = [
      { TpoDocRef: 39, FolioRef: 10, FchRef: '2026-11-19', RazonRef: 'REFERENCIA UNO' },
    ];
    const xml = generateBoletaXml(conFolio(calcularImpuestos(payload), 5), CONFIG_EMISOR);
    const roto = xml.replace(
      '<NroLinRef>1</NroLinRef>',
      `<NroLinRef>1</NroLinRef>\n            <CodRef>${'X'.repeat(19)}</CodRef>`,
    );
    expect(problemasDe(roto)).toMatch(/<CodRef>="X{19}" excede 18 caracteres/);
  });

  it('la boleta del set declara el marcador con <CodRef>SET</CodRef> y lo valida', async () => {
    const payload = calcularImpuestos(payloadBoleta());
    payload.Encabezado.CodRef = 'SET';
    payload.Encabezado.RazonRef = 'CASO 1062-1';
    const calculado = conFolio(payload, 5);
    calculado.Encabezado.RUTEmisor = CONFIG_EMISOR.rutEmisor;
    const ted = await SiiTedGenerator.generateTed(calculado, cafVigente(39), true);
    const xml = generateBoletaXml(calculado, CONFIG_EMISOR, ted);
    expect(validarDte(xml, { tipoEsperado: 39, folioEsperado: 5 })).toEqual([]);
    expect(xml).toMatch(/<Referencia>\s*<NroLinRef>1<\/NroLinRef>\s*<CodRef>SET<\/CodRef>/);
  });
});
