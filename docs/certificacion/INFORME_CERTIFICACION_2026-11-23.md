# Informe de certificación DTE — corrida real contra maullín (2026-11-23)

**Emisor:** 21012281-8 — RODRIGO ALEJANDRO NUÑEZ CHAURA
**Ambiente:** certificación SII (`https://maullin.sii.cl`)
**Certificado:** IDOK Firma Electrónica V4, válido 2026-11-16 → 2028-05-26 (RSA 2048, llave privada presente)
**CAF usado:** tipo 39 (boleta electrónica afecta), folios 1–10, `FA=2026-11-16`, firmado por el SII (`FRMA` SHA1withRSA), llave RSA-512
**Fecha de la corrida:** 2026-11-23 (UTC 05:30–06:10)
**Evidencia:** [`docs/certificacion/evidencias/2026-11-23/`](evidencias/2026-11-23/)

---

## 1. Veredicto en una línea

El motor **emite, timbra, firma y sube** documentos al SII con el certificado y el CAF reales, y el SII los **recepciona con `STATUS=0` y `TRACKID`**; pero **no los ingesta**: `QueryEstUp` responde **106 “Usuario sin permiso de envío”**, `QueryEstDte` responde **FAU “DTE No Recibido”** y el WS de Registro/Reclamo devuelve **fecha de recepción vacía**. Falta una habilitación del RUT en el SII (portal), no código nuestro.

Traducción: **no hay aceptación (`EPR`/`ACEPTADOS`) todavía**, y el motivo está identificado y es externo al motor.

---

## 2. Qué se ejecutó (con evidencia real)

| # | Paso | Resultado real | Evidencia |
|---|---|---|---|
| 1 | Autenticación `CrSeed.getSeed` → firma de semilla → `GetTokenFromSeed` | `ESTADO 00`, **“Token Creado”**, token de 13 chars | [`01-getSeed.response.xml`](evidencias/2026-11-23/01-getSeed.response.xml), [`03-getToken.response.xml`](evidencias/2026-11-23/03-getToken.response.xml), [`veredicto-auth.json`](evidencias/2026-11-23/veredicto-auth.json) |
| 2 | Envío del set de 3 boletas (afecta / multi-ítem / mixta), folios 1–3 | **RECHAZADO `STATUS 7`** — el SII validó esquema y detectó `<RE>undefined</RE>` en el `<DD>` del TED | [`envio-1/B39-AFECTA-F1.respuesta-sii.txt`](evidencias/2026-11-23/envio-1/B39-AFECTA-F1.respuesta-sii.txt) |
| 3 | Reenvío tras corregir el `<RE>` | **`STATUS 0` + TRACKID** para folios 1, 2 y 3 | [`envio-2/bitacora-corrida.json`](evidencias/2026-11-23/envio-2/bitacora-corrida.json) |
| 4 | Camino real del motor (`initForStore` → `emitirBoleta` → `enviarBoletaAlSII`), folio 4 | Documento **persistido** (`estado=ENVIADO`, `track_id=0264314116`) | [`engine-e2e-…/documento-final.json`](evidencias/2026-11-23/engine-e2e-2026-11-23T05-42-38/documento-final.json) |
| 5 | Envío con carátula y referencias de set corregidas, folio 5 (XSD local **PASS**) | **`STATUS 0` + TRACKID** `0264314240` | [`envio-set-f5/`](evidencias/2026-11-23/envio-set-f5/), [`dryrun-set-f5b/B39-F5.envio-firmado.xml`](evidencias/2026-11-23/dryrun-set-f5b/B39-F5.envio-firmado.xml) |
| 6 | Consulta de estado (`QueryEstUp`) | `ESTADO 106` — “Usuario sin permiso de envio” (folios 1,2,3,4,5) | [`estado-…/resumen-estados.json`](evidencias/2026-11-23/estado-2026-11-23T06-04-44/resumen-estados.json) |
| 7 | Consulta por documento (`QueryEstDte`) | `FAU` / `ERR_CODE 3` — “Documento No Recibido por el SII” | [`estadodte-…/resumen-estadodte.json`](evidencias/2026-11-23/estadodte-2026-11-23T06-04-51/resumen-estadodte.json) |
| 8 | Verificación independiente con `@devlas/dte-sii` (WS Registro/Reclamo, `consultarFechaRecepcionSii`) | `<return/>` vacío para folios 1–5 → **el SII no registró ninguno** | [`wsreclamo-recepcion.json`](evidencias/2026-11-23/wsreclamo-recepcion.json) |
| 9 | Fail-closed sin CAF utilizable | CAF de otro RUT y folio fuera de rango → error explícito, **cero filas nuevas, `folio_actual` intacto** | [`failclosed-2026-11-23T05-53-16/failclosed.json`](evidencias/2026-11-23/failclosed-2026-11-23T05-53-16/failclosed.json) |

