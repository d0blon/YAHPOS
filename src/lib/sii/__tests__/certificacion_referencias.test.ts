/**
 * Emisor de `<Referencia>` (`templates/referencias.ts`): forma por esquema y reglas
 * fail-closed.
 *
 * El SII rechaza un DTE con `<Referencia>` mal formada sin decir cuál: el marcador del set
 * (`SET` + `CASO nnnn-n`) o una referencia incompleta se cortan antes de timbrar. Estas
 * pruebas fijan esos mensajes, que son lo único que ve el operador cuando el payload llega
 * mal armado.
 *
 * @jest-environment node
 */
import { generarReferencias, referenciasParaPlantilla } from '@/lib/sii/templates/referencias';
import type { DteHeader } from '@/lib/sii/types';

function cabecera(extra: Partial<DteHeader> = {}): DteHeader {
  return {
    TipoDTE: 33,
    Folio: 21,
    FchEmis: '2026-11-20',
    MntTotal: 11900,
    RUTRecep: '77777777-7',
    ...extra,
  };
}

const REF_COMPLETA = { TpoDocRef: 33, FolioRef: 100, FchRef: '2026-11-20', CodRef: 1 as const, RazonRef: 'ANULA FACTURA' };

function bloques(cabeceraDte: DteHeader, formato: 'boleta' | 'dte' = 'dte'): string[] {
  return generarReferencias(cabeceraDte, { formato });
}

describe('forma de <Referencia> por esquema', () => {
  it('sin marcador ni referencias no emite ningún bloque', () => {
    expect(bloques(cabecera())).toEqual([]);
    expect(referenciasParaPlantilla(cabecera(), { formato: 'dte' })).toBe('');
  });

  it('en DTE_v10 el marcador es TpoDocRef=SET con folio y fecha del propio DTE', () => {
    const salida = bloques(cabecera({ CodRef: 'SET', RazonRef: 'CASO 1062-1' }));
    expect(salida).toHaveLength(1);
    expect(salida[0]).toContain('<NroLinRef>1</NroLinRef>');
    expect(salida[0]).toContain('<TpoDocRef>SET</TpoDocRef>');
    expect(salida[0]).toContain('<FolioRef>21</FolioRef>');
    expect(salida[0]).toContain('<FchRef>2026-11-20</FchRef>');
    expect(salida[0]).toContain('<RazonRef>CASO 1062-1</RazonRef>');
    // `CodRef` en DTE_v10 es el enum 1..3: no se emite en el marcador.
    expect(salida[0]).not.toContain('<CodRef>');
  });

  it('en boleta el marcador es CodRef=SET y no lleva TpoDocRef/FolioRef', () => {
    const salida = bloques(cabecera({ TipoDTE: 39, CodRef: 'SET', RazonRef: 'CASO 1062-1' }), 'boleta');
    expect(salida[0]).toContain('<CodRef>SET</CodRef>');
    expect(salida[0]).toContain('<RazonRef>CASO 1062-1</RazonRef>');
    expect(salida[0]).not.toContain('<TpoDocRef>');
    expect(salida[0]).not.toContain('<FolioRef>');
  });

  it('el marcador ocupa la línea 1 y las demás referencias siguen desde la 2', () => {
    const salida = bloques(
      cabecera({
        CodRef: 'SET',
        RazonRef: 'CASO 1062-1',
        Referencias: [REF_COMPLETA, { ...REF_COMPLETA, FolioRef: 101, CodRef: 2 }],
      }),
    );
    expect(salida).toHaveLength(3);
    expect(salida.map((bloque) => /<NroLinRef>(\d+)</.exec(bloque)?.[1])).toEqual(['1', '2', '3']);
    expect(salida[1]).toContain('<FolioRef>100</FolioRef>');
    expect(salida[2]).toContain('<FolioRef>101</FolioRef>');
    expect(salida[2]).toContain('<CodRef>2</CodRef>');
  });

  it('usa la razón por defecto de cada plantilla cuando la referencia no trae RazonRef', () => {
    const salida = generarReferencias(
      cabecera({ Referencias: [{ TpoDocRef: 39, FolioRef: 25, FchRef: '2026-11-18' }] }),
      { formato: 'dte', razonPorDefecto: 'AUMENTO DE MONTO', codigoPorDefecto: 1 },
    );
    expect(salida[0]).toContain('<RazonRef>AUMENTO DE MONTO</RazonRef>');
    // La nota de débito/crédito siempre exige un código de uso: se aplica el default.
    expect(salida[0]).toContain('<CodRef>1</CodRef>');
  });
});

