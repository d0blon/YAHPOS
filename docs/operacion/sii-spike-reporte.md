# Spike SII — Reporte final: motor propio vs engines open source

**Fecha:** 2026-11-23 · **Autor:** agente de ingeniería (spike solicitado por el dueño del producto)
**Estado:** completo · **Alcance:** análisis estático y de documentación. No se ejecutó código de producción ni se modificó `engine.ts`.
**Rama/árbol analizado:** `backend/t_4cf2070e` @ `c32d1c2` (working tree con cambios SII sin commit).
**Insumos consolidados:** `docs/operacion/sii-spike-inventario-propio.md` (inventario del motor), `docs/operacion/sii-spike-engines-externos.md` (análisis de los 3 repos) y `docs/operacion/sii-spike-riesgos-integracion.md` (31 riesgos, suite ejecutada). Este reporte no los reemplaza: los resume y decide.

> **Cómo leer este documento.**
> Dueño del producto: lee **§1 (resumen ejecutivo)** y **§5 (recomendación)**; con eso decide.
> Equipo: usa **§3 (tabla de gaps)** como backlog priorizado y **§4 (licencias)** antes de copiar código de terceros.
> Evidencia y método: **§7**.

---

## 1. Resumen ejecutivo

1. **Sí: el motor propio va por buen camino y hoy es el activo más valioso del proyecto, no el problema.**
2. Contra el SII real ya **recepciona**: 5 boletas con `STATUS 0` + `TRACKID`, autenticación `CrSeed`/`GetTokenFromSeed` y consultas de estado funcionando, con **6 defectos de protocolo corregidos** el 2026-11-23.
3. Lo que falta para pasar de "recepcionado" a "aceptado" **no es código**: es la habilitación del RUT emisor en el SII (`106 Usuario sin permiso de envío`), una gestión del dueño en el portal.
4. La emisión está implementada para **7 tipos** (33, 34, 39, 41, 52, 56, 61) con firma XMLDSig, TED, sobre y PDF417; los huecos reales son **libros IECV, RCV, cesión AEC** y **5 tipos** (43, 46, 110, 111, 112), más el 34 que hoy no puede cargar CAF.
5. **Ningún engine externo reemplaza al motor:** `emisso-sii` es un SDK 0.1.1 con el núcleo DTE en stubs (`Not implemented`); `ruraldte-engine` es una librería *stateless* sin persistencia, multi-tenant ni folios atómicos; LibreDTE es PHP + AGPL y contamina el SaaS si se embebe.
6. **Recomendación: mantener el motor propio y vendorizar piezas concretas** — ruraldte (Apache-2.0) para libros/AEC/tipos de exportación/pre-flight; emisso (MIT) sólo para RCV, con salvedad por `playwright-core`. No migrar.
7. Esfuerzo estimado: **2 sprints** para boletas+facturas operativas (incluye baseline verde, RCOF y pre-flight); **+2 sprints** para RCV, libros IECV y cierre de tenancy/folios.
8. **Antes de sumar clientes:** la suite está **roja (128/130)** y CI `main` también; arreglar el baseline y el corpus dorado es P0 y cuesta días, no semanas. Decisión que se pide: autorizar la habilitación del RUT en el SII y la vendorización Apache/MIT.

---

## 2. Matriz de comparación

Leyenda: ✅ implementado y verificado · ⚠️ parcial o con salvedad · ❌ ausente o no funcional.