Track ids reales obtenidos (recepción, **no** aceptación):

| folio | tipo | track id | estado SII declarado | veredicto real |
|---|---|---|---|---|
| 1 | 39 | `0264314080` | `ENVIADO` | `106` / `FAU` |
| 2 | 39 | `0264314082` | `ENVIADO` | `106` / `FAU` |
| 3 | 39 | `0264314084` | `ENVIADO` | `106` / `FAU` |
| 4 | 39 | `0264314116` | `ENVIADO` | `106` / `FAU` |
| 5 | 39 | `0264314240` | `ENVIADO` | `106` / `FAU` |

---

## 3. Defectos encontrados en el motor y corregidos

Todos se encontraron **corriendo contra el SII real**, no con mocks. La columna “síntoma” es el mensaje textual del SII o el efecto medido.

| # | Sev | Archivo | Defecto | Síntoma | Corrección |
|---|---|---|---|---|---|
| 1 | **P0** | `src/lib/sii/signer.ts:142` | Firmar un nodo raíz (`<getToken>`) insertaba la `<Signature>` como **hermano** del raíz → xml-crypto abortaba. La autenticación real era imposible: todo token salía MOCK. | `Hierarchy request error: Only one element can be added and only after doctype` | Si el nodo referenciado es el elemento raíz, la firma va `append` (último hijo); el resto sigue `after` |
| 2 | **P0** | `src/lib/sii/ted.ts:93` | El `<DD>` del timbre tomaba `RUTEmisor` del payload; si venía vacío escribía literalmente `undefined` | `Linea:53 cvc-pattern-valid: Value 'undefined' is not facet-valid … element 'RE'` | Fallback al `RE` del CAF + validación de formato (`\d+-[\dK]`) antes de timbrar |
| 3 | **P0** | `src/lib/sii/engine.ts:182,550` | El RPC `get_next_folio` incrementa `folio_actual` **antes** de validar el CAF; si la validación fallaba, el folio se gastaba sin documento | Medido: `folio_actual` 72 → 73 con emisión fallida | `liberarFolio()` compensatorio y condicional (`folio_actual = reservado+1`) en el `catch` |
| 4 | S1 | `src/lib/sii/envio.ts:74` | La carátula del sobre usaba `RutReceptor=66666666-6` (receptor del DTE) en vez del SII | Carátula inválida por diseño | `RutReceptor = 60803000-K` por defecto |
| 5 | S1 | `src/lib/sii/templates/boleta.ts:20` | `<CodRef>`/`<RazonRef>` se escribían dentro de `<IdDoc>` y los bloques `<Referencia>` también; el XSD no lo permite | `cvc-complex-type.2.4.a: … a partir del elemento 'CodRef'` | Referencias (incluido el marcador `SET`/`CASO-n`) como bloques `<Referencia>` después de `<Detalle>`; `NroLinRef` secuencial |
| 6 | S2 | `src/lib/sii/aceptacion.ts:51` | El parser de estado leía solo `<GLOSA>`; las consultas del SII usan `<GLOSA_ESTADO>`/`<GLOSA_ERR>` | Diagnóstico “sin glosa” justo cuando el SII explicaba el 106 | Fallback a `GLOSA_ESTADO` y `GLOSA_ERR` |

**Regresiones:** `tsc --noEmit` en `src/` → 0 errores. Harness offline `dte-parity`: XSD **9/9 + lote + control**, paridad contra oráculo **0 FAIL / 5**, e2e de emisión **20/20**.

---

## 4. Qué quedó pendiente y por qué (bloqueadores)

### 4.1 Bloqueador principal — habilitación del RUT en el SII (`106`)

