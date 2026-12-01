# Inventario del motor SII propio (`src/lib/sii/*`)

> **Tipo:** inventario estático (spike t_b800a21a) · **Fecha:** 2026-11-23
> **Commit base:** `c32d1c2` (rama `backend/t_4cf2070e`) · **Método:** lectura de código, sin ejecutar nada.
> **Restricción respetada:** no se ejecutó código de producción, no se modificó `engine.ts` ni ninguna zona roja. Este documento es de sólo lectura sobre el código.

---

## 1. Resumen ejecutivo

El motor es una implementación **nativa y completa** de emisión de DTE para Chile, sin proveedor externo: firma XMLDSig con el PFX del contribuyente (`xml-crypto` + `node-forge`), timbra el TED con la llave privada del CAF (`WebCrypto`), arma el envío `DTEUpload` multipart, consulta el veredicto por SOAP (`QueryEstUp`) y persiste el ciclo de vida en Supabase.

Lo que **sí** existe y funciona end-to-end: autenticación semilla→token, CAF (parseo, validación de vigencia/RUT/rango, cifrado en reposo), TED, firma XMLDSig, `DTEUpload`, consulta de estado, PDF térmico con PDF417 y auditoría de cada llamada al SII.

Lo que **no** existe en absoluto: libros de compra/venta, RCV, cesión de créditos (AEC) y boletas de terceros. RCOF (consumo de folios) está **implementado pero desconectado** (sin API ni UI).

Los dos huecos funcionales más caros hoy son: **(a)** el tipo 34 (factura exenta) tiene plantilla y rama en el motor, pero `caf-ingest.ts` **rechaza** un CAF tipo 34, y **(b)** el camino de folio preasignado (POS offline) no consume el folio en `sii_folios`, dejando la unicidad a un índice de base de datos.

---

## 2. Mapa de módulos

### 2.1 Tabla maestra (módulo → funcionalidad → estado)

| Módulo | Funcionalidad principal | Estado | Tests |
|---|---|---|---|
| `engine.ts` (836 L) | Orquestador: folio → CAF → TED → XML → firma → persistencia → envío → veredicto | **Completo** (zona roja) | 8 archivos |
| `signer.ts` (201 L) | Firma XMLDSig RSA-SHA1/C14N sobre `Documento` / `SetDTE` / `getToken` / RCOF | **Completo** | 4 |
| `ted.ts` (185 L) | Timbre electrónico `<TED>` firmado con la llave del CAF (SHA1withRSA) | **Completo** | 4 |
| `caf.ts` (335 L) | Parseo de CAF, fragmento byte-exacto, JWK, validación previa a timbrar | **Completo** | 4 |
| `caf-ingest.ts` (188 L) | Carga de CAF: valida, deriva RUT, cifra y hace upsert en `sii_folios` | **Completo** (sin tipo 34) | 1 |
| `caf-store.ts` (24 L) | Cifrado/descifrado del CAF en reposo (GCM / CBC legacy / plano legacy) | **Completo** | 1 |
| `envio.ts` (216 L) | Sobre `EnvioDTE`/`EnvioBOLETA` + POST multipart a `DTEUpload` con reintentos | **Completo** | 3 |
| `auth.ts` (144 L) | Semilla (`CrSeed.jws`) → token (`GetTokenFromSeed.jws`), caché 15 min | **Completo** | 1 |
| `aceptacion.ts` (135 L) | `getEstUp` (usado) y `getEstDte` (implementado, sin uso); veredicto | **Completo** (1 export muerto) | 1 |
| `recepcion.ts` (71 L) | Parsea `<STATUS>`/`<TRACKID>`/`<GLOSA>`; evita reenvíos | **Completo** | 2 |
| `audit.ts` (177 L) | Auditoría de cada llamada al SII en `sii_logs`, con redacción y truncado | **Completo** | **0** |
| `dte-repository.ts` (301 L) | Listado, detalle, eventos, reintento con claim optimista, mapeo a columnas | **Completo** | 1 |
| `rcof.ts` (394 L) | RCOF / Consumo de Folios (39, 41, 61) según `ConsumoFolio_v10.xsd` | **Completo pero desconectado** | 0 jest (script externo) |
| `pdf417.ts` (46 L) | Timbre PDF417 ISO-8859-1 con `bwip-js`, límite 1113 B | **Completo** | 1 (mockeado) |
| `pdf-generator.ts` (360 L) | PDF térmico 80 mm con `jsPDF`, título por tipo, timbre, fidelización | **Completo** | 1 |
| `pdf-datos.ts` (168 L) | Traduce el XML firmado a datos de impresión (tolera alias boleta/factura) | **Completo** | 1 |
| `env-config.ts` (261 L) | Contrato de variables `SII_*`, diagnóstico y redacción para logs | **Completo** | 1 |
| `emisor-config.ts` (241 L) | Carga config de emisor desde DB, verifica PFX vs RUT y CAF | **Parcial** (CAF sólo tipo 39) | **0** |
| `payload-pos.ts` (126 L) | Convierte una venta del POS en `DtePayload` (prorrateo de descuentos) | **Completo** | **0** |
| `test-cases.ts` (204 L) | 9 casos de certificación con payload armado | **Completo** (datos) | **0** |
| `soap.ts` (114 L) | Plomería SOAP común (`*.jws`), User-Agent exigido, override `SII_BASE_URL` | **Completo** | **0** |
| `rut.ts` (32 L) | Parte un RUT en número + DV (lo exigen `QueryEstUp`/`QueryEstDte`) | **Completo** | 1 |
| `encoding.ts` (50 L) | ISO-8859-1 con verificación round-trip (falla si un carácter no cabe) | **Completo** | 1 |
| `fecha-chile.ts` (28 L) | Fechas/timestamps en `America/Santiago` sin zona | **Completo** | 0 (indirecto) |
| `xml-text.ts` (20 L) | Escapado XML con truncado previo | **Completo** | 0 (indirecto) |
| `types.ts` (74 L) | `SiiConfig`, `DteHeader`, `DteDetail`, `DtePayload`, `SiiAuthResponse` | **Completo** | 7 (indirecto) |
| `templates/` (6 archivos, 445 L) | XML base por tipo: 33, 34, 39/41, 52, 56, 61 | **Completo** (ver §3) | 4 |
| `certificacion/` (6 archivos, 1505 L) | Fixtures sintéticos, SII falso, Supabase en memoria, validador estructural | **Completo** (sólo test) | soporte de 6 |

