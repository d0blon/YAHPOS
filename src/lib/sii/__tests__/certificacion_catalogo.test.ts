/**
 * Certificación — catálogo del set de pruebas (`SII_TEST_CASES`).
 *
 * El catálogo es lo que el operador ve en `/admin/facturacion/pruebas` y lo que la acción
 * de emisión usa para construir el DTE (`getCasoPrueba`). Hasta ahora ninguna prueba lo
 * ejecutaba: un caso con montos incoherentes, un tipo sin plantilla o un folio
 * preasignado llegaba al operador sin que la suite lo detectara.
 *
 * Aquí cada caso del catálogo se construye igual que en el camino real (cálculo de
 * impuestos del motor → timbre con CAF del tipo → plantilla del tipo) y se valida contra
 * las reglas de los esquemas del SII. El certificado y los CAF son sintéticos: la suite
 * corre sin red y sin secretos.
 *
 * @jest-environment node
 */
import { SiiEngine } from '@/lib/sii/engine';
import { SiiTedGenerator } from '@/lib/sii/ted';
import { generateBoletaXml } from '@/lib/sii/templates/boleta';
import { generateFacturaXml } from '@/lib/sii/templates/factura';
import { generateNotaCreditoXml } from '@/lib/sii/templates/nota_credito';
import { generateNotaDebitoXml } from '@/lib/sii/templates/nota_debito';
import { generateGuiaXml } from '@/lib/sii/templates/guia_despacho';
import { getCasoPrueba, SII_TEST_CASES, conCasoDelSet, razonRefDelCaso } from '@/lib/sii/test-cases';
import { validarDte } from '@/lib/sii/certificacion/validacion-estructura';
import { CONFIG_EMISOR, FECHA_EMISION, cafVigente } from '@/lib/sii/certificacion/fixtures';
import type { DtePayload, SiiConfig } from '@/lib/sii/types';

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn(() => ({})) }));

type Generador = (payload: DtePayload, config: SiiConfig, tedXml?: string) => string;
type MotorConCalculo = { calculateTaxes(payload: DtePayload): void };

const PLANTILLAS: Record<number, Generador> = {
  33: generateFacturaXml,
  39: generateBoletaXml,
  41: generateBoletaXml,
  52: generateGuiaXml,
  56: generateNotaDebitoXml,
  61: generateNotaCreditoXml,
};

/** Corre el cálculo de impuestos del motor, que es la regla que se certifica. */
function calcularImpuestos(payload: DtePayload): DtePayload {
  const motor = new SiiEngine() as unknown as MotorConCalculo;
  motor.calculateTaxes(payload);
  return payload;
}

function plantillaDe(tipo: number): Generador {
  const plantilla = PLANTILLAS[tipo];
  if (!plantilla) throw new Error(`El catálogo declara el tipo ${tipo} sin plantilla de XML`);
  return plantilla;
}

async function construirXml(payload: DtePayload, folio = 1): Promise<string> {
  payload.Encabezado.Folio = folio;
  // El motor copia el RUT del emisor al encabezado antes de timbrar; se replica aquí.
  payload.Encabezado.RUTEmisor = CONFIG_EMISOR.rutEmisor;
  const ted = await SiiTedGenerator.generateTed(payload, cafVigente(payload.Encabezado.TipoDTE), true);
  return plantillaDe(payload.Encabezado.TipoDTE)(payload, CONFIG_EMISOR, ted);
}

describe('catálogo del set de pruebas: forma del catálogo', () => {
  it('todo caso declara un tipo con plantilla, su propio CAF y el consumo de folio', () => {
    for (const caso of SII_TEST_CASES) {
      expect(plantillaDe(caso.tipo)).toBeDefined();
      // `requiresCaf` es el candado fail-closed del caso: si no coincide con el tipo,
      // el panel habilitaría un caso sin CAF del documento que va a emitir.
      expect(caso.requiresCaf).toBe(caso.tipo);
      expect(caso.flags).toEqual({ consumeFolio: true, envioReal: true });
      expect(caso.titulo.length).toBeGreaterThan(0);
      expect(caso.descripcion.length).toBeGreaterThan(0);
    }
  });

  it('los identificadores son únicos y recuperables por id', () => {
    const ids = SII_TEST_CASES.map((caso) => caso.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const caso of SII_TEST_CASES) {
      expect(getCasoPrueba(caso.id)).toBe(caso);
    }
    expect(getCasoPrueba('NO_EXISTE')).toBeUndefined();
  });

  it('ningún caso trae folio preasignado: el folio lo reserva el motor', () => {
    for (const caso of SII_TEST_CASES) {
      const payload = caso.buildPayload(FECHA_EMISION);
      expect(payload.Encabezado.Folio).toBe(0);
      expect(payload.Encabezado.RUTEmisor).toBeUndefined();
    }
  });

  it('los totales declarados coinciden con lo que calcula el motor', () => {
    for (const caso of SII_TEST_CASES) {
      const payload = caso.buildPayload(FECHA_EMISION);
      const declarado = { ...payload.Encabezado };
      calcularImpuestos(payload);

      expect([caso.id, {
        MntTotal: payload.Encabezado.MntTotal,
        MntNeto: payload.Encabezado.MntNeto ?? null,
        IVA: payload.Encabezado.IVA ?? null,
        MntExe: payload.Encabezado.MntExe ?? null,
      }]).toEqual([caso.id, {
        MntTotal: declarado.MntTotal,
        MntNeto: declarado.MntNeto ?? null,
        IVA: declarado.IVA ?? null,
        MntExe: declarado.MntExe ?? null,
      }]);
    }
  });
});