| Funcionalidad                                  | Motor propio (YAHPOS)                                                                                                             | emisso-sii (MIT)                                                                                                      | ruraldte-engine (Apache-2.0)                                                               | LibreDTE Core (AGPL)                                         |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| **CAF** (parseo, validación, custodia, folios) | ✅ Parser+validación+ingesta cifrada+reserva atómica (`029_reserve_folios.sql`). CAF real sólo tipo 39; `caf-ingest` rechaza el 34 | ❌ `parseCaf`/`requestFolios` son stubs                                                                                | ⚠️ Usa y pide CAF (`sii-folios.ts`), pero no persiste ni asigna folios atómicamente        | ✅ Gestión completa de CAF y folios                           |
| **TED** (timbre)                               | ✅ RSA SHA-1 real; `<RE>` corregido contra el SII                                                                                  | ❌ Sin módulo; `applyTimbre` stub                                                                                      | ✅ `boleta-ted.ts`, verificado contra XSD y round-trip                                      | ✅                                                            |
| **Firma XMLDSig**                              | ✅ `xml-crypto@6`, C14N; autenticación real exitosa                                                                                | ⚠️ Sólo firma la semilla de autenticación (`auth/xml-dsig.ts`); `signDte` stub                                        | ✅ C14N propia sobre el árbol (no regex), tests RSA reales                                  | ✅                                                            |
| **DTEUpload**                                  | ✅ `EnvioBOLETA` + `EnvioDTE`, multipart a Maullín/Palena; `STATUS 0`+`TRACKID` reales                                             | ❌ `uploadDte` stub                                                                                                    | ✅ Canales legacy y REST, con polling de estado                                             | ✅                                                            |
| **Estado SII** (QueryEstUp/EstDte, track)      | ✅ `QueryEstUp`, `QueryEstDte`, WS Registro/Reclamo (`aceptacion.ts`)                                                              | ❌ `queryUploadStatus`/`queryDteStatus` stubs                                                                          | ✅ `sii-watch.ts`, `sii-status.ts`, parsers tolerantes                                      | ✅                                                            |
| **Libros** (IECV ventas/compras, guías)        | ⚠️ Sólo RCOF: se arma y valida contra XSD, **no se firma ni se envía**; sin IECV                                                  | ❌ No existe                                                                                                           | ✅ Los 3 libros + consumo de folios                                                         | ✅                                                            |
| **RCV** (consulta compras/ventas)              | ❌ No existe                                                                                                                       | ✅ Único módulo realmente implementado: resumen, detalle y CSV vía portal (468 líneas)                                 | ❌ No lo incluye (sí intercambio Ley 19.983)                                                | ✅                                                            |
| **Cesión AEC** (factoring)                     | ❌ No existe                                                                                                                       | ❌ No existe                                                                                                           | ✅ `aec.ts` + `Cesion_v10.xsd`                                                              | ✅                                                            |
| **PDF417** (timbre impreso)                    | ✅ `bwip-js` byte mode, límite 1113 B; **falta test de decodificación**                                                            | ❌ `generateDtePdf` stub                                                                                               | ✅ pdf-service; test con `zxing-wasm` que decodifica al TED original                        | ✅                                                            |
| **Tests**                                      | ✅ 160 casos declarados; última corrida **130: 128 verdes, 2 rojos** (R-24) + evidencia real del 2026-11-23                        | ⚠️ 11 archivos de tests del engine, pero cubren auth/RCV/portal; el núcleo DTE no es testeable porque lanza excepción | ✅ 329 offline (230 motor + 99 PDF): RSA, XSD, PDF417 round-trip                            | ✅ +250 tests, 11 años, CI activo                             |
| **Tipos DTE**                                  | ⚠️ **7** con plantilla: 33, 34, 39, 41, 52, 56, 61. El 34 no puede cargar CAF por API. Faltan 43, 46, 110, 111, 112               | ❌ Declara 10 en el README, pero el builder está sin implementar → **0 operativos**                                    | ✅ **12**: 33, 34, 39, 41, 43, 46, 52, 56, 61, 110, 111, 112                                | ✅ Catálogo completo del SII                                  |
| *Extra:* **multi-tenancy**                     | ✅ Por tienda: `store_id`, RLS, PFX/CAF cifrados, folios atómicos. Pendientes: DEK por tienda y caché de sesión por huella         | ⚠️ Diseño tenant en `sii-api` (Drizzle/Postgres), pero sin DTE funcional; no calza con Supabase                       | ❌ *Stateless* a propósito: credenciales por request, sin custodia ni tenancy               | ⚠️ Librería PHP; el aislamiento queda a cargo del integrador |
| *Extra:* **runtime / integración**             | ✅ Next.js/Node nativo                                                                                                             | ✅ TS/Node (npm), pero v0.1.1                                                                                          | ⚠️ Deno/JSR; funciona en Node, pero imports `.ts` y requiere bundling para Next/serverless | ❌ PHP 8.5; servicio aparte (Docker/API)                      |