**Total:** 44 archivos, ~8.561 líneas (incluye `__tests__/` y `certificacion/`).

### 2.2 Detalle por módulo

#### `engine.ts` — orquestador
- **Propósito:** único camino de emisión. Reserva folio, valida CAF, timbra, arma el XML por tipo, firma, persiste en `sii_documents`, archiva en Storage y envía/consulta al SII.
- **API pública:** `class SiiEngine` con `initForStore(storeId)`, `emitirDocumento(payload, storeId, metadata)`, `emitirBoleta` (alias), `enviarDocumentoAlSII(documentId, storeId)`, `enviarBoletaAlSII` (alias), `consultarEstadoEnvio(documentId, storeId)`. Tipos exportados: `DteMetadata`, `ResultadoEmision`.
- **Entradas / salidas:** `DtePayload` (`Encabezado` + `Detalles`) + `storeId` + `{ test?, idempotency_key? }` → `{ success: true, folio, documentId, xml, idempotente? } | { success: false, error }`. El envío devuelve `{ success, trackId?, status?, glosa?, raw }`; la consulta `{ success, veredicto, codigo?, glosa?, cuerpo? }`.
- **Dependencias:** `@supabase/supabase-js` (cliente service-role propio), `./auth`, `./templates/*`, `./caf`, `./aceptacion`, `./envio`, `./encoding`, `./recepcion`, `../crypto`, `./caf-store`, `./fecha-chile`, `./dte-repository`, `./audit`; runtime Node (`Buffer`) y `fetch`.
- **Tests:** 8 archivos lo importan (`certificacion_sii_mock`, `certificacion_xml`, `certificacion_firma_timbre`, `sii_engine`, `dte_motor`, `sii_failclosed`, `engine_lint_regression`, `dte_api_routes` mockeado). Cobertura alta del flujo, no de todos los caminos de error.
- **Estado:** **completo**, y es **zona roja** según `docs/guias/MOTOR_DTE_FLUJO.md` y `AGENTS.md`.
- **Notas verificables:** fail-closed en `exigirSignerReal`/`exigirTokenReal` (L51-70), devolución de folio (`liberarFolio`, L182), idempotencia por `(store_id, idempotency_key)` (L491), `metadata.test` bloqueado en producción (L323).