describe('catálogo del set de pruebas: cada caso produce un DTE válido', () => {
  for (const caso of SII_TEST_CASES) {
    it(`${caso.id} (${caso.tipo}) se timbra y cumple las reglas del esquema`, async () => {
      const payload = calcularImpuestos(caso.buildPayload(FECHA_EMISION));
      const xml = await construirXml(payload);

      expect(validarDte(xml, {
        tipoEsperado: caso.tipo,
        folioEsperado: 1,
        montoTotalEsperado: payload.Encabezado.MntTotal,
      })).toEqual([]);

      expect(xml).toContain(`<TipoDTE>${caso.tipo}</TipoDTE>`);
      expect(xml).toContain(`<FchEmis>${FECHA_EMISION}</FchEmis>`);
      expect(xml).toContain(`<RUTEmisor>${CONFIG_EMISOR.rutEmisor}</RUTEmisor>`);
      expect(xml).toContain('<TED version="1.0">');
      // El <DD> del timbre no puede repetir el defecto histórico de escribir "undefined".
      expect(xml).not.toContain('<RE>undefined</RE>');
    });
  }

  it('la fecha del caso viaja también a las referencias de las notas', async () => {
    for (const caso of SII_TEST_CASES.filter((c) => c.tipo === 56 || c.tipo === 61)) {
      const payload = caso.buildPayload(FECHA_EMISION);
      expect(payload.Encabezado.Referencias?.length).toBeGreaterThan(0);
      for (const referencia of payload.Encabezado.Referencias ?? []) {
        expect(referencia.FchRef).toBe(FECHA_EMISION);
      }
      const xml = await construirXml(calcularImpuestos(payload));
      expect(xml).toContain(`<FchRef>${FECHA_EMISION}</FchRef>`);
    }
  });

  it('el marcador del set se emite para boletas como <CodRef>SET</CodRef>', async () => {
    // EnvioBOLETA_v11.xsd define <Referencia> con CodRef/RazonRef (código interno y glosa),
    // a diferencia de DTE_v10.xsd, donde el marcador va en <TpoDocRef>. Es el único
    // mecanismo con el que la boleta declara a qué caso del set corresponde.
    const caso = SII_TEST_CASES.find((c) => c.tipo === 39);
    if (!caso) throw new Error('El catálogo no trae ningún caso de boleta 39');
    const payload = caso.buildPayload(FECHA_EMISION);
    payload.Encabezado.CodRef = 'SET';
    payload.Encabezado.RazonRef = 'CASO 1062-1';

    const xml = await construirXml(calcularImpuestos(payload));
    expect(xml).toContain('<CodRef>SET</CodRef>');
    expect(xml).toContain('<RazonRef>CASO 1062-1</RazonRef>');
    expect(xml).toMatch(/<Referencia>\s*<NroLinRef>1<\/NroLinRef>/);
  });
});

