# Cobertura de pruebas y casos de certificación SII — revisión

**Fecha:** 2026-11-23 · **Rama de trabajo:** `backend/t_4cf2070e` (árbol compartido, cambios sin commitear)
**Alcance revisado:** `src/lib/sii/**` (motor, plantillas, certificación), catálogo `test-cases.ts`,
su uso desde `src/app/admin/facturacion/pruebas/**` y `src/app/api/sii/**`.
**Zona roja respetada:** `engine.ts` se leyó, no se modificó.

---

## 0. Veredicto en una línea

El módulo tiene una base de pruebas **seria y bien pensada** (criptografía real, XSD, fail-closed, mock
del SII), pero **el 70 % de esa cobertura no existe para el CI**: 9 de las 13 suites SII están sin
commitear, así que la integración continua hoy solo ejerce el **23,5 %** del módulo. Además el
**catálogo de casos de certificación no es el set que el SII entrega** y no puede serlo mientras los
casos estén escritos a mano: el instructivo exige los datos, glosas y montos exactos del set asignado
al contribuyente.

---

## 1. Método (reproducible)

```bash
cd "C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next"

# inventario y estado en git
git status --porcelain src/lib/sii/ src/__tests__/unit/
wc -l src/lib/sii/*.ts src/lib/sii/templates/*.ts src/lib/sii/certificacion/*.ts src/lib/sii/__tests__/*.ts

# cobertura de TODO lo que hoy ejercita el módulo (13 suites)
npx jest src/lib/sii \
  src/__tests__/unit/{dte_api_routes,dte_motor,sii_engine,sii_failclosed,sii-caf-ingest,sii-env-config}.test.ts \
  --coverage --collectCoverageFrom='src/lib/sii/**/*.ts' \
  --coveragePathIgnorePatterns='/__tests__/'

# cobertura que ve el CI (solo suites trackeadas)
npx jest src/lib/sii/__tests__/engine_lint_regression.test.ts \
  src/__tests__/unit/{sii_engine,sii_failclosed,sii-caf-ingest}.test.ts \
  --coverage --collectCoverageFrom='src/lib/sii/**/*.ts' \
  --coveragePathIgnorePatterns='/__tests__/'
```

Tamaño del módulo: **5.390 líneas** de producción en `src/lib/sii` (sin `__tests__`) más **1.505** en
`src/lib/sii/certificacion/` (fixtures, validadores, mock del SII): **6.895** en total.

---

## 2. Cobertura medida

### 2.1 Lo que existe en el árbol de trabajo

**13 suites · 240 pruebas (239 ✓ + 1 `todo`)**

| Métrica | Valor |
|---|---|
| Statements | **69,82 %** (1.703/2.439) |
| Branches | **61,09 %** (1.635/2.676) |
| Functions | **74,32 %** (246/331) |
| Lines | **73,66 %** (1.622/2.202) |

### 2.2 Lo que ejecuta el CI hoy

Solo 4 de esas 13 suites están en git (`engine_lint_regression`, `sii_engine`, `sii_failclosed`,
`sii-caf-ingest`): **45 pruebas**.

| Métrica | Árbol de trabajo (13 suites) | CI real (4 suites) | Brecha |
|---|---|---|---|
| Statements | 69,82 % | **23,53 %** | −46,3 pp |
| Branches | 61,09 % | 16,47 % | −44,6 pp |
| Functions | 74,32 % | 16,01 % | −58,3 pp |
| Lines | 73,66 % | 25,43 % | −48,2 pp |

### 2.3 Archivos sin ninguna cobertura (807 líneas, 11,7 % del módulo)

| Archivo | Líneas | Qué queda sin probar |
|---|---|---|
| `rcof.ts` | 394 | Generación completa del **Reporte de Consumo de Folios** (obligatorio en la certificación de boletas) |
| `emisor-config.ts` | 241 | Resolución de la configuración del emisor por tienda (RUT, giro, acteco, resolución) |
| `payload-pos.ts` | 126 | Construcción del payload DTE desde el POS (el camino real de una venta) |
| `pdf417.ts` | 46 | Timbre en representación PDF417 (**etapa de muestras de impresión**) |