#### `signer.ts` — firma XMLDSig
- **Propósito:** firma `Documento`, `SetDTE`, `DocumentoConsumoFolios` y `getToken` con RSA-SHA1 y C14N inclusiva.
- **API:** `class SiiSigner(pfxData: string|Buffer, password)` → `signXml(xml, tagToSign, occurrence = 1)`, `getCertificatePem()`, `getCertificateInfo()` (`{ rut, razonSocial, notBefore, notAfter }`).
- **Entradas/salidas:** XML string + nombre de nodo → XML firmado (string, normalizado a Latin-1). Valida vigencia del certificado y **lanza** si está vencido.
- **Dependencias:** `xml-crypto` (^6.4.0), `node-forge` (^1.4.3), `Buffer`. Sólo servidor (lanza si `window` existe).
- **Tests:** `certificacion_envio`, `certificacion_firma_timbre`, `dte_motor`, `sii_failclosed` (mock).
- **Estado:** **completo.** Detalles finos: `KeyValue`+`X509Data` en `KeyInfo` (exigido por `xmldsignature_v10.xsd`), una sola `<Transform>` enveloped, `getCanonXml` parcheado para canonicalizar sin declarar la segunda transformada.

#### `ted.ts` — timbre electrónico
- **Propósito:** arma `<DD>` en el orden RE, TD, F, FE, RR, RSR, MNT, IT1, CAF, TSTED y lo firma con la llave privada del CAF.
- **API:** `SiiTedGenerator.generateTed(dteData, cafXml, isTest = false): Promise<string>`.
- **Entradas/salidas:** encabezado del DTE + XML del CAF → `<TED version="1.0">…<FRMT algoritmo="SHA1withRSA">…</FRMT></TED>`. Con `isTest` devuelve `MOCK_TED_SIGNATURE`.
- **Dependencias:** `./caf` (JWK), `iconv-lite`, `WebCrypto` (`globalThis.crypto` o `node:crypto` cargado con `eval('require')`).
- **Tests:** `certificacion_firma_timbre` (verifica la firma con `node:crypto.verify`), `dte_motor`, `certificacion_xml`, `certificacion_envio`.
- **Estado:** **completo.** `foldAsciiForDd` pliega acentos sólo para el `<DD>` (el DTE conserva tildes) — decisión deliberada y documentada en el código.

#### `caf.ts` — CAF
- **Propósito:** parsear el archivo CAF y decidir si sirve **antes** de timbrar (evita gastar folio en un CAF vencido o ajeno).
- **API:** `SiiCafParser.parse(xml)` → `CafData`; `SiiCafParser.getPrivateKeyJwk(xml)` → `JsonWebKey | null`; `validarCafParaEmision(caf, uso)` → `ProblemaCaf[]`; `limiteVigenciaCaf(fecha)`; `normalizarRutEmisor(rut)`.
- **Códigos de problema:** `LOCAL-RE` (RUT no coincide), `LOCAL-TIPO`, `LOCAL-FOLIO`, `LOCAL-FA-CAF`, `LOCAL-FIRMA`, `CAF-3-517` (vencido).
- **Dependencias:** `fast-xml-parser`, `node:crypto` diferido (sólo para exportar JWK desde PEM).
- **Tests:** `certificacion_firma_timbre`, `dte_motor`, `sii_failclosed`, `sii-caf-ingest`.
- **Estado:** **completo.** El fragmento `<CAF>` se recorta del string original con regex, nunca se reserializa (si cambiara un byte, la firma del TED no verificaría).

#### `caf-ingest.ts` — carga de CAF
- **API:** `ingestarCaf({ supabase, storeId, xml })` → `{ ok: true, data: { tipoDte, folioDesde, folioHasta, totalFolios, rutEmisor, fechaAutorizacion, reutilizado } } | { ok: false, code, error, details? }`.
- **Dependencias:** `server-only`, `./caf`, `./caf-store`, Supabase.
- **Tests:** `src/__tests__/unit/sii-caf-ingest.test.ts` (24 casos).
- **Estado:** **completo con un hueco:** `TIPOS_DTE_PERMITIDOS = {33, 39, 41, 52, 56, 61}` (L10) — **no incluye 34**, aunque el motor sí lo emite.