- `DTEUpload` **valida esquema y firma** (rechazó con `cvc-pattern-valid` el primer intento y aceptó el resto con `STATUS=0`), pero el documento **nunca entra a la base del SII**.
- Tres fuentes independientes coinciden: `QueryEstUp` = `106 “Usuario sin permiso de envío”`; `QueryEstDte` = `FAU / Documento No Recibido`; WS Registro/Reclamo = fecha de recepción vacía.
- Causa según la documentación pública del SII y de terceros ([LibreDTE](https://www.libredte.cl/blog/2021-02-15-error-rut-no-autorizado-a-firmar.pdf), [manuales de integración](https://github.com/leguminozo/enjambre-legado/blob/main/docs/SII_CERTIFICACION.md), [nota de Odoo](https://www.odoo.com/documentation/saas-19.3/es/applications/finance/fiscal_localizations/chile.html)): el titular del certificado **no está habilitado para representar/enviar por ese RUT** en ese ambiente, o el RUT no completó la postulación. Es una acción **en el portal del SII**, no un cambio de código.
- Coincide con el handoff del 2026-11-19: *“el dueño está esperando la verificación del SII”*.

**Quién lo destraba:** el dueño, con el certificado en mano, en `maullin.sii.cl` → Administración de usuarios/permisos (habilitar firma y envío de DTE para el RUT 21012281-8) y confirmar el estado de la postulación de certificación.

### 4.2 Sin CAF real para los demás tipos de documento

En `sii_folios` hay 6 CAF, pero **5 son mock del seed** (`RE=76123456-7`, `RS=Austral Market Test`, `FRMA=MOCK_SIGNATURE`, vencidos el 2026-11-01): tipos 33, 41, 52, 56 y 61. Solo el 39 es real. Sin CAF emitido por el SII no se puede certificar factura, nota de crédito/débito, guía ni boleta exenta — y el motor ahora lo bloquea explícitamente (`LOCAL-RE`, `CAF-3-517`).

### 4.3 Set oficial de pruebas

El “set” que se envió es el del repositorio (4 casos de boleta), **no** el set oficial que el SII entrega al postular (PDF/estructuras con montos y casos exactos). Ese archivo solo se descarga desde la página de certificación del portal con el certificado del emisor; sin él, los montos/casos pueden no calzar con lo que el SII espera aunque la estructura sea válida.

### 4.4 RCOF y “Declarar Avance”

El flujo de certificación de boletas exige además el **RCOF** (Consumo de Folios) del período y la **Declaración de Avance** en el portal. `rcof.ts` existe pero no está cableado al camino de certificación, y la declaración es una acción manual en el portal (requiere login del dueño).

---

## 5. Estado de la base al cierre

- `sii_config` (tienda `c828f16e-…`): `rut_emisor=21012281-8`, `razon_social=RODRIGO ALEJANDRO NUÑEZ CHAURA`, `fch_resol=2026-11-16`, `nro_resol=0`, `acteco=620200`, `environment=certification`. Antes: `rut_emisor` y `razon_social` vacíos, `fch_resol=2024-01-01` (placeholder del seed).
- `sii_folios` tipo 39: `folio_actual=6` (folios 1–5 usados y registrados con su track id).
- `sii_documents`: 5 documentos de certificación (`metadata.certificacion=true`) + los 68 documentos de prueba previos (`metadata.test=true`, `track_id=9999999999`), intactos.
- Antes/después del cambio de configuración: [`pre-estado/`](evidencias/2026-11-23/pre-estado/), [`repair-before.json`](evidencias/2026-11-23/engine-e2e-2026-11-23T05-42-38/repair-before.json), [`repair-after.json`](evidencias/2026-11-23/engine-e2e-2026-11-23T05-42-38/repair-after.json).

Hallazgo de higiene: los 5 CAF mock siguen **activos** en `sii_folios`. El motor los rechaza por RUT/vencimiento, pero deberían pasar a `activo=false` o borrarse para que nadie los confunda con folios utilizables.

---

## 6. Lista de verificación para pasar a producción

Nada de esto se puede saltar; el orden importa.

### 6.1 Habilitación en el SII
- [ ] El RUT 21012281-8 figura habilitado para **firma y envío de DTE** en el portal del SII (certificado asociado como usuario).
- [ ] Postulación de certificación **aprobada** (verificable en la página de certificación de `maullin`).
- [ ] `QueryEstUp` sobre un envío de prueba devuelve `EPR`/`RPR` y `QueryEstDte` devuelve `DOK` — **no** `106`/`FAU`.

### 6.2 Folios
- [ ] CAF productivos por tipo (33, 39, 41, 52, 56, 61) emitidos por el SII para el RUT productivo.
- [ ] CAF mock (`RE=76123456-7`) fuera de `sii_folios`.
- [ ] Monitor de folios: alerta cuando `folio_actual / folio_hasta > 0.8` y bloqueo al llegar al final (el RPC ya falla, falta la alerta).
- [ ] Rotación: recordar que el CAF vence a los 6 meses de su `FA` (`CAF-3-517`).

### 6.3 Certificado y secretos
- [ ] `.pfx` productivo cargado, cifrado con `SII_ENCRYPTION_KEY` de 32 caracteres del entorno de producción.
- [ ] Rotar la contraseña del PFX que quedó en logs históricos (deuda D-005) y revocar el token Supabase `sbp_…ff0c`.
- [ ] Certificado nuevo antes del 2028-05-26; alerta 60 días antes.

### 6.4 Configuración por ambiente
- [ ] `SII_ENVIRONMENT=production` y endpoints `palena.sii.cl` (DTEUpload + QueryEst*).
- [ ] `fch_resol`/`nro_resol` productivos (los de certificación **no** sirven en producción).
- [ ] Boletas en producción van por **REST** (`apicert`/`rahue`), no por el `DTEUpload` SOAP de certificación — **no implementado** (ver §7).

### 6.5 Operación
- [ ] Alerta cuando un DTE quede `ENVIADO` sin veredicto por más de 24 h (hoy el estado se consulta a mano).
- [ ] Respaldo del XML firmado + XML de envío + respuesta del SII por documento (hoy va a `sii_documents` y a Storage; verificar retención 6 años).
- [ ] Log de auditoría de cada llamada al SII (`sii_logs`) revisado y sin secretos.
- [ ] Runbook de rechazo: qué hacer cuando el SII responda `RFR` (firma), `RSC` (esquema), `RCT` (carátula).

### 6.6 Cierre de la certificación
- [ ] Set oficial enviado completo y **aceptado sin reparos** (`EPR` + `ACEPTADOS`).
- [ ] RCOF del período enviado y aceptado.
- [ ] Declaración de Avance en `SOK`.
- [ ] Simulación/intercambio/impresos PDF417 si el SII los exige para este RUT.

---

## 7. Pendientes técnicos que este trabajo dejó abiertos

1. **Boletas en producción por REST**: el motor solo habla `DTEUpload` SOAP. Producción de boletas usa la API REST (`pangal`/`rahue`) con token propio. Sin esto, producción de boletas no existe aunque la certificación pase.
2. **RCOF en el camino de certificación**: `rcof.ts` está probado en forma aislada pero no se envía junto al set.
3. **Consulta de estado automática**: `consultarEstadoEnvio` funciona, pero nadie la agenda; los documentos se quedan en `ENVIADO`.
4. **CAF mock activos** en `sii_folios` (higiene).
5. **`test-cases.ts` vs `CERTIFICATION_CASES`** — **RESUELTO (2026-11-23, rama `sii/t_221a0da2`, commit `aafc918`):** el segundo catálogo (`CERTIFICATION_CASES`, con folios hardcodeados 1/2/3) y el endpoint que lo servía se eliminaron; `src/lib/sii/test-cases.ts` (`SII_TEST_CASES`, 9 casos, `Folio: 0`) es la única definición del set de pruebas. Este cierre es posterior a la corrida que documenta el informe.
6. **`getCertificateInfo()` no extrae el RUT** de este certificado (viene en un atributo `serialNumber`/OID no estándar: `undefined=21012281-8`). El wizard muestra RUT vacío. El motor no depende de eso (usa `sii_config`), pero confunde al operador.

---

## 8. Cómo reproducir esta corrida

```bash
cd "C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next"
export TZ=America/Santiago
TSX="../dte-parity/node_modules/.bin/tsx"

$TSX scratch/certificacion-2026-11/00b-preflight.ts          # retrato del estado
$TSX scratch/certificacion-2026-11/01-auth-sii.ts            # semilla + token reales
$TSX scratch/certificacion-2026-11/04-consultar-estado-dte.ts 39 4 11900
```

Los scripts quedan en `scratch/certificacion-2026-11/` (numerados por paso). `08-reconciliar.ts` registra en la base los DTE enviados fuera del motor; sin ese paso, el libro de folios miente (ver hallazgo 3 de la tabla de defectos).

> **Regla que dejó esta corrida:** un DTE enviado al SII **tiene que** quedar persistido con su track id en `sii_documents`. Si se envía por fuera del motor, se concilia o el folio se reemite por error.