describe('marcador del set: fail-closed', () => {
  it('rechaza CodRef sin RazonRef', () => {
    expect(() => bloques(cabecera({ CodRef: 'SET' }))).toThrow(/Marcador del set incompleto/);
  });

  it('rechaza RazonRef sin CodRef', () => {
    expect(() => bloques(cabecera({ RazonRef: 'CASO 1062-1' }))).toThrow(/Marcador del set incompleto/);
  });

  it('rechaza un tipo de referencia distinto de SET', () => {
    expect(() => bloques(cabecera({ CodRef: 'ANULA', RazonRef: 'CASO 1062-1' }))).toThrow(
      /el tipo de referencia del set es "SET"/,
    );
  });

  it('rechaza una razón que no es "CASO nnnn-n"', () => {
    expect(() => bloques(cabecera({ CodRef: 'SET', RazonRef: 'CASO ABC' }))).toThrow(/no cumple el formato/);
    expect(() => bloques(cabecera({ CodRef: 'SET', RazonRef: 'ANULA VENTA' }))).toThrow(/no cumple el formato/);
  });

  it('rechaza el marcador de un DTE sin folio asignado', () => {
    expect(() => bloques(cabecera({ Folio: 0, CodRef: 'SET', RazonRef: 'CASO 1062-1' }))).toThrow(
      /Marcador del set sin folio/,
    );
  });

  it('rechaza el marcador de un DTE sin fecha válida', () => {
    expect(() =>
      bloques(cabecera({ FchEmis: '20-11-2026', CodRef: 'SET', RazonRef: 'CASO 1062-1' })),
    ).toThrow(/Marcador del set sin fecha/);
  });

  it('rechaza más de 40 referencias (maxOccurs de ambos esquemas)', () => {
    const referencias = Array.from({ length: 41 }, (_, i) => ({ ...REF_COMPLETA, FolioRef: i + 1 }));
    expect(() => bloques(cabecera({ Referencias: referencias }))).toThrow(/admiten hasta 40/);
  });
});

describe('referencias a otros documentos: fail-closed', () => {
  it('rechaza una referencia sin TpoDocRef', () => {
    const cab = cabecera({ Referencias: [{ TpoDocRef: '', FolioRef: 1, FchRef: '2026-11-20' }] });
    expect(() => bloques(cab)).toThrow(/falta <TpoDocRef>/);
  });

  it('rechaza un TpoDocRef de más de 3 caracteres (DTE_v10.xsd lo acota)', () => {
    const cab = cabecera({ Referencias: [{ TpoDocRef: '1234', FolioRef: 1, FchRef: '2026-11-20' }] });
    expect(() => bloques(cab)).toThrow(/excede 3 caracteres/);
  });

  it('rechaza una referencia sin FolioRef', () => {
    const cab = cabecera({ Referencias: [{ TpoDocRef: 33, FolioRef: '', FchRef: '2026-11-20' }] });
    expect(() => bloques(cab)).toThrow(/falta <FolioRef>/);
  });

  it('rechaza un FolioRef de más de 18 caracteres', () => {
    const cab = cabecera({ Referencias: [{ TpoDocRef: 33, FolioRef: 'X'.repeat(19), FchRef: '2026-11-20' }] });
    expect(() => bloques(cab)).toThrow(/excede 18 caracteres/);
  });

  it('rechaza una FchRef que no es AAAA-MM-DD', () => {
    const cab = cabecera({ Referencias: [{ TpoDocRef: 33, FolioRef: 1, FchRef: '2026-11-20T10:00:00' }] });
    expect(() => bloques(cab)).toThrow(/no es una fecha AAAA-MM-DD/);
  });

  it('rechaza una referencia sin razón y sin default', () => {
    const cab = cabecera({ Referencias: [{ TpoDocRef: 33, FolioRef: 1, FchRef: '2026-11-20' }] });
    expect(() => bloques(cab)).toThrow(/falta <RazonRef>/);
  });

  it('rechaza un CodRef fuera del enum 1..3', () => {
    const cab = cabecera({
      Referencias: [{ TpoDocRef: 33, FolioRef: 1, FchRef: '2026-11-20', CodRef: 4, RazonRef: 'ANULA FACTURA' }],
    });
    expect(() => bloques(cab)).toThrow(/fuera del enum 1\.\.3/);
  });

  it('la boleta exige RazonRef: EnvioBOLETA no tiene otro campo para glosar', () => {
    const cab = cabecera({ TipoDTE: 39, Referencias: [{ TpoDocRef: 39, FolioRef: 1, FchRef: '2026-11-20' }] });
    expect(() => bloques(cab, 'boleta')).toThrow(/la boleta necesita <RazonRef>/);
  });

  it('la boleta acota CodRef a 18 caracteres', () => {
    const cab = cabecera({
      TipoDTE: 39,
      Referencias: [
        { TpoDocRef: 39, FolioRef: 1, FchRef: '2026-11-20', CodRef: 'X'.repeat(19), RazonRef: 'REFERENCIA UNO' },
      ],
    });
    expect(() => bloques(cab, 'boleta')).toThrow(/excede 18 caracteres/);
  });
});