### 2.4 Archivos con cobertura baja y por qué importa

| Archivo | Stmts | Riesgo concreto |
|---|---|---|
| `validacion-estructura.ts` | 60,5 % | `validarDte` **no valida el contenido de `<Referencia>`** (sólo el orden de sus bloques) y `validarRcof` (líneas 489-560) no se ejecuta nunca: un RCOF inválido pasaría el gate |
| `fecha-chile.ts` | 44,4 % | `formatFechaDDMMYYYY` (usado en consultas SOAP) sin pruebas |
| `caf-store.ts` | 63,6 % | Persistencia del CAF en la base |
| `diagnostico.ts` | 30,4 % | Volcado de evidencia cuando un caso falla (el mecanismo que produce `test-results/certificacion/`) |
| `pdf-generator.ts` | 69,5 % | Rutas de error y de documento sin TED |
| `asercciones.ts` | 75 % | `exigirRcofValido` sin pruebas |

### 2.5 Mapa prueba → módulo

| Suite | Módulos que ejercita |
|---|---|
| `certificacion_xml.test.ts` | plantillas 33/34/39/41/52/56/61, `engine.calculateTaxes`, `validarDte` |
| `certificacion_firma_timbre.test.ts` | `signer`, `ted`, `caf` (rango/tipo/emisor/vigencia), XMLDSig |
| `certificacion_envio.test.ts` | `envio` (carátula, sobre, firmas, multipart), `encoding`, `rut` |
| `certificacion_sii_mock.test.ts` | flujo emitir→enviar→consultar contra `mock-sii`, `aceptacion`, `recepcion` |
| `certificacion_catalogo.test.ts` *(nueva, esta revisión)* | `test-cases.ts`, las 6 plantillas, `engine.calculateTaxes`, `validarDte` |
| `dte_lifecycle.test.ts` | `dte-repository` (reintentos, unicidad, listado), `audit` (redacción de secretos) |
| `engine_lint_regression.test.ts` | invariantes estáticas de `engine.ts` |
| `__tests__/unit/sii_engine`, `dte_motor` | motor con Supabase falso |
| `__tests__/unit/sii_failclosed` | `pdf417`, `pdf-generator`, `pdf-datos` (camino fail-closed del PDF) |
| `__tests__/unit/sii-caf-ingest` | `caf-ingest` (cifrado AES-256-GCM del CAF en reposo) |
| `__tests__/unit/sii-env-config` | `env-config` (contrato SII_ENV/SII_BASE_URL) |
| `__tests__/unit/dte_api_routes` | rutas `api/sii/documentos`, `[id]`, `[id]/reintentar` |

---

## 3. Hallazgos

### H-1 · P0 · La cobertura SII no llega al CI

`git status --porcelain src/lib/sii/` muestra **10 archivos modificados y 10 sin trackear**, entre
ellos 9 de las 13 suites y 4 módulos (`audit.ts`, `dte-repository.ts`, `env-config.ts`,
`templates/factura_exenta.ts`) más toda la carpeta `certificacion/`. El CI corre sobre el HEAD
commiteado: no ve ni las pruebas ni los arreglos P0 del informe del 2026-11-23 (el que arregló
`<RE>undefined</RE>`, la firma del nodo raíz y la liberación de folio).
**Riesgo:** cualquiera de esos archivos puede perderse con un `git checkout`/`stash` de otro agente, y
el pipeline verde no dice nada del motor actual.
**Acción:** commitear el trabajo SII en una rama propia (`sii/<tarea>`) antes de cualquier otra tarea.

**Actualizado 2026-11-23:** el trabajo quedó commiteado **localmente** en la rama
`sii/t_221a0da2` (commits `f5318ef` y `aafc918`; 39 archivos, base `2338f5b`). La rama **no se
pusheó**, así que el CI remoto todavía no ve el motor actual y el riesgo de pérdida por
`git checkout`/`stash` en el checkout compartido persiste hasta que se pushee.

