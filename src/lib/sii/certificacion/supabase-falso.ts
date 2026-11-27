/**
 * Supabase en memoria: implementa sólo la superficie que usa `SiiEngine`
 * (`from().select/insert/update().eq/lte/gte().single()`, `rpc('get_next_folio')`
 * y `storage.from().upload()`), con las mismas semánticas de error que importan
 * al motor: `.single()` sin filas devuelve `error`, un `select` filtrado devuelve
 * arreglo y un `update` sin filas no explota.
 *
 * Permite correr la certificación completa sin base de datos ni red.
 */

export type Fila = Record<string, unknown>;

export interface SubidaStorage {
  bucket: string;
  ruta: string;
  bytes: number;
  contentType?: string;
}

export interface ResultadoFalso<T = unknown> {
  data: T;
  error: { message: string; code?: string } | null;
}

type Operador = 'eq' | 'lte' | 'gte';

export class SupabaseFalso {
  readonly tablas: Record<string, Fila[]>;
  readonly subidas: SubidaStorage[] = [];
  private secuencia = 0;
  private siguienteIdDocumento = 0;

  constructor(tablas: Partial<Record<string, Fila[]>> = {}) {
    this.tablas = {
      sii_config: [],
      sii_folios: [],
      sii_documents: [],
      sii_logs: [],
      ...tablas,
    };
  }

  from(tabla: string): ConsultaFalsa {
    if (!this.tablas[tabla]) this.tablas[tabla] = [];
    return new ConsultaFalsa(this, tabla);
  }

  rpc(funcion: string, params: Record<string, unknown> = {}): Promise<ResultadoFalso<Fila[]>> {
    if (funcion !== 'get_next_folio') {
      return Promise.resolve({ data: [], error: { message: `rpc ${funcion} no simulada` } });
    }
    const folios = this.tablas.sii_folios ?? [];
    const fila = folios.find(
      (f) => f.store_id === params.p_store_id && Number(f.tipo_dte) === Number(params.p_tipo_dte),
    );
    if (!fila) {
      return Promise.resolve({ data: [], error: { message: 'No hay folios disponibles.', code: 'P0002' } });
    }
    const actual = Number(fila.folio_actual ?? fila.folio_desde ?? 1);
    const hasta = Number(fila.folio_hasta ?? actual);
    if (actual > hasta) {
      // CAF agotado: el rango autorizado quedó corto.
      return Promise.resolve({ data: [], error: { message: 'No hay folios disponibles en el CAF.', code: 'P0002' } });
    }
    fila.folio_actual = actual + 1;
    return Promise.resolve({
      data: [
        {
          v_id: fila.id ?? `folio-${params.p_tipo_dte}`,
          v_folio_actual: actual,
          v_folio_hasta: hasta,
          v_caf_xml: fila.caf_xml,
        },
      ],
      error: null,
    });
  }

  readonly storage = {
    from: (bucket: string) => ({
      upload: async (
        ruta: string,
        cuerpo: unknown,
        opciones?: { contentType?: string; upsert?: boolean },
      ): Promise<ResultadoFalso<{ path: string }>> => {
        const bytes =
          typeof cuerpo === 'string'
            ? Buffer.byteLength(cuerpo)
            : cuerpo instanceof Uint8Array
              ? cuerpo.byteLength
              : 0;
        this.subidas.push({ bucket, ruta, bytes, contentType: opciones?.contentType });
        return { data: { path: ruta }, error: null };
      },
    }),
  };

  /** Inserta una fila asignando id/autoría como lo haría Postgres. */
  insertar(tabla: string, fila: Fila): Fila {
    this.secuencia += 1;
    const nueva: Fila = { ...fila };
    if (tabla === 'sii_documents' && nueva.id === undefined) {
      this.siguienteIdDocumento += 1;
      nueva.id = `doc-${this.siguienteIdDocumento}`;
    }
    if (tabla === 'sii_logs' && nueva.id === undefined) nueva.id = this.secuencia;
    nueva.created_at = nueva.created_at ?? '2026-11-20T12:00:00-03:00';
    (this.tablas[tabla] ??= []).push(nueva);
    return nueva;
  }
}

export class ConsultaFalsa implements PromiseLike<ResultadoFalso<unknown>> {
  private operacion: 'select' | 'insert' | 'update' = 'select';
  private valores: Fila | null = null;
  private filtros: Array<{ operador: Operador; columna: string; valor: unknown }> = [];
  private seleccion: string | null = null;
  private unico = false;
  private opcional = false;

  constructor(
    private readonly db: SupabaseFalso,
    private readonly tabla: string,
  ) {}

  select(columnas = '*'): this {
    this.seleccion = columnas;
    return this;
  }