#### `envio.ts` — sobre y transporte
- **API:** `generateEnvioXml(dtes, config, rutEnvia, rutReceptor = '60803000-K')`, `enviarAlSII(xml, fileName, token, environment)`.
- **Salidas:** XML `EnvioDTE_v10.xsd` o `EnvioBOLETA_v11.xsd` (decide por los tipos presentes: si todos son 39/41 → `EnvioBOLETA`); transporte `multipart/form-data` con `rutSender/dvSender/rutCompany/dvCompany/archivo`.
- **Dependencias:** `./signer`, `./encoding`, `./recepcion`, `./rut`; `fetch`, `FormData`, `Blob`, `AbortSignal.timeout` (Node 18+/edge-compatible).
- **Tests:** `certificacion_envio` (17), `dte_motor`, `sii_failclosed`.
- **Estado:** **completo.** Reintentos: 5 intentos, backoff 1.5× hasta 10 s, sólo ante error de red o 5xx; 4xx no se reintenta. `FchResol` y `NroResol` son obligatorios (falla antes de armar el sobre).

#### `auth.ts` — semilla y token
- **API:** `class SiiAuth(pfx, password, environment)` con `getToken()`, `enModoMock()`, `setMock()`; helpers `esTokenMock`, `parsearSemilla`, `parsearToken`, `sobreSemilla`, `sobreToken`.
- **Dependencias:** `./signer`, `./soap`.
- **Tests:** `sii_failclosed` (token mock), `certificacion_sii_mock` (indirecto).
- **Estado:** **completo.** Caché de token 15 min; si el PFX no abre, cae a modo MOCK y el motor lo detecta y **bloquea** la emisión real.

#### `aceptacion.ts` — veredicto del SII
- **API:** `consultarEstadoUpload(ambiente, consulta)`, `consultarEstadoDte(ambiente, consulta)`, `sobreEstadoUpload`, `sobreEstadoDte`, `parsearEstadoSii`, `veredictoDesde`.
- **Estado:** **completo.** `consultarEstadoUpload` es el único usado (por `engine.consultarEstadoEnvio`); `consultarEstadoDte`/`sobreEstadoDte` están implementados y **sin consumidores** (ver §5.12). `veredictoDesde` sólo afirma `ACEPTADO`/`RECHAZADO` ante `ACEPTADOS`/`RECHAZADOS`; códigos abreviados (`EPR`, `RFR`, `RSC`, `RCT`) quedan `DESCONOCIDO` a propósito.

#### `recepcion.ts`, `audit.ts`, `dte-repository.ts`
- `recepcion.ts`: parseo de `<RECEPCIONDTE>` y `yaFueRecibido()`. **Completo**; 2 tests.
- `audit.ts`: `registrarLlamadaSii` (nunca lanza), `auditarLlamadaSii`, `redactar` (quita `TOKEN=`, `<TOKEN>`, `<Signature>`), `resumirEnvioXml`, `resumirRespuestaSii`, `truncar`. **Completo**, escrito a `sii_logs`; **0 tests directos**.
- `dte-repository.ts`: `listarDocumentos`, `obtenerDocumento`, `listarEventos`, `registrarEvento`, `reclamarReintento` (update optimista sobre `intentos_envio`), `puedeReintentar`, `motivoNoReintentable`, `esConflictoDeUnicidad`, `esConflictoDeIdempotencia`, `camposPersistidosDesdeDte`, `extraerTed`, `normalizarRut`. **Completo**; test `dte_lifecycle` + `dte_api_routes`.

#### `rcof.ts` — consumo de folios
- **API:** `generarRcof(params, signer)` → `{ xml, bytes, id, resumenes }`; `generarRcofXml(params)`; `agregarResumenes(documentos)`; `esTipoRcof(tipo)`; `TIPOS_RCOF = [39, 41, 61]`.
- **Estado:** **completo pero desconectado**: no hay endpoint ni pantalla que lo invoque; sólo `scripts/rcof-validacion.ts`, que exige JDK + Xerces y un PFX de fixtures. 0 tests en Jest.
- **Nota:** `rcof` **no** es libro de compras/ventas. Es el reporte de folios consumidos del período.