describe('marcador del set: número de caso por tipo de documento', () => {
  it('la razón del caso sigue el formato del instructivo ("CASO 1062-1")', () => {
    expect(razonRefDelCaso('1062-1')).toBe('CASO 1062-1');
    expect(razonRefDelCaso('  CASO 1062-1 ')).toBe('CASO 1062-1');
    expect(() => razonRefDelCaso('')).toThrow(/casoSet vacío/);
    expect(() => razonRefDelCaso('   ')).toThrow(/casoSet vacío/);
    expect(() => razonRefDelCaso('9'.repeat(90))).toThrow(/excede 90/);
  });

  it('sin número de caso el DTE no declara marcador (el número lo entrega el SII)', async () => {
    for (const caso of SII_TEST_CASES) {
      const payload = calcularImpuestos(caso.buildPayload(FECHA_EMISION));
      // El catálogo no inventa números de caso: sin `casoSet` no hay marcador.
      expect([caso.id, payload.Encabezado.CodRef, payload.Encabezado.RazonRef]).toEqual([caso.id, undefined, undefined]);
      const xml = await construirXml(payload);
      expect(xml).not.toMatch(/<RazonRef>CASO /);
      expect([caso.id, validarDte(xml, { tipoEsperado: caso.tipo, folioEsperado: 1 })]).toEqual([caso.id, []]);
    }
  });

  it('con número de caso, cada tipo emite el marcador en la primera línea de referencia', async () => {
    for (const caso of SII_TEST_CASES) {
      const payload = calcularImpuestos(conCasoDelSet(caso, '1062-1').buildPayload(FECHA_EMISION));
      const xml = await construirXml(payload, 7);

      // Cumple el esquema del tipo incluidas las nuevas reglas de <Referencia>.
      expect([caso.id, validarDte(xml, { tipoEsperado: caso.tipo, folioEsperado: 7 })]).toEqual([caso.id, []]);
      expect(xml).toContain('<RazonRef>CASO 1062-1</RazonRef>');

      const primera = xml.slice(xml.indexOf('<Referencia>'), xml.indexOf('</Referencia>'));
      expect([caso.id, primera.includes('<NroLinRef>1</NroLinRef>')]).toEqual([caso.id, true]);

      if (caso.tipo === 39 || caso.tipo === 41) {
        // EnvioBOLETA_v11.xsd no define <TpoDocRef>: el tipo de referencia viaja en <CodRef>.
        expect([caso.id, primera.includes('<CodRef>SET</CodRef>')]).toEqual([caso.id, true]);
        expect(primera).not.toContain('<TpoDocRef>');
      } else {
        // DTE_v10.xsd exige <TpoDocRef> y, en toda referencia, folio y fecha.
        expect([caso.id, primera.includes('<TpoDocRef>SET</TpoDocRef>')]).toEqual([caso.id, true]);
        expect(primera).toContain('<FolioRef>7</FolioRef>');
        expect(primera).toContain(`<FchRef>${FECHA_EMISION}</FchRef>`);
        expect(primera).not.toContain('<CodRef>');
      }
    }
  });

  it('las notas del set ponen el marcador en la línea 1 y el documento referenciado en la 2', async () => {
    const notas = SII_TEST_CASES.filter((c) => c.tipo === 56 || c.tipo === 61);
    expect(notas.length).toBeGreaterThan(0);
    for (const caso of notas) {
      const payload = calcularImpuestos(conCasoDelSet(caso, '1062-1').buildPayload(FECHA_EMISION));
      const xml = await construirXml(payload);
      const bloques = [...xml.matchAll(/<Referencia>[\s\S]*?<\/Referencia>/g)].map((m) => m[0]);

      expect([caso.id, bloques.length]).toEqual([caso.id, 2]);
      expect(bloques[0]).toContain('<NroLinRef>1</NroLinRef>');
      expect(bloques[0]).toContain('<TpoDocRef>SET</TpoDocRef>');
      expect(bloques[0]).toContain('<RazonRef>CASO 1062-1</RazonRef>');
      expect(bloques[1]).toContain('<NroLinRef>2</NroLinRef>');
      expect(bloques[1]).toContain(`<FchRef>${FECHA_EMISION}</FchRef>`);
      expect(bloques[1]).not.toContain('SET');
      expect(validarDte(xml, { tipoEsperado: caso.tipo, folioEsperado: 1 })).toEqual([]);
    }
  });

  it('conCasoDelSet no muta el caso original del catálogo', () => {
    const original = SII_TEST_CASES.find((c) => c.id === 'F33_AFECTA');
    if (!original) throw new Error('Falta F33_AFECTA en el catálogo');

    const conNumero = conCasoDelSet(original, '1062-1');
    expect(conNumero.casoSet).toBe('1062-1');
    expect(original.casoSet).toBeUndefined();
    expect(original.buildPayload(FECHA_EMISION).Encabezado.CodRef).toBeUndefined();
    expect(conNumero.buildPayload(FECHA_EMISION).Encabezado).toMatchObject({
      CodRef: 'SET',
      RazonRef: 'CASO 1062-1',
    });
  });

  it('un marcador a medias falla cerrado al plantillar (CodRef sin RazonRef)', () => {
    const payload = calcularImpuestos(SII_TEST_CASES[0].buildPayload(FECHA_EMISION));
    payload.Encabezado.CodRef = 'SET';
    expect(() => generateBoletaXml(payload, CONFIG_EMISOR)).toThrow(/Marcador del set incompleto/);
  });

  it('una razón que no es un caso del set falla cerrado antes de timbrar', () => {
    const payload = calcularImpuestos(SII_TEST_CASES[0].buildPayload(FECHA_EMISION));
    payload.Encabezado.RazonRef = 'ANULA VENTA';
    expect(() => generateBoletaXml(payload, CONFIG_EMISOR)).toThrow(/CASO nnnn-n/);
  });
});