**Lectura de la matriz en una frase:** el motor propio ya cubre la cadena crítica de emisión (CAF→TED→firma→sobre→upload→estado→PDF); los externos cubren mejor lo que al motor le falta (libros/AEC/RCV), pero ninguno cubre la operación completa.

---

## 3. Tabla de gaps accionables (backlog)

Esfuerzo: **S** ≤ 1 día · **M** 2–5 días · **L** > 1 semana. Prioridad: **P0** bloquea operar · **P1** requisito del primer cliente · **P2** demanda específica.

| # | Gap | Impacto | Esfuerzo | Prioridad | Propuesta |
|---|---|---|---|---|---|
| G0 | Baseline rojo: 2 tests de 130 fallan y CI `main` está rojo | Cualquier regresión nueva es indistinguible; no hay red para tocar la zona roja | S | **P0** | Implementar: desmarcar `test.failing` (`certificacion_xml.test.ts:230`) y decidir `razonSocial` CN vs `O` (`signer.ts:187-192`); gate: suite y CI verdes |
| G1 | Habilitación del RUT emisor en el SII (`106`) | Sin esto ningún DTE pasa de "recepcionado" a "aceptado"; bloquea toda certificación | S (trámite) | **P0** | **Acción del dueño** en `maullin.sii.cl`: permiso de envío/firma y estado de la postulación. No es código |
| G2 | CAF reales para 33/34/41/52/56/61 | Sólo el 39 puede certificarse; los demás fallan por CAF mock (`RE=76123456-7`) | S/M | **P0** | Dueño solicita los CAF; la ingesta ya existe (`caf-ingest.ts`), falta cargarlos |
| G2b | `caf-ingest` rechaza CAF tipo 34 | La factura exenta existe en el motor pero es inalcanzable por API; promesa comercial que falla | S | **P1** | Implementar: agregar 34 a `TIPOS_DTE_PERMITIDOS` + test ingesta→emisión |
| G3 | Pre-vuelo XSD en el camino de envío | Cada rechazo de esquema **quema un folio irrecuperable** | S | **P0** | Implementar: conectar `validarDte`/`validarEnvio` (ya escritos, 561 líneas) antes de `DTEUpload` |
| G4 | Emisión asíncrona con cola y reintentos | Timeout serverless deja folio quemado y documento sin enviar | M | **P0** | Implementar cola + estado `PENDIENTE_ENVIO`; el reintento idempotente ya existe en `dte-repository.ts` |
| G5 | RCOF firmado y enviado | Obligación mensual de boletas; hoy sólo se construye y valida | M | **P0** | Implementar firma+envío (el firmante existe); probar con el CAF 39 |
| G6 | RCV (compras/ventas) | El contador lo pide el mes 1; sin conciliación no hay cierre | M | **P1** | **Adoptar de emisso-sii** (MIT) el módulo `rcv/` **sólo si se acepta `playwright-core`**; si no, cliente HTTP propio con clave tributaria y, mientras tanto, carga manual/CSV |
| G7 | Libros IECV (ventas, compras, guías) | Obligación tributaria y cierre mensual | L | **P1** | **Adoptar de ruraldte-engine** (Apache-2.0) `libro-iecv.ts`/`libro-guia.ts`, portando a Node con tests de paridad XSD |
| G8 | Tipos 46, 110, 111, 112, 43 | Bloquea clientes de compras, exportación y liquidación | M/L | **P1/P2** | **Adoptar de ruraldte-engine** las plantillas; empezar por 46 (factura de compra) y 110 (exportación) |
| G9 | Test round-trip de PDF417 | El SII lee el timbre del papel: un byte distinto = rechazo | S | **P1** | **Adoptar la técnica de ruraldte** (`zxing-wasm`) sólo como dependencia de test |
| G10 | Caché de sesión por huella de certificado + DEK por tienda | Límite de sesiones por RUT y riesgo de fuga de PFX entre tiendas | M | **P1** | Implementar (M4/M5 del plan de diciembre) |
| G11 | Wizard de onboarding (PFX→CAF→resolución→prueba→activar) | Fricción de venta; hoy `sii.enabled` queda en `false` sin flujo que lo active | M | **P1** | Implementar; reutilizar `emisor-config.ts` y `caf-ingest.ts` |
| G12 | Cesión AEC (factoring) | Requerido por clientes B2B; no bloquea el lanzamiento | M | **P2** | **Adoptar de ruraldte-engine** `aec.ts` cuando exista demanda real |
| G13 | Sets de certificación multi-tipo | Certificar los 12 tipos exige sets y pre-check | M | **P2** | **Adoptar las ideas de `cert-tools/` de ruraldte**; el harness propio ya existe |
| G14 | Migración de folios/documentos desde Bsale/Nubox | Sin esto el cliente no cambia de software | L | **P2** | Implementar cuando haya el primer cliente migrando |
| G15 | Folios offline reservados sin consumo ni reconciliación | Huecos no declarados → observación del SII al agotar el CAF; dos terminales pueden chocar después de firmar | M | **P1** | Implementar tabla `sii_folio_reservas` + `consumir_folio` + job que alimente los anulados del RCOF (R-11/R-12) |
| G16 | Sin corpus dorado de XML firmados | Una regresión de bytes en firma/TED sólo aparece como rechazo del SII | M | **P1** | Generar ≥1 XML firmado por tipo y compararlo byte a byte en CI (práctica de ruraldte, sin copiar código) |
| G17 | Archivo legal sobrescribible (`upsert:true`, DELETE para `authenticated`) | Pérdida de evidencia en una fiscalización | M | **P1** | Implementar `upsert:false` + outbox de reintento + object lock/WORM (R-15/R-16/R-17) |
| G18 | Tenancy no probada: cliente service-role, `get_next_folio` sin validar dueño, sin tests negativos | Fuga cross-tenant o consumo de folios ajenos | M | **P1** | Implementar `SiiDataPort` con `storeId` obligatorio + 6 tests negativos + 1 de concurrencia (R-05/R-06/R-10/R-26) |
| G19 | Sin polling de estado: no hay cron ni cola | DTEs quedan en `ENVIADO` hasta que un humano consulta | S | **P1** | Implementar cron/cola de `QueryEstUp` por documento pendiente (`inventario §5.14`) |