#### `pdf417.ts`, `pdf-datos.ts`, `pdf-generator.ts`
- `pdf417.ts`: `generarTimbrePdf417(ted)` → PNG PDF417 (`bwip-js`, 16 columnas, ECC 2, `binarytext` para que loss bytes sean Latin-1). `PDF417_MAX_BYTES = 1113`: un CAF de 2048 bits no cabe.
- `pdf-datos.ts`: `extraerDatosPdf(xmlContent, { nombreTienda?, settings?, metadata? })` → `BoletaPdfData`. Tolera alias `RznSocEmisor/RznSoc` y `GiroEmisor/GiroEmis`.
- `pdf-generator.ts`: `generateBoletaPdf(data)` → `Uint8Array` (jsPDF, 80×200 mm). Título según tipo (39/41 boleta, 33 factura, 61 NC, 56 ND, 52 guía); si el timbre falla, el PDF se emite sin código de barras y sólo deja `console.error`.
- **Dependencias:** `bwip-js`, `iconv-lite`, `jspdf`.
- **Estado:** los tres **completos**; cobertura real sólo en `sii_failclosed` (con `pdf417` mockeado).

#### `env-config.ts`, `emisor-config.ts`
- `env-config.ts`: `loadSiiEnvConfig`, `assertSiiEnvConfig`, `redactarSiiEnvConfig`, `parsearAmbiente`, `ambientePorDefecto`, `normalizarRut`, `SII_BASE_URLS`, `SII_DEFAULT_TIMEOUT_MS`, `SII_ENCRYPTION_KEY_LENGTH`. **Completo**, con 18 casos en `sii-env-config.test.ts`.
- `emisor-config.ts`: `loadEmisorConfig(storeId)` → `EmisorConfig` (RUT, DV, razón social, actividad, resolución, PFX base64, PEM, RUT del certificado, `CafData`, `privateKeyJwk`). **Parcial:** el CAF activo se busca con `.eq('tipo_dte', 39)` hardcodeado (L168) y se rechaza cualquier otro tipo (L202); **sin tests**.

#### `payload-pos.ts`, `test-cases.ts`, utilidades
- `payload-pos.ts`: `payloadDesdeVentaPos(venta)` con `RUT_CONSUMIDOR_FINAL`, prorrateo del descuento por peso y residuo en la línea mayor. **Completo**, **0 tests**.
- `test-cases.ts`: `SII_TEST_CASES` con 9 casos (`B39_AFECTA`, `B39_MULTI_ITEM`, `B39_MIXTA`, `B39_DECIMALES`, `B41_EXENTA`, `F33_AFECTA`, `G52_DESPACHO`, `ND56`, `NC61`) y `getCasoPrueba(id)`. **Completo**; **sin caso 34**.
- `rut.ts`, `encoding.ts`, `fecha-chile.ts`, `xml-text.ts`, `soap.ts`, `types.ts`: utilidades **completas**; `soap.ts`, `fecha-chile.ts` y `xml-text.ts` sin test directo (se ejercitan indirectamente).

#### `certificacion/` — arnés de pruebas
`fixtures.ts` (emisor/receptores/payloads + CAF y certificado **sintéticos generados en memoria**), `mock-sii.ts` (`fetch` falso con 7 escenarios y fallo si el motor intenta salir a internet), `supabase-falso.ts` (Supabase en memoria con RPC y storage), `validacion-estructura.ts` (561 L: reproduce las reglas de los XSD), `asercciones.ts`, `diagnostico.ts` (volcado de artefactos a `test-results/certificacion/`). Estado: **completo**, es infraestructura de test, no de producción.

---

## 3. Tipos DTE efectivamente soportados

Declarados en `types.ts` (`DteHeader.TipoDTE`) y enrutados en `engine.emitirDocumento` (L418-432):