### H-2 · P1 · `test.failing` que ya no falla tumba la suite

`certificacion_xml.test.ts:229` conservaba `test.failing('la boleta numera sus referencias 1..n')`
después de que `templates/boleta.ts:26,34` quedara corregido (`NroLinRef = referencias.length + 1`).
Jest 30 lo reporta como **fallo** ("Failing test passed even though it was supposed to fail").
**Corregido en esta revisión:** vuelve a ser `it(...)` con el comentario que explica por qué.

### H-3 · P1 · `getCertificateInfo()` devolvía el nombre de la persona como razón social

`signer.ts:159-201` priorizaba el `CN` sobre el `O`. En un certificado chileno el `CN` es
`"REPRESENTANTE LEGAL-<RUT>"` y la razón social viaja en `O`, así que el wizard mostraba
*"REPRESENTANTE LEGAL"* en vez de la empresa. Además, el RUT real de este emisor viene en un atributo
con OID no estándar (informe 2026-11-23 §7.6: `undefined=21012281-8`), que el código no miraba.
**Corregido:** se prefiere `O` para la razón social y, si `CN`/`OU` no traen RUT, se recorre cualquier
atributo del sujeto. Verificado con la prueba que estaba en rojo.

### H-4 · P1 · El catálogo de casos de certificación no era ejecutado por ninguna prueba

`test-cases.ts` (9 casos) estaba **al 0 %**: lo usan el panel `/admin/facturacion/pruebas` y la acción
`ejecutarCasoPrueba` (`actions.ts:82`), pero ninguna prueba construía un caso. Un cambio de montos, un
tipo sin plantilla o un folio preasignado llegaba al operador sin red de seguridad.
**Corregido:** `certificacion_catalogo.test.ts` (15 pruebas). Cubre: tipo con plantilla, `requiresCaf`
coherente, ids únicos, `Folio: 0` (sin folios hardcodeados), totales declarados = cálculo del motor, y
que **cada uno de los 9 casos** se timbra y cumple `validarDte` con su monto, su tipo y su folio.
`test-cases.ts` pasa de 0 % a **100 %**.

### H-5 · P1 · Los casos no son el set del SII (ver §4)

### H-6 · P1 · Dos catálogos + una ruta muerta con folios hardcodeados — **cerrado**

- Existía un endpoint de certificación con `CERTIFICATION_CASES` y **folios 1, 2 y 3
  hardcodeados**, **sin verificar CAF** antes de emitir; sus `payload` no traían `RUTRecep`, así
  que el DTE salía sin receptor.
- Ese endpoint **no lo importaba nadie** (un `grep` en `src/` no devolvía usos; sólo aparecía en
  `docs/`) y `docs/arquitectura/sii/DOCS_TECNICOS_FINAL.md` lo describía como "el mismo camino de
  producción" con "los 4 casos que exige la homologación": **falso en ambos puntos**.
- **Resuelto (2026-11-23, rama `sii/t_221a0da2`, commit `aafc918`):** se eliminaron el endpoint y
  su catálogo. `src/lib/sii/test-cases.ts` (`SII_TEST_CASES`, 9 casos, todos con `Folio: 0`) es la
  única definición del set. El camino vigente (`admin/facturacion/pruebas/actions.ts:82`) es
  fail-closed: valida el CAF del tipo (`Sin CAF vigente para el tipo N: caso bloqueado`), verifica
  que el payload corresponda al tipo declarado y delega en `emitManualDte` con la tienda derivada
  de la sesión.
- `src/app/api/wizard/prueba/route.ts` ya no arma un **tercer** caso inline: usa
  `getCasoPrueba('B39_AFECTA')` del catálogo único y emite con `metadata.test = true`.

**Acción:** ninguna pendiente; el hallazgo se cierra. La tabla `sii_certification_cases` sigue en
las migraciones sin lector ni escritor (darla de baja es una migración aparte).

### H-7 · P1 · La certificación de boletas exige RCOF y el motor no lo tiene cableado