### Descartado explícitamente (no entra al backlog)

| Opción | Por qué se descarta |
|---|---|
| Usar emisso-sii como motor | Su núcleo DTE es un stub: `buildDteXml`, `signDte`, `uploadDte`, `applyTimbre` y `generateDtePdf` lanzan `Not implemented` (v0.1.1). Sólo sirve RCV |
| Migrar a LibreDTE | AGPL: embeberla obliga a publicar todo el SaaS bajo AGPL; como servicio aparte suma un runtime PHP/Docker y una dependencia externa |
| Reescribir el motor desde cero | Ya está escrito y probado contra el SII real; el costo está en validar lo que falta, no en reescribir lo que funciona |

---

## 4. Licencias y qué implica en la práctica

| Componente | Licencia | Implicación práctica para YAHPOS |
|---|---|---|
| **Motor propio** | Propietario (sin licencia de terceros) | Sin obligaciones. Se puede cerrar el código y vender el SaaS |
| **emisso-sii** | **MIT** | Copiar, modificar y distribuir permitido, incluso en producto cerrado; sólo conservar el aviso de copyright. **Legalmente seguro**; el riesgo es de calidad (v0.1.1, portal scraping), no legal. Útil sólo para RCV |
| **ruraldte-engine** | **Apache-2.0** | Copiar/modificar en producto cerrado permitido; conservar `LICENSE`, `NOTICE` y `THIRD_PARTY_NOTICES`, marcar archivos modificados y mantener la concesión de patentes. **No** usar la marca "RuralDTE"/logo. Los XSD son del SII (ya declarado en su `NOTICE`) |
| **LibreDTE Core** | **AGPL-3.0** (+ términos de uso) | Si se **embebe** en el proceso del SaaS, todo el código de YAHPOS debe publicarse bajo AGPL y referenciar el proyecto. Consumirla como **servicio HTTP aparte** evita el contagio, pero exige operar PHP/Docker y aceptar sus términos. Existe versión Pro con licencia comercial, no evaluada en este spike |