| Tipo | Nombre | Plantilla | Motor | Carga de CAF | Caso de prueba | Estado real |
|---|---|---|---|---|---|---|
| 33 | Factura electrónica | `factura.ts` | ✅ | ✅ | ✅ `F33_AFECTA` | **Soportado** |
| 34 | Factura exenta | `factura_exenta.ts` (máx. 60 líneas) | ✅ | ❌ (`caf-ingest` no lo permite) | ❌ | **Parcial** — emite, pero no se puede cargar un CAF 34 por la API |
| 39 | Boleta electrónica | `boleta.ts` | ✅ | ✅ | ✅ 4 casos | **Soportado** (camino principal del POS) |
| 41 | Boleta exenta | `boleta.ts` (misma plantilla) | ✅ | ✅ | ✅ `B41_EXENTA` | **Soportado** |
| 52 | Guía de despacho | `guia_despacho.ts` | ✅ | ✅ | ✅ `G52_DESPACHO` | **Soportado** |
| 56 | Nota de débito | `nota_debito.ts` | ✅ | ✅ | ✅ `ND56` | **Soportado** |
| 61 | Nota de crédito | `nota_credito.ts` | ✅ | ✅ | ✅ `NC61` | **Soportado** |

**No soportados (ninguna evidencia en código):** 43 (liquidación factura), 46 (factura de compra), 110/111/112 (exportación), 40 (boleta de honorarios), 45 (factura de compra electrónica), boletas de terceros. `validacion-estructura.ts` fija la lista `TIPOS_DTE_VALIDOS = [33, 34, 39, 41, 52, 56, 61]`, consistente con el motor.

**Observación:** los casos de certificación del SII exigen 34 cuando se solicita; hoy esa ruta sólo se puede usar con un CAF cargado por fuera de `ingestarCaf` (script/manual), sin pasar por `/api/sii/caf`.

---

## 4. Matriz de funcionalidades

| Funcionalidad | Existe | Dónde | Evidencia / límite |
|---|---|---|---|
| **CAF** (parseo, validación, cifrado) | ✅ | `caf.ts`, `caf-ingest.ts`, `caf-store.ts` | Cifrado AES-256-GCM (`02:iv:tag:ct`), acepta CBC y plano legacy; valida RUT emisor, tipo, rango y vigencia de 6 meses |
| **TED** (timbre) | ✅ | `ted.ts` | `SHA1withRSA` sobre `<DD>` en ISO-8859-1; CAF de 1024 bits (2048 desborda PDF417) |
| **Firma XMLDSig** | ✅ | `signer.ts` | RSA-SHA1 + C14N inclusiva, `KeyInfo` con `KeyValue` + `X509Data`; valida vigencia del cert |
| **Envío DTEUpload** | ✅ | `envio.ts` | Multipart a `maullin`/`palena`, `EnvioDTE_v10` o `EnvioBOLETA_v11`, 5 reintentos |
| **Consulta de estado** | ✅ | `aceptacion.ts` + `engine.consultarEstadoEnvio` | `QueryEstUp.getEstUp`; `getEstDte` implementado sin uso. **Manual**: no hay scheduler/cron que consulte |
| **Libros compra/venta** | ❌ | — | Sin módulo, sin endpoint, sin tabla |
| **RCV** (registro de compras y ventas) | ❌ | — | Sin menciones en código |
| **Cesión de créditos (AEC)** | ❌ | — | Sin menciones en código |
| **PDF417** | ✅ | `pdf417.ts` + `pdf-generator.ts` | `bwip-js`, 16 columnas, ECC 2, máx. 1113 B; el dibujo en el PDF se silencia ante error |
| **Autenticación SII** | ✅ | `auth.ts` | Semilla + token firmado, caché 15 min, fail-closed si cae a mock |
| **Auditoría** | ✅ | `audit.ts` → `sii_logs`; `dte-repository.registrarEvento` → `sii_document_events` | Dos pistas distintas (ver §5.5) |
| **RCOF (consumo de folios)** | ⚠️ | `rcof.ts` | Genera y firma el XML; **sin API, sin UI, sin test en Jest** |
| **Idempotencia de emisión** | ✅ | `engine.ts` + índice `(store_id, idempotency_key)` | Devuelve el DTE original ante reintento |
| **Reintento de envío** | ✅ | `dte-repository.reclamarReintento` + `/api/sii/documentos/[id]/reintentar` | Claim optimista; 409 si otra petición ganó |
| **Folios offline (POS)** | ⚠️ | `/api/sii/folios/offline` → RPC `reserve_folios` | Reserva en lote; el consumo posterior no actualiza `folio_actual` (ver §5.8) |
| **PDF térmico** | ✅ | `pdf-generator.ts`, `pdf-datos.ts` | 80 mm, título por tipo, timbre, fidelización |

