/**
 * Definiciones de tipos para el ecosistema DTE Chile (SII)
 */

export interface SiiConfig {
  rutEmisor: string;
  razonSocial: string;
  giro: string;
  /** Código de actividad económica (obligatorio en DTE_v10.xsd para facturas y notas). */
  acteco?: number;
  direccion: string;
  comuna: string;
  ciudad: string;
  codVendedor?: string;
  pfxPath?: string;
  pfxPassword?: string;
  environment: 'production' | 'certification';
  fchResol?: string;
  nroResol?: number;
}

export interface DteHeader {
  TipoDTE: 33 | 34 | 39 | 41 | 52 | 56 | 61; // 33: Factura, 34: Factura Exenta, 39: Boleta, 41: Boleta Exenta, 52: Guía, 56: Nota Débito, 61: Nota Crédito
  Folio: number;
  FchEmis: string; // AAAA-MM-DD
  FchVenc?: string; // AAAA-MM-DD (Obligatorio para Facturas en algunos casos)
  IndServicio?: 1 | 2 | 3; // 1: Servicios, 2: Bienes, 3: Bienes y Servicios (solo boletas 39/41)
  RUTEmisor?: string; // Se llena desde config si no viene
  RUTRecep?: string; // "66666666-6" por defecto
  RznSocRecep?: string;
  GiroRecep?: string;
  DirRecep?: string;
  CmnaRecep?: string;
  CiudadRecep?: string;
  MntTotal: number;
  MntNeto?: number;
  IVA?: number;
  TasaIVA?: number; // Ejemplo: 19
  MntExe?: number;
  // Campos específicos para Guías de Despacho (DTE 52)
  TipoDespacho?: 1 | 2 | 3; // 1: Traslado, 2: Venta, 3: Entrega
  IndTraslado?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9; // 1: Operación constituye venta, 2: Ventas por efectuar, etc.
  // Referencias a otros documentos (notas de crédito/débito, guías). El marcador del set
  // de pruebas NO va aquí: va en `CodRef`/`RazonRef`, que siempre ocupan la línea 1.
  Referencias?: Array<{
    TpoDocRef: number | string;
    FolioRef: string | number;
    FchRef: string;
    CodRef?: number | string;
    RazonRef?: string;
  }>;
  /**
   * Marcador del set de pruebas SII: declara a qué caso del set corresponde el DTE.
   *
   * Instructivo del set de pruebas (I.6): primera línea de referencia de cada DTE con
   * "SET" como tipo de documento de referencia y "CASO xxxxx-x" como razón. `CodRef` y
   * `RazonRef` van juntos (`CodRef="SET"`, `RazonRef="CASO 1062-1"`); las plantillas
   * fallan cerrado si aparece uno solo, si el tipo no es `SET` o si la razón no tiene el
   * formato del instructivo. En boletas el tipo se emite en `<CodRef>` (EnvioBOLETA_v11)
   * y en facturas/notas/guías en `<TpoDocRef>` (DTE_v10).
   */
  CodRef?: string;
  RazonRef?: string;
}

export interface DteDetail {
  NmbItem: string;
  QtyItem: number;
  PrcItem: number;
  MontoItem: number;
  IndExe?: 1; // 1 si el ítem es exento
  Unmd?: string; // Unidad de medida (ej: "Kg", "Un", "L")
}

export interface DtePayload {
  Encabezado: DteHeader;
  Detalles: DteDetail[];
}

export interface SiiAuthResponse {
  token: string;
  glosa: string;
  created_at: number;
}