**Regla operativa propuesta:** ningún código AGPL entra a `src/`. Las piezas Apache/MIT se copian a `src/lib/sii/vendor/<repo>/` con su `LICENSE`/`NOTICE`, cabecera de origen y un test de paridad; así se pueden actualizar o revertir sin contaminar el resto.

---

## 5. Recomendación

### 5.1 Veredicto

**Mantener el motor propio y adoptar piezas. No migrar.**

El motor propio es el único componente que hoy emite, firma, envía y consulta contra el SII real, y además resuelve lo que los externos deliberadamente no resuelven: persistencia, multi-tenancy, folios atómicos, custodia de certificados y auditoría. Migrar implicaría **escribir la capa de plataforma que ya existe** para ganar funcionalidades que se pueden copiar de forma quirúrgica.

### 5.2 Qué adoptar, de dónde y para qué

| Pieza | Origen | Licencia | Para qué | Forma de adopción |
|---|---|---|---|---|
| RCV (resumen/detalle/CSV) | emisso-sii `packages/engine/src/rcv/` | MIT | Consulta de compras/ventas del período | Vendorizar el módulo **sólo si se acepta `playwright-core`** (navegador headless) en el runtime, o correrlo como servicio aparte; si no, escribir un cliente HTTP propio con la clave tributaria y dejar el portal como fallback manual |
| Libros IECV + guías | ruraldte-engine `libro-iecv.ts`, `libro-guia.ts` | Apache-2.0 | Cierre mensual y obligación tributaria | Portar a Node con tests contra los XSD del SII; conservar `NOTICE` |
| Tipos 46/110/111/112/43 | ruraldte-engine `factura-dte.ts` y códigos | Apache-2.0 | Clientes de compras/exportación | Portar plantillas al patrón `templates/*.ts` propio + casos de certificación |
| Cesión AEC | ruraldte-engine `aec.ts` | Apache-2.0 | Factoring B2B | Portar cuando haya demanda; no antes |
| Pre-flight XSD | ruraldte-engine `cert-tools/` (idea) | Apache-2.0 | No quemar folios | Usar el validador propio ya existente; copiar el flujo, no el código |
| Round-trip PDF417 | ruraldte-engine test `zxing-wasm` | Apache-2.0 | Verificar el timbre impreso | Sólo dependencia de test |

### 5.3 Plan propuesto (2 + 2 sprints)

| Orden | Acción | Responsable | Done cuando |
|---|---|---|---|
| 0 | Habilitar el RUT en el SII y solicitar CAF de 33/34/41/52/56/61 | Dueño | `QueryEstUp` deja de responder `106` y hay CAF reales cargados |
| 0a | Baseline verde: 2 tests rojos + CI `main` (G0) | Equipo | `npm run test:ci` y CI en verde |
| 0b | Corpus dorado por tipo (G16) | Equipo | ≥1 XML firmado por tipo compara byte a byte en CI |
| 1 | Pre-flight XSD en el camino de envío (G3) | Equipo | Un XML inválido se rechaza **antes** de reservar folio |
| 2 | Cola de emisión + reintentos (G4) | Equipo | Emisión sobrevive a timeout sin folio quemado |
| 3 | RCOF firmado y enviado (G5) | Equipo | RCOF del mes aceptado por el SII |
| 4 | Primer DTE **aceptado** (no sólo recepcionado): 39 y 33 | Equipo+dueño | `QueryEstDte` devuelve aceptado con track id |
| 5 | Libros IECV (G7) | Equipo | Libro de ventas del mes valida contra XSD y cuadra con los DTE |
| 6 | RCV (G6), primero manual/CSV y luego automatizado | Equipo | RCV del mes visible en el panel y exportable |
| 7 | Tipos 46/110 y AEC según cartera (G8/G12) | Equipo | Caso de certificación por tipo, con CAF real |