**Superficie HTTP existente:** `POST /api/sii` (emitir), `POST /api/sii/enviar`, `GET /api/sii/estado/[id]`, `GET /api/sii/documentos`, `GET /api/sii/documentos/[id]`, `GET …/pdf`, `GET …/xml`, `POST …/reintentar`, `POST /api/sii/caf`, `POST /api/sii/folios/offline`, `POST /api/sii/sync` (cola POS), `/api/sii/config`, `/api/sii/auth/token`. La certificación **no tiene ruta propia**: la ejecuta el panel `admin/facturacion/pruebas` sobre el catálogo `src/lib/sii/test-cases.ts`.

---

## 5. Deuda técnica visible

**5.1 Normalización de RUT duplicada 5 veces, con semánticas distintas.**
`caf.normalizarRutEmisor` (valida largo y DV), `env-config.normalizarRut` (rechaza <8 caracteres), `dte-repository.normalizarRut` (sólo quita puntos), `emisor-config.normalizarRut` (sólo quita puntos y espacios), `payload-pos.normalizarRut` (valida módulo 11 vía `utils`). Un RUT con DV inválido pasa en `emisor-config` y se rechaza en `payload-pos`.

**5.2 La tabla de hosts está triplicada.**
`soap.SII_HOSTS`, `env-config.SII_BASE_URLS` y dos literales en `envio.urlEnvio` (L127-128). Cambiar de host exige tocar tres archivos; hoy los tres coinciden por casualidad, no por construcción.

**5.3 El ambiente se resuelve en dos lugares que no se hablan.**
`engine` usa `sii_config.environment` (por tienda); `env-config` resuelve `SII_ENV` (por despliegue). `loadSiiEnvConfig().baseUrl` **no lo consume el motor**: `soap.hostSii` y `envio.urlEnvio` leen `SII_BASE_URL` directamente. Consecuencia: si `SII_BASE_URL` apunta a un mock, la auditoría sigue registrando `ambiente: 'certification'` aunque el tráfico no haya ido al SII.

**5.4 Seis plantillas con el bloque `<Detalle>` y `<Referencia>` copiado.**
~40 líneas idénticas por plantilla (`NroLinDet`, `IndExe`, `NmbItem`, `QtyItem`, `PrcItem`, `MontoItem`). Un cambio de formato de línea obliga a seis ediciones y ya hay divergencias: sólo `boleta.ts` y `factura_exenta.ts` emiten `<Unmd>`, y `factura.ts`/`guia_despacho.ts`/`nota_credito.ts` ponen valores por defecto inventados (`'CLIENTE FACTURA'`, `'DIRECCION'`, `'SANTIAGO'`) cuando falta el dato del receptor.

**5.5 Dos pistas de auditoría en paralelo.**
`engine.logEvent` escribe `sii_logs` con `event_type = EMISSION_REQUEST|EMISSION_SUCCESS|EMISSION_FAILURE|STATUS_QUERY`, mientras `dte-repository.registrarEvento` escribe `sii_document_events` (`EMISION`, `ENVIO`, `TRANSICION_ESTADO`…). El motor **nunca** escribe `sii_document_events`: sólo lo hacen `documentos/route.ts` y `reintentar/route.ts`. El historial de un documento depende de por qué endpoint entró.

**5.6 El modo `test` escribe una firma que no es XMLDSig.**
`engine.emitirDocumento` inserta `<Signature>MOCK_SIGNATURE</Signature>` dentro de `<Documento>` (L438) y `MOCK_ENVIO_SIGNATURE` dentro de `<SetDTE>`. Esos XML quedan en `sii_documents` y en el bucket `sii-xml-archive`. Sólo un chequeo de ambiente (`environment === 'production'`) impide que se persistan como válidos; un `metadata.test` mal pasado en certificación produce documentos con apariencia legal y firma nula.