El instructivo de boletas del SII pide, entre los envíos, el **Reporte de Consumo de Folios**
(<https://www.sii.cl/factura_electronica/guia_emitir_boleta_servicio.htm>). En el repo:

- `rcof.ts` (394 líneas) existe, **0 % de cobertura**, y sólo lo usan `scripts/` — **ninguna ruta de
  `src/app` lo importa**.
- `validarRcof` (`validacion-estructura.ts:489-560`) nunca se ejecuta.
- En `docs/certificacion/evidencias/2026-11-23/` **no hay evidencia** de un RCOF generado o enviado.

El informe ya lo lista como pendiente (§4.4); esta revisión confirma que **no hay una sola prueba** que
sostenga ese camino.

### H-8 · P1 · El marcador del set sólo existe para boletas y cita el folio, no el caso

| Documento | Forma que exige el esquema | Qué emite el repo |
|---|---|---|
| Boleta (`EnvioBOLETA_v11.xsd:888-930`: `NroLinRef`, `CodRef`, `RazonRef`, sin `TpoDocRef`) | `<CodRef>SET</CodRef>` + `<RazonRef>CASO nnnn-n</RazonRef>` | `templates/boleta.ts:24-41` emite `CodRef`/`RazonRef`, pero el script de certificación escribe `RazonRef = CASO-<folio>` (`scratch/certificacion-2026-11/02-emitir-enviar.ts:141`) |
| Factura/nota/guía (`DTE_v10.xsd:1737-1800`: `NroLinRef`, **`TpoDocRef` obligatorio**, `FolioRef`, `FchRef`, `CodRef` sólo 1-3, `RazonRef`) | `<TpoDocRef>SET</TpoDocRef>` + `<RazonRef>CASO nnnn-n</RazonRef>` | Ninguna plantilla escribe `TpoDocRef=SET`; `factura.ts`, `nota_*.ts` y `guia_despacho.ts` sólo recorren `Encabezado.Referencias` y `Encabezado.CodRef/RazonRef` se ignora |

Evidencia real: `docs/certificacion/evidencias/2026-11-23/dryrun-set-f5b/B39-F5.envio-firmado.xml:52-56`
muestra `<Referencia><NroLinRef>1</NroLinRef><CodRef>SET</CodRef><RazonRef>CASO-5</RazonRef></Referencia>`.
Para una boleta eso valida contra el XSD (por eso el SII respondió `STATUS 0`), pero **no dice a qué
caso del set corresponde**: usa el folio. En la revisión del set, el SII compara contra `CASO 1062-1`.

### H-9 · P2 · Validadores que no cubren lo que dicen cubrir

- `validarDte` no revisa el contenido de `<Referencia>` (ni `TpoDocRef`, ni `FolioRef`, ni `FchRef`):
  un bloque de referencia incompleto —justo el defecto H-8— pasa el gate `exigirDteValido`.
- `validarRcof` sin ejecución (H-7).
- `exigirRcofValido` sin pruebas (`asercciones.ts:37`).

### H-10 · P2 · Sólo 3 de 19 rutas SII/wizard tienen prueba

`find src/app/api/sii src/app/api/wizard -name route.ts | wc -l` → **19**. Las únicas con contrato son
`documentos`, `documentos/[id]` y `documentos/[id]/reintentar`
(`src/__tests__/unit/dte_api_routes.test.ts`). Sin pruebas: `auth/token`, `caf`, `config`, `enviar`,
`estado/[id]`, `folios/offline`, `sync`, `documentos/[id]/pdf`, `documentos/[id]/xml`
y las 6 de `wizard/`.

### H-11 · P2 · Los precios de factura se calculan como brutos (requiere decisión del dueño)

`engine.ts:264-275` aplica `MntNeto = round(Σ afecto / 1,19)` **a todos los tipos afectos**, incluidos
33, 52, 56 y 61. Eso es correcto para boletas (el precio al público es bruto) pero **no para facturas**:
en facturación electrónica `PrcItem`/`MontoItem` son **netos** y `MntNeto = Σ MontoItem`. Los propios
fixtures lo declaran: `fixtures.ts:62` "Factura afecta 33 … Total bruto 71.580". Consecuencia: si el
set del SII entrega "precio unitario 1.000" para una factura, el DTE emitiría neto 840, y en producción
la factura declararía un neto menor al real.
**No se tocó: `engine.ts` es zona roja.** Requiere autorización del dueño y una decisión de producto
(¿el POS almacena precios brutos siempre, o brutos para boleta y netos para factura?).

---

## 4. Casos de certificación: el contrato real del SII

Fuentes oficiales consultadas (2026-11-23):

- Instructivo de certificación de **boletas** — <https://www.sii.cl/factura_electronica/guia_emitir_boleta_servicio.htm>
- Construcción de documentos con datos del set — <https://www.sii.cl/servicios_online/docs/inst_set_pruebas.pdf>
- Proceso de certificación — <https://www.sii.cl/servicios_online/1039-proceso_certificacion-1184.html>

Lo que exige el SII, textual:

1. El set lo **genera el SII por postulante**, "en función de su giro y de los documentos que desea
   certificar": no es un catálogo público ni fijo.
2. "Debe generar un documento DTE **para cada caso incluido en el SET**", usando **exactamente** la
   glosa del ítem (con acentos/ñ), las cantidades y los precios del caso, **sin líneas adicionales** y
   en el orden especificado.
3. En la **primera línea de referencia** de cada DTE: `Tipo de Documento de Referencia = SET` y
   `Razón referencia = "CASO xxxxx-x"` (ejemplo del instructivo: `CASO 1062-1`). Las demás referencias
   van desde la línea 2.
4. Todos los documentos del set deben ir **en el mismo orden** en que fueron entregados, y en el envío
   de revisión no se pueden repartir en varios envíos.
5. Para boletas, además: **5 envíos** (XML al SII, **Reporte de Consumo de Folios**, solicitud de
   revisión con track id, etc.) y, tras el V°B°, la **declaración de cumplimiento**.

### 4.1 Catálogo del repo vs contrato

`test-cases.ts` declara 9 casos propios:

| id | tipo | Qué prueba hoy |
|---|---|---|
| `B39_AFECTA` | 39 | 1 ítem afecto, $11.900 |
| `B39_MULTI_ITEM` | 39 | 3 líneas afectas |
| `B39_MIXTA` | 39 | afecto + exento |
| `B39_DECIMALES` | 39 | redondeo de precio unitario |
| `B41_EXENTA` | 41 | boleta exenta |
| `F33_AFECTA` | 33 | factura afecta |
| `G52_DESPACHO` | 52 | guía por venta |
| `ND56` | 56 | nota de débito con referencia |
| `NC61` | 61 | nota de crédito con referencia |

Cumple **bien** lo que depende del código: ningún caso trae certificado, clave ni folio; el motor
reserva el folio del CAF vigente; `requiresCaf` bloquea el caso si no hay CAF del tipo. Pero **no
puede sustituir al set oficial**:

| Requisito del SII | Estado en el repo |
|---|---|
| Datos (glosa exacta, cantidades, precios, orden) del set asignado | **No**: están escritos a mano (`ITEMS AFECTO PRUEBA SII`, $11.900, etc.) |
| Número de caso del SII (`CASO 1062-1`) en `RazonRef` | **No**: se usa el folio o un id propio |
| Marcador `SET` en la primera línea de referencia, por tipo | **Parcial**: sólo boletas (§H-8) |
| Set completo en el orden entregado | **No**: no hay forma de cargar el set; el orden es el del array |
| RCOF del período | **No cableado** (§H-7) |
| Declaración de Avance / cumplimiento | Manual en el portal (fuera de código), correcto |

### 4.2 Qué falta para que el catálogo sea útil en la certificación

1. **Cargar el set como dato**, no como código: un JSON/CSV por postulación (caso, tipo, glosa, cantidad,
   precio, referencias) validado con Zod, versionado por `store_id`, y que `buildPayload` se derive de
   ahí. El catálogo actual queda como *smoke set* del motor, renombrado para que nadie lo confunda con
   el set oficial.
2. **Marcador del set por tipo**: `CodRef=SET` + `RazonRef="CASO <n>-<m>"` en boletas;
   `TpoDocRef=SET` + `RazonRef="CASO <n>-<m>"` en 33/34/52/56/61 (exige tocar plantillas y validar el
   bloque `<Referencia>` en `validarDte`).
3. **RCOF** en el camino de certificación, con `validarRcof` ejecutado en pruebas.
4. **Un solo catálogo**: eliminar `CERTIFICATION_CASES` y el caso inline de `wizard/prueba`.

---

## 5. Cambios de esta revisión

| Archivo | Cambio |
|---|---|
| `src/lib/sii/__tests__/certificacion_xml.test.ts` | `test.failing` → `it(...)` (H-2): la suite deja de estar roja por un defecto ya corregido |
| `src/lib/sii/signer.ts` | `getCertificateInfo()`: razón social desde `O` y RUT por barrido de atributos (H-3) |
| `src/lib/sii/__tests__/certificacion_catalogo.test.ts` | **nueva**, 15 pruebas que cubren los 9 casos del catálogo (H-4) |

Números antes/después (mismas 13 suites, `src/lib/sii`):

| | Antes | Después |
|---|---|---|
| Suites / pruebas | 12 / 224 | **13 / 239 + 1 todo** |
| Statements | 69,16 % | **69,82 %** |
| Branches | 60,72 % | **61,09 %** |
| Functions | 70,69 % | **74,32 %** |
| `test-cases.ts` | 0 % | **100 %** |
| Suite SII en rojo | 2 pruebas | **0** |

## 6. Gates ejecutados (salida real)

| Gate | Comando | Resultado |
|---|---|---|
| Tests SII | `npx jest src/lib/sii` + 6 suites de `__tests__/unit` | **13 suites ✓, 239 pass, 1 todo, 0 fail** |
| Typecheck | `npx tsc --noEmit` | **exit 0, 0 errores** |
| Lint de los archivos tocados | `npx eslint` sobre los 3 archivos | **exit 0** |
| Suite completa | `npx jest` | 54/56 suites ✓, **5 pruebas en rojo preexistentes** en `api/subscriptions` y `api/settings` (mensajes de error de rutas modificadas por otras tareas; **no tocan SII**) |

## 7. No verificado

- **Emisión real contra maullín** en esta revisión: no se gastaron folios. Sigue bloqueada por el `106`
  del informe 2026-11-23 (habilitación del RUT en el portal del SII).
- **Descarga del set oficial**: requiere el certificado del emisor en el portal; no está en el repo.
- **Envío de RCOF al SII**: no hay artefacto ni evidencia; el módulo no está cableado.
- **`npm run build`**: no ejecutado en esta revisión (el typecheck es 0 y el build no fue el objeto).
- **Cobertura de las 16 rutas SII/wizard sin pruebas**: no medida por ruta (sólo se midió `src/lib/sii`).

## 8. Backlog priorizado

| # | Prioridad | Qué | Depende de |
|---|---|---|---|
| 1 | **P0** | **Hecho localmente (2026-11-23):** trabajo SII commiteado en `sii/t_221a0da2` (`f5318ef`, `aafc918`). **Falta pushear** para que el CI lo vea (H-1) | dueño / orquestador |
| 2 | P1 | Cargar el set oficial como dato + marcador `SET` por tipo + validar `<Referencia>` en `validarDte` (H-5, H-8, H-9) | set descargado del portal |
| 3 | P1 | RCOF cableado al camino de certificación + pruebas (H-7) | — |
| 4 | P1 | ~~Eliminar `CERTIFICATION_CASES`/ruta muerta y el caso inline del wizard (H-6)~~ **Hecho (2026-11-23, `aafc918`)** | — |
| 5 | P1 | Precios netos en factura/nota/guía (H-11) | **autorización del dueño (engine.ts, zona roja)** |
| 6 | P2 | Pruebas de `payload-pos`, `pdf417`, `emisor-config`; contrato de las 16 rutas sin prueba (H-10) | — |