**Métrica de éxito del spike:** al final del sprint 4, un DTE real del RUT piloto queda **aceptado** (no sólo con `TRACKID`) y el RCOF del mes queda enviado.

---

## 6. Decisión pendiente para el dueño

### 6.1 Opciones

| Opción | Qué implica | Costo | Riesgo | Veredicto |
|---|---|---|---|---|
| **A. Mantener motor propio + adoptar piezas** | Vendorizar RCV (MIT) y libros/AEC/tipos (Apache); conservar la frontera `SiiEngine`, el schema y los callers actuales | 2 sprints para operar; +2 para libros/RCV | Bajo: se avanza sobre lo ya validado contra el SII | **Recomendada** |
| **B. Fork de ruraldte como núcleo** | Reemplazar el interior del motor por el de ruraldte y reconstruir persistencia, tenancy, folios y custodia | 4–6 semanas | Alto: se pierde la integración multi-tenant y la suite propia (130 casos ejecutados); el motor externo no trae plataforma | No ahora; sólo si mantener el motor se vuelve una carga |
| **C. LibreDTE o API hosted** | Embeber LibreDTE (AGPL) o consumir un servicio por documento | Días de integración + costo mensual/documento | Alto: obligación de abrir el código (AGPL) o pérdida de margen y control | Descartada |

### 6.2 Trade-offs en una línea

- **A** maximiza control y tiempo de mercado, y mantiene el diferenciador técnico; exige disciplina de vendorización y tests de paridad.
- **B** reduce el mantenimiento del protocolo a cambio de rehacer la plataforma y perder la validación real ya lograda.
- **C** es la más rápida de integrar, pero la más cara a escala y la única con riesgo legal directo (AGPL) o dependencia de un tercero.

### 6.3 Qué se necesita del dueño para avanzar

1. **Habilitar el RUT 21012281-8 en el SII** (permiso de envío/firma y postulación de certificación). Es el único bloqueador externo: detiene la certificación (G1/G2) y la puesta en producción.
2. **Solicitar los CAF reales** de 33, 34, 41, 52, 56 y 61 (hoy sólo hay CAF real del 39).
3. **Aprobar la vendorización** de piezas Apache-2.0/MIT con el protocolo de `LICENSE`/`NOTICE` descrito en §4.
4. **Definir la cartera inmediata:** ¿primeros clientes son boleta (39), factura (33/61) o exportación (110)? Eso ordena G8 y G12.
5. **Validar con contador** el formato de RCV y libros antes de prometer cierre mensual (G6/G7).
6. **Decidir `razonSocial` del certificado:** ¿sale del campo `O` (organización) o del prefijo del `CN`? Es el test rojo de G0 y define si se corrige código o expectativa.
7. **Priorizar los gates de tenancy/folios/archivo (G15–G18) antes de sumar tiendas.** Es la línea entre "funciona" y "es auditable"; no requiere tocar la zona roja, pero sí tiempo de ingeniería.

---

## 7. Evidencia, método y limitaciones

### 7.1 Método

- Lectura estática de `src/lib/sii/**` (44 archivos, ~8.561 líneas), migraciones `supabase/migrations/029…041`, tests y docs del repo.
- Contraste con los documentos hermanos del spike: `sii-spike-inventario-propio.md` (módulo→estado), `sii-spike-engines-externos.md` (licencias, versiones, piezas reutilizables) y `sii-spike-riesgos-integracion.md` (31 riesgos; ejecutó la suite: 130 casos, 128 verdes, 2 rojos).
- Lectura de los README, árboles de archivos y código de `emisso-sii` (v0.1.1), `ruraldte-engine` (v0.6.2) y LibreDTE Core en GitHub/JSR, al 2026-11-23.
- No se ejecutó código de producción, no se envió nada al SII y no se modificó `engine.ts`.