  insert(fila: Fila | Fila[]): this {
    if (Array.isArray(fila)) throw new Error('El motor simulado no inserta arreglos');
    this.operacion = 'insert';
    this.valores = fila;
    return this;
  }

  update(cambios: Fila): this {
    this.operacion = 'update';
    this.valores = cambios;
    return this;
  }

  eq(columna: string, valor: unknown): this {
    this.filtros.push({ operador: 'eq', columna, valor });
    return this;
  }

  lte(columna: string, valor: unknown): this {
    this.filtros.push({ operador: 'lte', columna, valor });
    return this;
  }

  gte(columna: string, valor: unknown): this {
    this.filtros.push({ operador: 'gte', columna, valor });
    return this;
  }

  single(): this {
    this.unico = true;
    return this;
  }

  /** `.maybeSingle()`: devuelve null sin error cuando no hay filas. */
  maybeSingle(): this {
    this.unico = true;
    this.opcional = true;
    return this;
  }

  then<TResultado1 = ResultadoFalso<unknown>, TResultado2 = never>(
    onfulfilled?: ((valor: ResultadoFalso<unknown>) => TResultado1 | PromiseLike<TResultado1>) | null,
    onrejected?: ((motivo: unknown) => TResultado2 | PromiseLike<TResultado2>) | null,
  ): PromiseLike<TResultado1 | TResultado2> {
    return this.ejecutar().then(onfulfilled, onrejected);
  }

  private coincide(fila: Fila): boolean {
    return this.filtros.every(({ operador, columna, valor }) => {
      const actual = fila[columna];
      if (operador === 'eq') return String(actual) === String(valor);
      if (actual === undefined || actual === null) return false;
      if (operador === 'lte') return Number(actual) <= Number(valor);
      return Number(actual) >= Number(valor);
    });
  }

  private proyectar(fila: Fila): Fila {
    if (!this.seleccion || this.seleccion === '*') return fila;
    const columnas = this.seleccion.split(',').map((c) => c.trim());
    return Object.fromEntries(columnas.map((columna) => [columna, fila[columna]]));
  }

  private async ejecutar(): Promise<ResultadoFalso<unknown>> {
    const tabla = (this.db.tablas[this.tabla] ??= []);

    if (this.operacion === 'insert') {
      const insertada = this.db.insertar(this.tabla, this.valores ?? {});
      return { data: this.proyectar(insertada), error: null };
    }

    if (this.operacion === 'update') {
      for (const fila of tabla) {
        if (this.coincide(fila)) Object.assign(fila, this.valores);
      }
      return { data: null, error: null };
    }

    const encontradas = tabla.filter((fila) => this.coincide(fila));
    if (this.unico) {
      const fila = encontradas[0];
      if (!fila) {
        if (this.opcional) return { data: null, error: null };
        return { data: null, error: { message: `No se encontró fila en ${this.tabla}`, code: 'PGRST116' } };
      }
      return { data: this.proyectar(fila), error: null };
    }
    return { data: encontradas.map((fila) => this.proyectar(fila)), error: null };
  }
}

export interface SiembraFolio {
  tipoDte: number;
  desde: number;
  hasta: number;
  /** Folio que entregará la próxima llamada a `get_next_folio`. */
  proximo: number;
  cafXml: string;
}

/** Carga en el Supabase falso una tienda con sus CAF y su configuración. */
export function sembrarTienda(
  db: SupabaseFalso,
  storeId: string,
  folios: SiembraFolio[],
  config: Record<string, unknown> = {},
): void {
  db.tablas.sii_folios = folios.map((folio, indice) => ({
    id: `folio-${folio.tipoDte}-${indice}`,
    store_id: storeId,
    tipo_dte: folio.tipoDte,
    folio_desde: folio.desde,
    folio_hasta: folio.hasta,
    folio_actual: folio.proximo,
    caf_xml: folio.cafXml,
    estado: 'ACTIVO',
  }));
  db.tablas.sii_config = [
    {
      store_id: storeId,
      rut_emisor: config.rut_emisor ?? '76234567-6',
      razon_social: config.razon_social ?? 'COMERCIAL AUSTRAL SPORT LIMITADA',
      giro: config.giro ?? 'VENTA AL POR MENOR DE ARTICULOS DEPORTIVOS',
      acteco: config.acteco ?? 476101,
      direccion: config.direccion ?? 'AVDA PROVIDENCIA 1234 OF 56',
      comuna: config.comuna ?? 'PROVIDENCIA',
      ciudad: config.ciudad ?? 'SANTIAGO',
      environment: config.environment ?? 'certification',
      fch_resol: config.fch_resol ?? '2026-01-15',
      nro_resol: config.nro_resol ?? 80,
    },
  ];
}