**5.7 El folio preasignado no se consume.**
En `emitirDocumento`, si `payload.Encabezado.Folio > 0` se valida que exista CAF para ese folio (L356-370) pero **no** se toca `sii_folios.folio_actual`. El folio sólo "se gasta" cuando se pide por el RPC `get_next_folio`. La única protección contra reemitir el mismo folio es el índice único `(rut_emisor, tipo_dte, folio)` de la migración 041 — es decir, el error se descubre al insertar, no antes de firmar.

**5.8 `liberarFolio` es best-effort.**
Si la emisión falla después de reservar, `liberarFolio` hace un `update … eq('folio_actual', reservado + 1)` y ante error sólo hace `console.error` (L189-191). Un fallo de red deja el folio gastado sin rastro más que el log del proceso.

**5.9 `emisor-config.ts` y `caf-ingest.ts` no coinciden con `types.ts`.**
`emisor-config` exige CAF tipo 39 (L168, L202); `caf-ingest` acepta 33/39/41/52/56/61 y omite 34; `types.ts` declara siete tipos. Tres listas distintas de "tipos válidos" en el mismo directorio.

**5.10 Multi-tenancy: el motor construye su propio cliente service-role.**
`SiiEngine` crea `createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)` en el constructor (L89-92) y salta RLS; el aislamiento depende de que **cada** consulta filtre `.eq('store_id', …)` a mano. Hoy lo hace en emisión, envío y consulta (y hay comentarios explícitos sobre el bug que se corrigió), pero es una invariante sin tipo que la compiler no protege. Además `get_next_folio` es `SECURITY DEFINER` y recibe `p_store_id` como parámetro: no verifica que el caller pertenezca a esa tienda, así que la garantía vive en el cliente.

**5.11 `eval('require')` para cargar `node:crypto`.**
Aparece en `ted.ts` (L133, L138) y `caf.ts` (L301, L304) para esquivar el bundler. Funciona en Node y falla opacamente en edge/runtime sin `require`; la dependencia no es visible para el empaquetador ni para el análisis estático.

**5.12 Código implementado sin consumidor.**
`aceptacion.consultarEstadoDte` / `sobreEstadoDte` (parámetros tomados del WSDL vivo, pero sin ningún invocador), `rcof.ts` completo (sólo lo llama un script con JDK), `enviarBoletaAlSII`/`emitirBoleta` (alias de compatibilidad) y `SiiAuth.setMock` (definido y sin ningún llamador).

**5.13 Dependencia no declarada.**
`certificacion/validacion-estructura.ts` importa `@xmldom/xmldom`, que **no está en `package.json`**: llega como dependencia transitiva de `xml-crypto` (verificado en `package-lock.json`). Un bump de `xml-crypto` puede romper la suite de certificación sin que nadie lo note.

**5.14 La consulta de estado no tiene quién la ejecute.**
No hay cron ni cola: un DTE queda en `ENVIADO` hasta que un humano abra el historial y pulse "consultar". `vercel.json` no declara `crons`.

**5.15 Documentación previa desactualizada (no es deuda de código, pero engaña).**
`docs/arquitectura/sii/DOCS_TECNICOS_FINAL.md` afirma: (a) que el PDF usa un "código QR reglamentario" — es **PDF417**; (b) que `templates/` cubre sólo 39, 33 y 52 — hay seis plantillas; (c) que el cifrado es AES-256-CBC — el formato actual es **GCM**; (d) que el POS importa `ted.ts` directamente — ya no lo hace. Este inventario reemplaza esas afirmaciones; conviene corregir el doc antiguo o marcarlo como histórico.

---

## 6. Cómo leer esto en 60 segundos

1. Todo DTE nace y muere en `engine.ts`; no hay caminos alternativos de emisión.
2. El CAF es la raíz de confianza: define emisor, tipo, rango, vigencia y la llave que firma el TED. Sin CAF válido no hay documento.
3. La firma es XMLDSig RSA-SHA1 con canonicalización inclusiva; por eso `envio.ts` **borra** la firma del `<Documento>` y la vuelve a calcular ya envuelta en el sobre.
4. El SII sólo confirma recepción con `STATUS=0` + `TRACKID`; la aceptación se sabe **sólo** preguntando (`QueryEstUp`), y hoy nadie pregunta solo.
5. `rcof.ts` está listo pero apagado; libros, RCV y cesión no existen.
