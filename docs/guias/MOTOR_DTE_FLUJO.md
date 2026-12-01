# Motor DTE — flujo y estado

Documento corto de referencia. El motor vive en `src/lib/sii/` y **no** depende de un
proveedor externo de facturación.

## Inventario

| Archivo | Responsabilidad |
|---|---|
| `engine.ts` | Orquestador: folio → CAF → TED → XML → firma → persistencia → envío → veredicto. **Zona roja**. |
| `templates/boleta.ts` (39/41), `factura.ts` (33), `factura_exenta.ts` (34), `guia_despacho.ts` (52), `nota_debito.ts` (56), `nota_credito.ts` (61) | XML del `<DTE>` por tipo. |
| `ted.ts` | Timbre electrónico `<TED>`: arma el `<DD>` en orden SII, pliega a ASCII y firma RSA-SHA1 con la llave del CAF. |
| `signer.ts` | XMLDSig (enveloped + C14N) con el `.pfx`; `KeyInfo` con `KeyValue` + `X509Data`. |
| `envio.ts` | Sobre `EnvioDTE`/`EnvioBOLETA`, carátula, re-firma de cada `Documento` ya envuelto y POST multipart a `DTEUpload`. |
| `caf.ts` / `caf-ingest.ts` / `caf-store.ts` | Parser de CAF, llave privada (PEM o componentes), vigencia de 6 meses, cifrado en reposo. |
| `auth.ts` / `soap.ts` | `CrSeed.getSeed` + `GetTokenFromSeed.getToken` (SOAP), hosts por ambiente, fail-closed por `<ESTADO>`. |
| `recepcion.ts` | Parsea `RECEPCIONDTE`: sólo `STATUS=0` **y** `TRACKID` es recibido. |
| `aceptacion.ts` | `QueryEstUp.getEstUp` / `QueryEstDte.getEstDte`: veredicto (`ACEPTADOS`/`RECHAZADOS`), nunca adivinado. |
| `rcof.ts` | Resumen de consumo de folios (`ConsumoFolio`), tipos 39/41/61. |
| `pdf-generator.ts` / `pdf417.ts` / `pdf-datos.ts` | Representación impresa 80 mm y timbre PDF417 (el SII lee el código impreso). |
| `encoding.ts` / `fecha-chile.ts` / `rut.ts` / `xml-text.ts` | ISO-8859-1, hora de Chile, RUT, escape de texto. |

## Flujo de emisión

```
POS/API
  └─ SiiEngine.emitirDocumento(payload, storeId, metadata)
      1. guard: signer real (salvo metadata.test explícito) y sin metadata.test en producción
      2. calculateTaxes()               afecto: neto = round(Σbruto/1.19); exenta: MntExe = Σ
      3. folio                          preasignado (POS) o RPC get_next_folio (atómico)
      4. validarCafParaEmision()        tipo, rango de folio y vigencia 6 meses — ANTES de timbrar
      5. SiiTedGenerator.generateTed()  <DD> + RSA-SHA1 con la llave del CAF
      6. template por tipo              XML ISO-8859-1 con <TED>
      7. SiiSigner.signXml(Documento)   XMLDSig SHA-1 + C14N
      8. insert sii_documents           estado FIRMADO + archivo latin1 en Storage
  └─ SiiEngine.enviarDocumentoAlSII(id, storeId)
      9. yaFueRecibido()?               con track_id o ENVIADO/ACEPTADO → no reenvía
     10. generateEnvioXml()             sobre + carátula (FchResol/NroResol obligatorios)
     11. re-firma cada Documento dentro del sobre + firma SetDTE
     12. enviarAlSII()                  multipart a maullin (cert) / palena (prod), 5 intentos 5xx
     13. parsearRespuestaRecepcion()    STATUS 0 + TRACKID → ENVIADO; otro STATUS → RECHAZADO_SII
  └─ SiiEngine.consultarEstadoEnvio(id, storeId)
     14. QueryEstUp.getEstUp             veredicto definitivo; EPR no pisa el estado
```