### 7.2 Evidencia local (motor propio)

| Afirmación | Archivo / referencia |
|---|---|
| TED se genera para todo DTE emitido | `src/lib/sii/engine.ts:405-409` |
| Sobre `EnvioBOLETA` vs `EnvioDTE` | `src/lib/sii/envio.ts:79-80` |
| Upload real a Maullín/Palena | `src/lib/sii/envio.ts:121-130` |
| `STATUS 0` + `TRACKID` = recepción | `src/lib/sii/recepcion.ts:28-40` |
| Consulta de estado | `src/lib/sii/aceptacion.ts:121-135`, `engine.ts:770` |
| PDF417 byte mode / límite 1113 B | `src/lib/sii/pdf417.ts:20-44` |
| RCOF sólo 39/41/61 y sin envío | `src/lib/sii/rcof.ts:21`; sin API/UI, sólo un script externo lo invoca |
| Folios atómicos por tienda | `supabase/migrations/029_reserve_folios.sql:7-59` |
| Multi-tenant/RLS | `supabase/migrations/038_multi_tenant_hardening.sql` |
| 160 casos declarados; 130 ejecutados (128/2) | 11 archivos en `src/lib/sii/__tests__` y `src/__tests__/unit/sii*`; corrida registrada en `sii-spike-riesgos-integracion.md` §1.7 |
| Evidencia real 2026-11-23 (5 boletas, 106, 6 fixes) | `BITACORA.md` (entrada 2026-11-23) y `docs/certificacion/INFORME_CERTIFICACION_2026-11-23.md` |

### 7.3 Evidencia externa

| Afirmación | Fuente |
|---|---|
| emisso: MIT, v0.1.1, DTE en stubs | `github.com/emisso-ai/emisso-sii` → `packages/engine/src/dte/index.ts:11,24,37,48,59`; `folios/index.ts:8-44`; `estado/index.ts:8-42` |
| emisso: RCV implementado | `packages/engine/src/rcv/index.ts:245-467` |
| ruraldte: Apache-2.0, 12 tipos, 3 libros, AEC, PDF417, 329 tests | `github.com/happier-milo/ruraldte-engine` README y `deno.json` (repo 0.6.2; JSR publicado 0.4.2): `./libro-iecv`, `./libro-guia`, `./aec`, `./cert-harness` |
| ruraldte: stateless, sin tenancy ni folios atómicos | README, sección "Lo que este motor NO hace" |
| LibreDTE: AGPL, PHP, +250 tests, contagio al embeber | `core.libredte.cl` y `github.com/libredte/libredte-lib-core` README |

### 7.4 Limitaciones

- El análisis de emisso/ruraldte es estático y sobre la rama `main` al 2026-11-23; puede cambiar con nuevas releases.
- El conteo de casos declarados es por grep de `it(`/`test(`; la corrida citada (130 casos, 128/2) la ejecutó el spike de riesgos, no este documento.
- No se verificó el estado de la habilitación del RUT en el SII: eso requiere al dueño y el portal.
- El working tree del repo tiene cambios sin commit de otros workstreams; este documento no los modifica.

---

## 8. Apéndice — Glosario mínimo

- **CAF:** Código de Autorización de Folios; rango + llave que el SII entrega al emisor.
- **TED:** Timbre Electrónico DTE; firma del `<DD>` con la llave del CAF, impresa como PDF417.
- **RCV:** Registro de Compras y Ventas; los documentos del período, propios y recibidos.
- **IECV:** Libro de Compras/Ventas electrónico; la declaración mensual de los libros.
- **RCOF:** Reporte de Consumo de Folios; obligación mensual de boletas.
- **AEC:** Autenticación Electrónica de Cesión; habilita el factoring de facturas.
- **DTEUpload:** endpoint legacy del SII que recibe el sobre firmado y devuelve `STATUS`+`TRACKID`.