## Tipos soportados

| Tipo | Plantilla | Sobre | XSD |
|---|---|---|---|
| 33 Factura afecta | `factura.ts` | `EnvioDTE_v10` | ✅ |
| 34 Factura exenta | `factura_exenta.ts` | `EnvioDTE_v10` | ✅ |
| 39 Boleta | `boleta.ts` | `EnvioBOLETA_v11` | ✅ |
| 41 Boleta exenta | `boleta.ts` | `EnvioBOLETA_v11` | ✅ (reusa plantilla 39) |
| 52 Guía de despacho | `guia_despacho.ts` | `EnvioDTE_v10` | ✅ |
| 56 Nota de débito | `nota_debito.ts` | `EnvioDTE_v10` | ✅ |
| 61 Nota de crédito | `nota_credito.ts` | `EnvioDTE_v10` | ✅ |

## Qué NO está implementado

- **Libros de compras y ventas** (`LibroCV`): no hay generación ni XSD en el repo. Sólo existe
  `rcof.ts` (consumo de folios), que es otro documento.
- **Boletas en producción por REST** (`pangal`/`rahue`, token propio): el envío usa el canal
  CGI `DTEUpload` en ambos ambientes.
- **Solicitud automática de folios** (`CafSolicitor`): requiere perfil `Solicitar Folios` en el SII.
- **Formato de `FechaEmisionDte`** para `getEstDte`: se pasa tal cual, sin verificar contra el SII.
- `sii_config.acteco` sigue `null` en la base de la tienda piloto; es obligatorio en facturas y
  notas, y el motor falla cerrado si falta.

## Verificación

```bash
cd "E-commerce Project/austral-market-next"
npx jest src/__tests__/unit/dte_motor.test.ts      # 24 casos, incluye XSD con java
npx tsc --noEmit
```

Harness completo (fuera del repo, porque el `tsconfig` incluye `**/*.ts`):

```bash
cd "E-commerce Project/dte-parity"
TZ=America/Santiago npx tsx scripts/validate-xsd.ts        # 9/9 · lote · control
TZ=America/Santiago npx tsx scripts/e2e-emision.ts         # 20/20
TZ=America/Santiago npx tsx scripts/motor-cableado.ts      # 21/21
TZ=America/Santiago npx tsx scripts/firma-golden.ts        # hashes de firma (deterministas)
```

Resultado vigente: **XSD 9/9 · e2e 20/20 · motor-cableado 21/21 · auth 7/7 · aceptación 9/9 ·
TED 3/3 · carátula 7/7 · CAF 10/10 · recepción 12/12 · PDF417 5/5 · PDF datos 5/5 ·
encoding 23/23 · payload POS 19/19**. Detalle en `../dte-parity/REPORTE*.md`.

## Guardarraíles

- **Folios agotados (D-006)**: `get_next_folio` filtra `folio_actual <= folio_hasta` y lanza
  excepción; `reserve_folios` devuelve vacío y la ruta responde 404. El motor traduce a
  `Error obteniendo folio: …` **antes** de timbrar, sin insertar documento.
  El folio se consume en la base al reservarlo: si el INSERT falla, el folio queda quemado
  (no se reutiliza, que es lo que exige el SII, pero se pierde).
- **Firma mock**: `metadata.test: true` genera `MOCK_TED_SIGNATURE` y `<Signature>MOCK…</Signature>`.
  En `environment: 'production'` el motor **lanza excepción** y no emite.
- **CAF**: un CAF vencido, de otro tipo o fuera de rango se detecta antes de timbrar.
- **Recepción ≠ aceptación**: un `TRACKID` sólo significa "recibido". El veredicto se consulta
  con `QueryEstUp` y sólo `ACEPTADOS`/`RECHAZADOS` se escriben.
- **Certificados**: el `.pfx` y los CAF se guardan cifrados (`lib/crypto.ts`); nada productivo
  entra al repositorio.
