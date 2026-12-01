# SII — Riesgos de integración y multi-tenancy del motor propio

**Tipo:** spike de evaluación (sin cambios de código)
**Fecha:** 2026-11-23
**Base verificada:** repo `austral-market-next` @ `c32d1c2`, árbol de trabajo con cambios SII sin commit (los mismos que analiza el reporte hermano).
**Alcance:** `src/lib/sii/*` (38 archivos, 6.881 LOC sin tests), migraciones SII de `supabase/migrations/` (`001`–`042`), rutas `/api/sii/*`, `.github/workflows/ci.yml`, y lectura pública de `emisso-sii` y `ruraldte-engine`.
**Restricción respetada:** no se modificó código ni `engine.ts`. Sólo lectura de código y migraciones, y ejecución de la suite de tests (Jest local). No se consultó ninguna base de datos ni se emitió contra el SII.

> **Nota sobre insumos:** el inventario hermano (`docs/operacion/sii-spike-inventario-propio.md`) apareció en disco durante esta tarjeta y fue contrastado contra el código al cierre; las conclusiones de ambos documentos coinciden en los puntos que se solapan. Todo lo que sigue se levantó de fuente primaria (código, migraciones, ejecución de tests) y de los repositorios upstream, no de resúmenes de terceros.

---

## 0. Resumen ejecutivo

El motor propio **no es un problema de protocolo SII: es un problema de tenancy, folios y evidencia legal**. En protocolo (TED, XMLDSig, DTEUpload, QueryEstUp, RCOF) el motor está en un punto razonable y tiene guardas defensivas fail-closed (signer real obligatorio, token real obligatorio, CAF validado antes de timbrar) que no aparecen en los dos engines externos revisados. En cambio, la capa que lo rodea —cliente `service_role` compartido, folios sin reconciliación, archivo legal sobrescribible— es donde están los riesgos altos.

Los engines externos **no resuelven ninguno de esos riesgos**: son motores de protocolo sin base de datos (`ruraldte`) o con su propia base y su propio modelo de tenants (`emisso`). Adoptarlos enteros obliga a construir un segundo origen de verdad para folios, certificados y documentos.

**Veredicto preliminar: mantener el motor propio y adoptar piezas externas puntuales (opción A)**, con dos condiciones duras: (1) cerrar los riesgos R-05/R-11/R-15 antes de escalar a más tenants, y (2) cualquier pieza adoptada entra por un puerto, nunca por reemplazo directo de `engine.ts`.

Un dato que condiciona todo lo demás: **la suite que corre el CI no está verde hoy** (503 de 510 tests verdes; de los 7 fallos, 2 son del motor SII). No hay línea base verde sobre la cual exigir un plan de pruebas.

---

## 1. Línea base verificada (hechos, no impresiones)

### 1.1 Runtime real

| Hecho                                                                                                                                              | Evidencia                                                                               |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| El motor corre en **Node.js sobre Next.js 16** (App Router), desplegado en Vercel                                                                  | `package.json` (`next 16.4.6`), `vercel.json`, `.github/workflows/ci.yml`               |
| **No hay Deno en el proyecto hoy**: ningún archivo del repo usa el global `Deno` ni specifiers `jsr:`                                              | `grep` sobre `src/`                                                                     |
| Dependencias nativas/Node-only en el camino caliente                                                                                               | `canvas`, `bwip-js`, `jspdf`, `xml-crypto`, `node-forge`, `iconv-lite` (`package.json`) |
| El TED ya usa **WebCrypto** (`crypto.subtle`), no forge                                                                                            | `src/lib/sii/ted.ts:55-60`                                                              |
| La firma XMLDSig usa `xml-crypto` + `node-forge` (C14N delegado a libxml)                                                                          | `src/lib/sii/signer.ts:1-2`, `envio.ts:1-4`                                             |
| Superficie pública del motor: `initForStore`, `emitirDocumento`/`emitirBoleta`, `enviarDocumentoAlSII`/`enviarBoletaAlSII`, `consultarEstadoEnvio` | `engine.ts:98, 302, 310, 566, 573, 718`                                                 |

Esto importa porque el eje "Deno vs Node" del enunciado **no es un problema actual del proyecto**: es un problema que aparece *si* se adopta `ruraldte-engine` (Deno-first, publica TypeScript fuente en JSR).

### 1.2 Superficie de acoplamiento de `engine.ts` (la "zona roja")

`engine.ts` son 836 líneas con **9 puntos de acoplamiento** al exterior. Es una superficie sorprendentemente chica y es la razón por la que "adoptar piezas" es viable:

| # | Acoplamiento | Ubicación | ¿Reemplazable aislado? |
|---|---|---|---|
| 1 | Cliente Supabase con `service_role` | `engine.ts:89-92` | Sí, es el punto crítico (ver R-05) |
| 2 | RPC `get_next_folio` | `engine.ts:154-172` | Sí |
| 3 | Lectura de `sii_config` (cert + datos emisor) | `engine.ts:99-103`, `emisor-config.ts:91` | Sí |
| 4 | Devolución condicional de folio | `engine.ts:182-192` | Sí |
| 5 | Inserción/actualización de `sii_documents` | `engine.ts:463-485, 669-695, 801-811` | Sí |
| 6 | Upload a `sii-xml-archive` | `engine.ts:522-531` | Sí |
| 7 | Log/auditoría en `sii_logs` | `engine.ts:140-148`, `audit.ts:109` | Sí |
| 8 | Firma (DTE y sobre) | `engine.ts:440-442, 619-621` | Sí, es inyectable |
| 9 | Transporte SOAP al SII | `soap.ts:27,95` (`hostSii`, `postSoap`) | Sí, un solo `fetch` |

Ninguno de esos 9 puntos está hoy detrás de una interfaz: están cableados dentro de la clase. Eso es exactamente lo que hace caro cualquier cambio y lo que un puerto arreglaría.

### 1.3 Multi-tenancy hoy

| Hecho | Evidencia |
|---|---|
| El motor se construye con **`SUPABASE_SERVICE_ROLE_KEY`**, que tiene `BYPASSRLS` | `engine.ts:89-92`, `034:50-61` |
| El aislamiento es **aplicativo**: cada query filtra por `store_id` a mano | `engine.ts:102, 156-159, 359-362, 583-585, 726-728` |
| Hay comentarios explícitos reconociendo el riesgo ("el cliente es service-role y salta RLS") | `engine.ts:578-579, 722` |
| Los RPC de folios: `get_next_folio` es `SECURITY DEFINER` **sin** validar la tienda; `reserve_folios` **sí** valida contra `get_store_id()` | `007_sii_folio_rpc.sql:10-45` vs `029_reserve_folios.sql:24-26` |
| `get_next_folio` está revocado para `anon`/`authenticated` y concedido sólo a `service_role` | `039:12-13` |
| Certificados y CAF se cifran **en la aplicación** con AES-256-GCM y **una única clave** de 32 caracteres | `crypto.ts:5-30`, `env-config.ts:198-203` |
| El PFX descifrado se pasa como string en el campo `pfxPath` (nombre engañoso: es contenido base64, no ruta) | `engine.ts:110-111, 123` |

### 1.4 Folios y CAF

- `get_next_folio` toma la fila con `FOR UPDATE` e incrementa: la carrera entre emisiones concurrentes está bien resuelta (`007:18-45`).
- `reserve_folios` reserva lotes para el POS offline de forma atómica y acotada a la tienda (`029`).
- `liberarFolio` devuelve un folio cuando falla la emisión, de forma condicional (`engine.ts:182-192`): correcto y no trivial.
- **No existe reconciliación de folios reservados y no usados.** El POS reserva N folios, y si la terminal se cae, `folio_actual` ya avanzó y no queda registro de qué terminal recibió qué rango (`src/app/api/sii/folios/offline/route.ts:39-53` no persiste la reserva). El RCOF sólo declara los anulados que le pasan explícitamente (`rcof.ts:29-36, 147-179`).
- El camino de folio preasignado (POS offline) **no incrementa ni verifica consumo**: sólo comprueba que el folio caiga dentro de un CAF (`engine.ts:351-370`). La unicidad la garantiza el índice de la migración `030`, es decir, el error aparece *después* de firmar.

### 1.5 Storage

| Hecho | Evidencia |
|---|---|
| Bucket `sii-xml-archive`, path `{store_id}/{YYYY}/{MM}/{tipo}_F{folio}.xml` | `engine.ts:450-451, 522-523` |
| Se guardan **bytes ISO-8859-1**, no el string | `engine.ts:519-524` |
| **`upsert: true`** → un folio repetido sobrescribe el archivo legal en silencio | `engine.ts:526` |
| **Si el upload falla, la emisión continúa** (`console.error` y sigue) | `engine.ts:528-531` |
| RLS de storage: política `FOR ALL to authenticated` sobre la carpeta de la tienda | `038:226-231` |
| Los PDFs se generan on-demand y **no se archivan** | `api/sii/documentos/[id]/pdf/route.ts:72` |
| No hay job de retención ni verificación de integridad a 6 años | no existe en el repo |

### 1.6 RLS / Supabase

- `sii_documents`, `sii_folios`, `sii_config`, `sii_logs` tienen RLS por tienda y `FORCE RLS` (`034`, `038`, `041`).
- Los triggers de auditoría cubren **`profiles`, `stores` y `sii_config`**, y de `sii_config` auditan incluso las columnas cifradas (`035:32-119`). **No** cubren `sii_folios`, `sii_documents` ni `sii_logs`.
- `sii_logs` es legible por la tienda (`store_isolation_policy`), y `logEvent` inserta el **payload completo del DTE** (RUT y razón social del receptor, ítems) sin minimización (`engine.ts:140-148`). La auditoría de llamadas SII sí redacta token, cookie y firmas (`audit.ts:51-62`).

### 1.7 Estado real de la suite (ejecutada, no inferida)

El CI corre `npm run test:ci` sin `continue-on-error` (`.github/workflows/ci.yml:101-103`). Ejecutado sobre este árbol de trabajo:

```
Test Suites: 4 failed, 51 passed, 55 total
Tests:       7 failed, 503 passed, 510 total
```

De los 7 fallos, **2 son del motor SII** y 5 son de rutas ajenas al SII (`/api/settings`, `/api/subscriptions`) cuyos archivos están modificados sin commit en este árbol. Acotado al motor, la ejecución es estable:

```
npx jest src/lib/sii --silent
Test Suites: 2 failed, 4 passed, 6 total
Tests:       2 failed, 128 passed, 130 total
```

1. **`certificacion_xml.test.ts` → "la boleta numera sus referencias 1..n como enteros"**: está marcado `test.failing` y **hoy pasa**. Jest lo reporta como fallo porque un test marcado como fallido pasó. Es decir: el bug ya se corrigió y nadie desmarcó el test (`certificacion_xml.test.ts:228-230`). Arreglo: una línea.
2. **`certificacion_firma_timbre.test.ts` → "carga un PFX válido y expone RUT, razón social y vigencia"**: espera `razonSocial` con "COMERCIAL AUSTRAL SPORT" y recibe "REPRESENTANTE LEGAL". La causa es real, no de fixture: `getCertificateInfo()` deriva `razonSocial` de `CN.split('-')[0]` antes de mirar el campo `O` (`signer.ts:187-192`), y el certificado de prueba tiene CN `REPRESENTANTE LEGAL-<RUT>` (`certificacion/fixtures.ts:212`).

**Límite de esta verificación:** este árbol tiene cambios sin commit en `src/lib/sii/*` y en las rutas de `settings`/`subscriptions`. No distinguí "`main` rojo" de "árbol de trabajo rojo" — hacerlo exige un checkout limpio, que quedó fuera del alcance de esta tarjeta (no modificar código). Lo que sí es un hecho: **el comando que corre el CI no está verde hoy**, y los 2 fallos del motor no dependen de esos cambios sin commit.

### 1.8 Los engines externos (hechos verificados en upstream)

| | `ruraldte-engine` | `emisso-sii` |
|---|---|---|
| Licencia | Apache-2.0 (con `NOTICE`) | MIT |
| Versión | `deno.json` 0.6.2 en `main`; JSR publicado 0.4.2 | v0.1.x (0.1.1 verificado en el reporte hermano) |
| Runtime | Deno-first; JSR declara compatibilidad Node.js y Deno | Node.js / TypeScript |
| Distribución | TypeScript **fuente** vía JSR, sin build ni bundler | Paquetes npm (`@emisso/sii`, `@emisso/sii-api`, CLI) |
| Dependencias | 2 (`node-forge`, `@xmldom/xmldom`); importa `npm:node-forge@1.3.1` | SDK + API con Drizzle/Effect; el portal usa `playwright-core` |
| Modelo de tenancy | **Ninguno**: funciones puras `(input, pfxBytes, password) → xml` | `sii-api` trae su propia Postgres + "certificate vault" multi-tenant |
| Folios | No asigna: recibe `cafXml` + `folio` en el input | `parseCaf`/`requestFolios` en `stubs`: **no gestiona folios** (corregido contra el código en `sii-spike-engines-externos.md` §3) |
| Tipo DTE | 12 (33/34/39/41/43/46/52/56/61/110/111/112) + 3 libros + AEC + acuses | Declara 10, pero el builder de DTE está en stubs: **0 tipos operativos** |
| Firma | C14N **implementada a mano**, calibrada contra sobres aceptados por el SII; documenta fallos vivos (`LPX-00007`, `505 Firma DTE Incorrecta`) | `signDte` = stub; sólo firma la semilla de autenticación |
| Único módulo realmente implementado | — | **RCV** (listado de compras/ventas vía portal), ~468 líneas |

Dos lecturas honestas de esto:

- **`ruraldte` es un motor de protocolo, no una plataforma.** Su unidad es una función pura con el PFX en bytes y el CAF en XML. Eso lo hace *compatible de suyo* con multi-tenancy: no asume dónde viven las credenciales porque no las guarda. Su valor real para nosotros está en C14N/TED/firma, en los XSD, en libros/AEC y en el corpus dorado, no en la gestión.
- **`emisso` es una plataforma a medio construir**: trae su propio Postgres, su propio vault y su propio modelo de tenant (cuando se usa `sii-api`), pero el núcleo de emisión no está implementado. De todo el paquete, lo único aprovechable hoy es **RCV**, que es precisamente lo que al motor propio le falta (confirmado contra el código upstream en el reporte hermano, `docs/operacion/sii-spike-reporte.md` §2).

---

## 2. Análisis por eje

### 2.1 Runtime: Deno vs Node

**Situación actual:** Node/Next, sin Deno. No hay deuda de runtime hoy.

**Qué implica portar de un runtime a otro, concretamente:**

| Pieza | Si se adopta `ruraldte` en Next | Costo |
|---|---|---|
| Imports `npm:` (`npm:node-forge@1.3.1`) | JSR reescribe esos specifiers al publicar en npm.jsr.io, pero el paquete sigue siendo **TS fuente**: Next exige `transpilePackages: ['@jsr/ruraldte__engine']` | Bajo, pero es config nueva en `next.config.ts` |
| Distribución sin build | Webpack debe compilar TS de `node_modules`; no hay `dist/` que consumir | Bajo-medio; hay que verificar en el build de Vercel, no en local |
| APIs de plataforma | El motor usa WebCrypto y `Uint8Array`; no usa `Deno.*` dentro de `engine/` (los `Deno.readFile` aparecen en ejemplos y en el worker que lo consume) | Bajo |
| C14N propia vs `xml-crypto` | Son dos implementaciones distintas de la misma canonicalización. Cambiar de una a otra cambia **bytes** de la firma | **Alto** (ver R-03) |
| Transporte | `fetch` a SOAP: idéntico en ambos runtimes | Nulo |

**Conclusión del eje:** el costo de runtime es bajo y acotado a configuración de build. El costo real de portar no es Deno→Node: es **reemplazar una firma que el SII ya acepta por otra firma que hay que volver a certificar**.

### 2.2 Multi-tenancy

El modelo actual es: **una fila en `sii_config` por tienda** (unique index `uq_sii_config_store`, `038:195-196`), con PFX y contraseña cifrados en esa fila, y `environment` por tenant (autoritativo sobre `SII_ENV`, según `docs/operacion/SII_ENTORNO_CERTIFICACION.md` §1). Eso es correcto y es el activo que ningún engine externo aporta.

Lo que está mal no es el modelo, es su **aplicación**:

1. El motor tiene un cliente con `BYPASSRLS`. Toda la tenancy depende de que cada query lleve `.eq('store_id', …)`. Son 6 sitios; hoy están todos, pero es una invariante sin test y sin tipo que la exija.
2. `initForStore(storeId)` confía en que el llamador ya autorizó. Los llamadores sí lo hacen (`sync/route.ts:39-41` compara `storeId !== auth.storeId`), pero es disciplina, no defensa.
3. Integrar un engine que **asume single-tenant** (archivo de cert, variables de entorno globales, DB propia) obliga a una de dos cosas: un proceso por tenant (imposible en Vercel serverless) o un wrapper que materialice credenciales por request. Lo segundo es lo que ya hacemos, y es exactamente donde el engine externo deja de aportar.

### 2.3 Folios y CAF

Fortalezas reales: reserva atómica, devolución condicional, validación de CAF (tipo, rango, vigencia, RUT) **antes** de timbrar (`engine.ts:390-403`, `caf.ts:61-175`), e índices únicos por `(store_id, tipo_dte, folio)` y `(rut_emisor, tipo_dte, folio)` (`030`, `041`).

Brechas:

- **Folios quemados sin traza.** La reserva offline no se persiste: no hay tabla `folio_reservas` con terminal, rango, timestamp y estado. Si una caja reserva 100 y emite 60, los 40 restantes desaparecen del radar y no se pueden declarar como anulados en el RCOF.
- **Sin trazabilidad de consumo por dispositivo.** El folio queda asociado al documento, no a quien lo consumió.
- **Integrar un engine con gestión propia de folios crearía dos contadores** sobre el mismo CAF. Es el peor escenario posible: folios duplicados detectados en post-facto por el SII.

### 2.4 Storage

El diseño (bucket privado, path por tenant, bytes originales) es correcto. Los tres defectos son de durabilidad:

1. `upsert: true` sobre el archivo legal (R-15).
2. Fallo de archivo no bloquea ni reintenta (R-16).
3. Cualquier usuario autenticado de la tienda puede borrar el archivo por política `FOR ALL` (R-17).

Para un documento con retención legal de 6 años, "el archivo puede ser sobrescrito por un reintento y borrado por un cajero" es un hallazgo de cumplimiento, no una mejora.

### 2.5 RLS / Supabase

- La RLS de tablas está bien trabajada (034/038/039/040/041, `FORCE RLS`, grants endurecidos). Es la parte más madura del sistema.
- El punto ciego es que **el motor la salta por diseño**. Cualquier código externo que reciba ese cliente hereda privilegios totales. Un engine adoptado no debería ver un `SupabaseClient`, punto.
- La auditoría no cubre `sii_folios` ni `sii_documents`: un cambio de `folio_actual` o el borrado de un documento no deja rastro en `security_audit_log`. Para folios —el recurso fiscalmente escaso— eso es una brecha de control interno.

### 2.6 Riesgo operacional

La buena noticia es que las guardas defensivas del motor son mejores que las de la mayoría de los motores que se ven en el mercado: `exigirSignerReal`, `exigirTokenReal`, bloqueo de `metadata.test` en producción, fail-closed ante CAF inválido, idempotencia por `(store_id, idempotency_key)`. Están escritas por alguien que ya se comió un incidente.

La mala noticia es que **no hay red que detecte una regresión**:

- No existe corpus dorado de XML firmados (byte a byte) por tipo de DTE.
- Los tests actuales validan estructura y flujo con Supabase falso, no bytes de firma contra un sobre aceptado.
- El baseline está rojo.

Cualquier cambio en firma, TED o plantillas hoy se valida "a ojo" contra maullín. Eso es precisamente lo que `ruraldte` resuelve mejor que nosotros (tiene corpus dorado y gates de CI), y es la razón técnica más fuerte para adoptar piezas suyas.

---

## 3. Registro de riesgos

Escala: **Impacto** = consecuencia si ocurre (legal/fiscal, seguridad, operación). **Probabilidad** = chance de que ocurra en los próximos 6 meses sin mitigar. **Nivel** = Alta si impacto alto; Media si impacto medio o (alto + probabilidad baja); Baja si impacto bajo.

### 3.1 Runtime y build

| ID | Riesgo | Impacto | Prob. | Nivel | Mitigación concreta |
|---|---|---|---|---|---|
| R-01 | Adoptar `ruraldte` (TS fuente vía JSR) rompe el build de Next/Vercel por falta de `transpilePackages` o por resolución de imports `npm:` | Build roto, deploy bloqueado | Media | **Media** | Spike de 1 día: instalar desde npm.jsr.io, agregar `transpilePackages`, correr `next build`. Gate: build + `typecheck` verdes antes de escribir código de producción. |
| R-02 | Sumar dependencias nativas o pesadas al runtime serverless (canvas/bwip/jspdf/forge ya son 4) y agotar CPU/límite de bundle en emisión | Timeout de emisión en hora punta; costo Vercel | Media | **Media** | Medir CPU por emisión (el PBKDF2 de `node-forge` es el hotspot). Cachear material PEM por request y por tenant (patrón `WeakMap` por identidad de bytes, como hace `ruraldte`). No sumar deps nativas nuevas al camino caliente. |
| R-03 | Reemplazar el firmante o el C14N por otro distinto al que el SII ya acepta | `505 Firma DTE Incorrecta` / `LPX-00007` → DTEs rechazados en producción | **Alta** | **Alta** | No reemplazar el firmante. Si se adopta C14N externo, hacerlo detrás de la misma función `signXml` y validar con corpus dorado byte a byte + un envío real a maullín antes de mergear. |
| R-04 | Divergencia de cálculo de impuestos al mezclar el cálculo propio (`calculateTaxes`, IVA 19% hardcodeado, redondeo sobre el total afecto) con el de un engine externo | DTE con montos que no cuadran → reparo o rechazo | Media | **Alta** | Una sola fuente de cálculo: la nuestra. El engine externo debe recibir `totals` ya calculados, nunca recalcular. Prohibido pasarle `items` sin `totals`. |

### 3.2 Multi-tenancy, credenciales y certificados

| ID | Riesgo | Impacto | Prob. | Nivel | Mitigación concreta |
|---|---|---|---|---|---|
| R-05 | El motor expone un cliente `service_role` (BYPASSRLS); cualquier módulo que lo reciba puede leer/escribir todas las tiendas | Fuga cross-tenant de certificados y DTEs; incidente reportable | Media | **Alta** | Definir un puerto de datos (`SiiDataPort`) con `storeId` **en cada método** y sin exponer el cliente. Prohibir `SiiEngine` fuera de `src/lib/sii/**` (regla ESLint `no-restricted-imports`). Test negativo obligatorio. |
| R-06 | `initForStore(storeId)` no valida autorización; hoy depende de que cada llamador lo haga bien | Un endpoint nuevo (o código externo) emite con la config de otra tienda | Media | **Alta** | Autorizar en el borde (ya se hace) **y** re-verificar en el motor: `assert storeId === get_store_id()` vía RPC antes de cargar el PFX. Test que llame con un `storeId` ajeno y espere 403. |
| R-07 | El PFX se descifra a `string` en memoria y viaja como `pfxPath`; los strings no se pueden zeroizar y sobreviven al GC | Clave privada de firma electrónica recuperable de un core dump o log accidental | Baja-media | **Alta** | Pasar `Buffer`/`Uint8Array` y hacer `fill(0)` al terminar. Renombrar `pfxPath` → `pfxBase64` (el nombre actual invita a loguearlo). Prohibir serializar `SiiConfig` en logs y errores. |
| R-08 | Una sola `SII_ENCRYPTION_KEY` de 32 chars cifra PFX y CAF de **todos** los tenants, sin KMS, sin versionado, sin rotación | Compromiso de la clave = compromiso de todos los certificados de firma | Baja | **Alta** | Envelope encryption: clave por tenant derivada (HKDF) + clave maestra en KMS/secret manager. Columna `crypto_key_version` en `sii_config`/`sii_folios` y job de rotación. |
| R-09 | Integrar `emisso-sii-api` (o cualquier engine con DB propia) introduce un segundo origen de verdad para tenant, certificado y folio | Divergencia de folios y certificados; reconciliación manual imposible | Alta (si se integra el API) | **Alta** | No integrar el API. Usar sólo la capa de librería (`@emisso/sii`), y sólo si aporta algo que no tengamos. |
| R-10 | `get_next_folio` es `SECURITY DEFINER` sin validar que `p_store_id` sea la tienda del llamador (sólo está acotado por el grant a `service_role`) | Consumo de folios de otra tienda por un bug o un módulo con service role | Baja | **Media** | Agregar `if p_store_id is distinct from public.get_store_id() then raise` —o— eliminar el parámetro y derivarlo dentro. Verificar en prod que `039` esté efectivamente aplicada (grant + `search_path`). |

### 3.3 Folios y CAF

| ID | Riesgo | Impacto | Prob. | Nivel | Mitigación concreta |
|---|---|---|---|---|---|
| R-11 | Folios reservados para offline y no usados no se registran ni se reconcilian | Huecos de folios no declarados → observación del SII al agotar el CAF | **Alta** | **Alta** | Tabla `sii_folio_reservas(store_id, tipo_dte, folio_desde, folio_hasta, terminal_id, reservado_at, expira_at, estado)`; job que expira reservas y alimenta los "anulados" del RCOF. |
| R-12 | El camino de folio preasignado (POS) no incrementa ni marca consumo; dos terminales con rangos solapados fallan **después** de firmar | Folio quemado + DTE firmado que nunca se guarda | Media | **Media** | Reserva con lease y token de consumo (`consumir_folio(store_id, tipo, folio, reserva_id)`), idempotente. El índice único ya impide el duplicado; falta que el fallo ocurra antes de firmar. |
| R-13 | Adoptar piezas que gestionen folios por su cuenta (contador propio) sobre el mismo CAF | Duplicados/omisiones de folio, detectados por el SII | Media | **Alta** | Contrato de integración explícito: el engine externo **recibe** `cafXml` + `folio` y **nunca** asigna. Si una pieza no acepta eso, se descarta. |
| R-14 | CAF vencido o de otro RUT consumido por una pieza externa que no valide vigencia | Folio quemado y DTE rechazado con `CAF-3-517` | Baja | **Media** | Mantener `validarCafParaEmision` como guardia obligatoria en nuestro borde, antes de invocar cualquier pieza. |
| R-30 | **El CAF tipo 34 (factura exenta) es rechazado por la ingesta** aunque el motor tiene plantilla y rama para el tipo 34 (`caf-ingest.ts:10` vs `engine.ts:422-423`) | La funcionalidad "factura exenta" existe en el código pero es inalcanzable: promesa comercial que falla al primer cliente | Media | **Alta** | Agregar 34 a `TIPOS_DTE_PERMITIDOS` o retirar la rama del motor, y decidir cuál es la verdad. Test: ingestar CAF 34 → emitir 34 → XML con `MntExe`. |
| R-31 | **RCOF (consumo de folios) está implementado pero desconectado**: sin API ni UI, ningún flujo lo invoca | La obligación de declarar consumo de folios no se puede cumplir desde el producto; se hace a mano o no se hace | **Alta** | **Alta** | Exponer `GET/POST /api/sii/rcof` + job mensual por tienda, alimentando los "no utilizados" desde `sii_folio_reservas` (R-11). Sin esto, la mitigación de R-11 no tiene consumidor. |

### 3.4 Storage y evidencia legal

| ID | Riesgo | Impacto | Prob. | Nivel | Mitigación concreta |
|---|---|---|---|---|---|
| R-15 | `upsert: true` en `sii-xml-archive`: un reintento o un folio repetido **sobrescribe** el XML legal archivado | Pérdida de evidencia; no se puede acreditar el documento que realmente se envió | Media | **Alta** | `upsert: false` + `on conflict` explícito que compare checksum; si difiere, guardar como `F<folio>.dup-{hash}.xml` y alertar. Versionado de objeto en el bucket. |
| R-16 | Si el upload falla, la emisión sigue y el DTE queda `FIRMADO` con `storage_path` apuntando a un objeto inexistente | Documento legal sin respaldo; se descubre en una fiscalización | Media | **Alta** | Estado `ARCHIVO_PENDIENTE` + outbox con reintento y alerta. `storage_path` sólo se escribe tras confirmar el upload. |
| R-17 | Política `FOR ALL to authenticated` sobre `sii-xml-archive`: cualquier usuario de la tienda puede borrar o reemplazar el archivo legal | Destrucción de evidencia por un empleado (accidental o no) | Media | **Alta** | Separar: `SELECT` para roles de facturación, `INSERT` sólo vía service role, `DELETE` para nadie. Object lock / WORM en el bucket. |
| R-18 | El PDF se genera on-demand y no se archiva | Representación impresa no reproducible si cambian plantillas o datos | Alta | **Media** | Archivar el PDF junto al XML (`{store}/{yyyy}/{mm}/{tipo}_F{folio}.pdf`) en el mismo acto. |
| R-19 | Sin job de retención ni verificación de integridad a 6 años | No se puede demostrar conservación ni detectar corrupción | Media | **Media** | Job mensual: listar objetos, verificar checksum contra `sii_documents`, reportar faltantes. Nunca borrar por antigüedad. |

### 3.5 RLS, auditoría y datos personales

| ID | Riesgo | Impacto | Prob. | Nivel | Mitigación concreta |
|---|---|---|---|---|---|
| R-20 | Los triggers de auditoría no cubren `sii_documents` ni `sii_folios`: cambios de `folio_actual` o borrados no dejan rastro en `security_audit_log` | Imposible reconstruir quién consumió o alteró un folio | Media | **Alta** | Extender `audit_sensitive_changes` a `sii_folios` (al menos `folio_actual`, `activo`) y a `sii_documents` (DELETE + cambios de estado). |
| R-21 | `sii_logs` guarda el payload completo del DTE (RUT y razón social del receptor, ítems) y es legible por la tienda, sin retención definida | Exposición de datos personales de terceros; brecha Ley 21.719 | Alta | **Media** | No loguear el payload completo: guardar huella (tipo, folio, monto, hash). Retención 90 días para `sii_logs` y enmascarado de RUT en `request_resumen`. |
| R-22 | Deriva entre migraciones y producción: RPCs y grants críticos (`039`, `041`) podrían no estar aplicados | RLS/grants reales distintos a los del repo; falsa sensación de seguridad | Media | **Alta** | `npm run db:plan` contra prod antes de cada release; test que consulte `pg_proc.prosecdef`, `proacl` y `relrowsecurity` y falle si no coinciden con el repo. |
| R-23 | Un engine externo con acceso al cliente Supabase heredaría `BYPASSRLS` | Fuga total entre tenants | Media | **Alta** | Regla dura: ninguna dependencia externa recibe el cliente. Sólo recibe datos ya resueltos (bytes del PFX, CAF, folio, payload). |

### 3.6 Operación, pruebas y mantenimiento

| ID | Riesgo | Impacto | Prob. | Nivel | Mitigación concreta |
|---|---|---|---|---|---|
| R-24 | Baseline rojo: `npm run test:ci` no pasa hoy (7 fallos, 2 de ellos en el motor SII). No hay gate verde | Cualquier regresión nueva es indistinguible del ruido; el equipo aprende a ignorar el rojo | **Alta** | **Alta** | (a) desmarcar `test.failing` en `certificacion_xml.test.ts:230`; (b) decidir si `razonSocial` sale de `O` (y corregir `signer.ts:187-192`) o si la expectativa estaba mal; (c) verificar en un checkout limpio si los otros 5 fallos son del commit o del árbol. Gate: suite verde antes de tocar el motor. |
| R-25 | Sin corpus dorado de XML firmados: no hay test que detecte un cambio de bytes en firma/TED/plantillas | Regresión silenciosa que sólo aparece como rechazo del SII | **Alta** | **Alta** | Corpus de ≥1 XML firmado por tipo (33/34/39/41/52/56/61) generado con CAF y cert de fixture, comparado byte a byte. Es lo que hacen los repos que se quieren adoptar: copiar el enfoque, no el código. |
| R-26 | Sin tests negativos de tenancy ni de concurrencia de folios | Los riesgos R-05/R-06/R-11/R-12 no tienen red | **Alta** | **Alta** | 6 tests negativos (store ajeno en emitir/enviar/consultar/listar/PDF/storage) + 1 test de 50 emisiones concurrentes que verifique 50 folios distintos y 0 duplicados. |
| R-27 | `metadata.test` es un JSONB editable en DB; las guardas leen ese campo para decidir si simular | Un UPDATE habilita emisión simulada (legalmente nula) contra producción | Baja | **Media** | `CHECK` en DB: `NOT (ambiente='production' AND (metadata->>'test')='true')`. Además, `test` como columna booleana, no como JSONB libre. |
| R-28 | Bus factor 1 en ambos engines externos (`ruraldte` mantenido por una comunidad, `emisso` v0.1.x) | Abandono upstream con código adoptado sin mantención | Media | **Media** | Vendorizar (copiar al repo con `NOTICE` y commit pinneado) únicamente las piezas que se adopten. Nunca depender de un `latest` remoto en producción. |
| R-29 | Licencias: `LibreDTE` es AGPL-3.0 e incompatible con SaaS cerrado; `ruraldte` es Apache-2.0 (exige `NOTICE`) | Contaminación de licencia del producto | Baja | **Media** | Allowlist de licencias en CI (`MIT`, `Apache-2.0`, `BSD`); prohibir AGPL/GPL en `dependencies`. Conservar `NOTICE` si se vendoriza `ruraldte`. |

**Conteo:** 31 riesgos — **Alta: 20**, **Media: 11**.

---

## 4. Escenarios comparados

Estimaciones gruesas en días-ingeniero, **no medidas**: sirven para ordenar, no para comprometer plazos.

| | **A. Mantener propio + adoptar piezas** | **B. Adaptar fork (vendorizar `ruraldte`)** | **C. Migrar a engine externo** |
|---|---|---|---|
| Qué se toca | Nada de `engine.ts`; se agregan puertos, corpus y jobs | Se reemplazan firma/TED/C14N por los del fork, manteniendo nuestras plantillas o las suyas | Se reemplaza el motor y, con `emisso-api`, también la persistencia |
| Esfuerzo | **8–12 días** (puertos + corpus + reconciliación de folios + storage) | **15–25 días** (port Deno→Node, re-certificación de firma, re-mapeo de tenancy, corpus) | **30–45 días** (doble DB, migración de folios y certificados, RLS nuevo, re-certificación) |
| Riesgo de rechazo del SII | Bajo (la firma que funciona no se toca) | **Alto** (firma nueva = re-certificar) | **Alto** |
| Riesgo multi-tenant | Bajo si se cierran R-05/R-06 | Medio (el fork no asume tenancy, pero hay que envolverlo) | **Alto** (segundo origen de verdad, R-09) |
| Folios | Se conserva la única fuente de verdad y se le agrega trazabilidad | Igual, si el fork no asigna folios | **Doble contador** salvo cirugía mayor |
| Storage/evidencia | Se arregla (R-15/16/17) | Se arregla igual | Se rehace el modelo de archivo |
| Tipos DTE ganados | 0 por sí solo (se ganan al adoptar) | +5 (43, 46, 110, 111, 112) | +5 |
| Reversible | Sí, por pieza | Sí, con `git revert` de un vendor | **No** (datos migrados) |
| Costo de mantención futura | Bajo | Medio (merge de upstream Apache) | Alto (upstream v0.1.x + su roadmap) |

### Por qué C pierde

1. El 60–70% del valor del sistema no está en el protocolo, está en tenancy + folios + archivo legal + RLS. Eso **no se migra**: se reescribe.
2. `emisso` es v0.1.x, su núcleo de emisión son stubs y su valor diferencial (vault + API) duplica lo que ya tenemos funcionando con RLS y auditoría.
3. La migración de folios es irreversible: si el contador se desalinea, no hay rollback limpio.

### Por qué B no es la opción por defecto

Adoptar el fork entero obliga a re-certificar la firma con el SII. El SII certifica al contribuyente, y un cambio de implementación de firma/TED es exactamente el tipo de cambio que dispara rechazos `505`/`LPX`. El beneficio (5 tipos DTE más) no compensa el riesgo si el negocio hoy sólo necesita boletas y facturas.

### Por qué A gana (con condiciones)

Porque el motor propio ya resuelve lo difícil y lo específico (CAF, TED, idempotencia, guardas fail-closed, RCOF), y porque los riesgos altos que tiene **no son de protocolo**: son de aislamiento, folios y archivo. Esos se arreglan en días, no en meses, y no requieren tocar la zona roja.

---

## 5. Veredicto preliminar

> **A — Mantener el motor propio y adoptar piezas externas puntuales.**

**Qué adoptar (y qué no):**

| Pieza | Decisión | Motivo |
|---|---|---|
| C14N / firma XMLDSig de `ruraldte` | **Evaluar como reemplazo futuro**, no ahora | Mejor que `xml-crypto` en determinismo, pero cambia bytes y exige re-certificar. Sólo con corpus dorado y envío real a maullín. |
| Corpus dorado y gates de CI de `ruraldte` | **Adoptar el enfoque ya** | Es la mitigación de R-25 y no requiere licencia ni código: es una práctica. |
| XSD y validación de estructura (43/46/110/111/112) | **Adoptar como referencia** cuando se necesiten esos tipos | Apache-2.0, aislable, sin impacto en el camino actual. |
| `consumo-folios` del fork | **Comparar con `rcof.ts`**, adoptar si cubre los "no utilizados" | Ataca R-11 directamente. |
| `emisso-sii` (librería) | **Sí, pero sólo RCV** | Es el único módulo realmente implementado del paquete; el núcleo DTE (`signDte`, `uploadDte`, `parseCaf`) son stubs. RCV es justo lo que al motor propio le falta. |
| `emisso-sii-api` (plataforma) | **No** | Duplica tenancy y persistencia (R-09) y su núcleo de emisión no funciona. |
| `LibreDTE` | **No** | AGPL-3.0 (R-29). |

**Condiciones para que este veredicto se sostenga (gates, en orden):**

1. **G1 — Baseline verde.** `npm run test:ci` en 510/510 (hoy 503/510) y 130/130 en `src/lib/sii` (hoy 128/130). Sin esto, el gate no distingue regresión de ruido. (R-24)
2. **G2 — Corpus dorado.** ≥1 XML firmado por tipo soportado, comparado byte a byte en CI. (R-25)
3. **G3 — Puerto de datos.** `SiiEngine` deja de exponer el cliente Supabase; toda query pasa por un puerto con `storeId` obligatorio. (R-05, R-23)
4. **G4 — Tenancy probada en negativo.** 6 tests de tienda ajena + 1 de concurrencia de folios. (R-06, R-12, R-26)
5. **G5 — Folios con traza.** Tabla de reservas + reconciliación + RCOF de no utilizados. (R-11)
6. **G6 — Archivo legal inmutable.** `upsert:false`, outbox de reintento, storage sin DELETE para `authenticated`. (R-15, R-16, R-17)

G1–G2 son de una semana y no requieren decisión de negocio. G3–G6 son el trabajo real y sí requieren priorización del dueño.

**Qué revertiría el veredicto:** que el negocio necesite 43/46/110/111/112 en menos de un trimestre. En ese caso pasa a **B**, pero vendorizando sólo el módulo de esos tipos, no el motor completo.

**Convergencia con los documentos hermanos.** El reporte final (`docs/operacion/sii-spike-reporte.md` §5) llega al mismo veredicto por otro camino —matriz funcional, no análisis de riesgo— y con dos matices que este documento adopta: (a) `emisso` sólo sirve por RCV porque su núcleo DTE no está implementado; (b) el bloqueo para pasar de "recepcionado" a "aceptado" no es técnico sino administrativo (`106 Usuario sin permiso de envío` en el portal del SII). Ese segundo punto **cambia el orden de prioridades**: de nada sirve un corpus dorado perfecto si el RUT no está habilitado para emitir. Va como condición G0 en la sección de gates del dueño, no en este documento.

---

## 6. Plan de pruebas exigible a cualquier cambio en la zona roja

Se aplica a **cualquier** modificación de `engine.ts`, `signer.ts`, `ted.ts`, `envio.ts`, `templates/*` o a la introducción de una pieza externa en ese camino.

### Nivel 0 — Gate de repositorio (obligatorio, hoy rojo)

| # | Prueba | Criterio |
|---|---|---|
| 0.1 | `npm run typecheck` | 0 errores |
| 0.2 | `npm run test:ci` | 510/510 (hoy 503/510); 130/130 en `src/lib/sii` (hoy 128/130) |
| 0.3 | `npm run build` | build de Next OK |
| 0.4 | `db:plan` contra prod | 0 migraciones pendientes; `039`/`041` aplicadas |

### Nivel 1 — Contrato de bytes (el que falta y más importa)

| # | Prueba | Criterio |
|---|---|---|
| 1.1 | Corpus dorado por tipo (33/34/39/41/52/56/61) | XML firmado idéntico byte a byte al corpus, con cert y CAF de fixture fijos |
| 1.2 | TED dentro del límite PDF417 | `≤ 1113` bytes, como exige `pdf417.ts:18` |
| 1.3 | Encoding | Todo XML de transmisión en ISO-8859-1; falla si hay >0xFF (`encoding.ts:17-33`) |
| 1.4 | Digest independiente | Verificar el `DigestValue` con una implementación distinta a la que firma |

### Nivel 2 — Semántica fiscal

| # | Prueba | Criterio |
|---|---|---|
| 2.1 | Cálculo de impuestos | Neto/IVA/total por línea y por total, incluyendo exentos y redondeo |
| 2.2 | CAF | Vencido, tipo distinto, RUT distinto, folio fuera de rango: los 4 rechazan **antes** de firmar |
| 2.3 | Idempotencia | Mismo `idempotency_key` → mismo folio, un solo documento |
| 2.4 | RCOF | `Emitidos + Anulados = Utilizados`; rangos contiguos correctos |
| 2.5 | Tipo 34 punta a punta | Ingesta de CAF 34 → emisión 34 → XML con `MntExe` e `IVA` ausente → RCOF/consumo correcto |

### Nivel 3 — Multitenancy y seguridad (hoy inexistente)

| #   | Prueba                          | Criterio                                                                    |
| --- | ------------------------------- | --------------------------------------------------------------------------- |
| 3.1 | Tienda ajena — emitir           | `storeId` ajeno → 403, sin leer `sii_config` ajena                          |
| 3.2 | Tienda ajena — enviar/consultar | `documentId` de otra tienda → 404, nunca 200 ni fuga de estado              |
| 3.3 | Tienda ajena — storage          | No puede leer ni escribir bajo otra carpeta                                 |
| 3.4 | Folios                          | 50 emisiones concurrentes → 50 folios distintos, 0 duplicados, 0 saltos     |
| 3.5 | Fuga por cliente                | Test estático: ningún archivo fuera de `src/lib/sii/**` importa `SiiEngine` |

### Nivel 4 — Integración real (manual, con checklist firmado)

| # | Prueba | Criterio |
|---|---|---|
| 4.1 | Maullín, un DTE por tipo | `STATUS=0` + `TRACKID`; veredicto consultado hasta `ACEPTADO` |
| 4.2 | Rechazo controlado | Provocar `505` y `LPX-00007` a propósito y verificar que se registran en `sii_logs` sin filtrar el PFX |
| 4.3 | Reintento tras caída de red | Timeout → `ERROR` auditado → reintento no duplica folio |

### Nivel 5 — Operación

| # | Prueba | Criterio |
|---|---|---|
| 5.1 | Archivo legal | Tras emitir, el objeto existe, el checksum coincide con `sii_documents`, y un segundo intento **no** lo sobrescribe |
| 5.2 | Fallo de storage | Simular error de bucket → documento queda `ARCHIVO_PENDIENTE` y se reintenta |
| 5.3 | Restauración | Bajar un XML del archivo y reenviarlo: el SII lo reconoce como el mismo documento |

**Regla de oro:** ningún cambio en la zona roja se mergea sin Nivel 0 + Nivel 1 verdes, y ningún cambio de firma/TED se considera terminado sin un 4.1 exitoso contra maullín.

---

## 7. Decisiones que requieren al dueño

1. **¿`razonSocial` del certificado debe venir del campo `O` (organización) o del prefijo del `CN`?** El test rojo lo expone y la respuesta define si se corrige código o expectativa (R-24).
2. **¿Se prioriza G3–G6 (aislamiento/folios/archivo) antes de sumar tenants?** Es la decisión que separa "funciona" de "es auditable".
3. **¿Hay fecha de negocio para 43/46/110/111/112?** Define si el veredicto se queda en A o migra a B.
4. **¿Se acepta un `NOTICE` de Apache-2.0 en el repo** si se vendoriza alguna pieza de `ruraldte`? (R-29)

---

## Anexo A — Método y evidencia

**Lectura de código (sólo lectura):** `src/lib/sii/*` (38 archivos sin tests), `src/app/api/sii/**`, `src/app/api/wizard/**`, `src/lib/crypto.ts`, migraciones `007, 027, 029, 030, 033, 034, 035, 038, 039, 040, 041` y grep dirigido sobre `001`/`006` (definición y policies de `sii_logs`), `.github/workflows/ci.yml`, `vercel.json`, `package.json`, `docs/integraciones/dte-api.md`, `docs/operacion/SII_ENTORNO_CERTIFICACION.md`, `docs/operacion/sii-spike-inventario-propio.md` (contraste final).

**Ejecución (sólo tests, sin tocar producción):**

```bash
npm run test:ci
# Test Suites: 4 failed, 51 passed, 55 total
# Tests:       7 failed, 503 passed, 510 total

npx jest src/lib/sii --silent
# Test Suites: 2 failed, 4 passed, 6 total
# Tests:       2 failed, 128 passed, 130 total
```

**Upstream (lectura pública):** `raw.githubusercontent.com/happier-milo/ruraldte-engine` (`README.md`, `deno.json`, `engine/pkcs12.ts`, `engine/xml-signature.ts`), `jsr.io/@ruraldte/engine`, `raw.githubusercontent.com/emisso-ai/emisso-sii/README.md`.

**Lo que este documento NO hace:** no modifica código, no toca `engine.ts`, no ejecuta emisiones reales contra el SII, no aplica migraciones, no mide performance (el costo por emisión es una estimación, no un benchmark).

## Anexo B — Correcciones de bajo costo, alto retorno

Ordenadas por (beneficio / esfuerzo):

| # | Acción | Esfuerzo | Riesgo que cierra |
|---|---|---|---|
| 1 | Desmarcar `test.failing` en `certificacion_xml.test.ts:230` | 1 línea | R-24 |
| 2 | Agregar `34` a `TIPOS_DTE_PERMITIDOS` (`caf-ingest.ts:10`) | 1 línea | R-30 |
| 3 | `upsert: false` + checksum en `engine.ts:526` | 3 líneas | R-15 |
| 4 | `CHECK` que prohíbe `test=true` en producción | 1 migración | R-27 |
| 5 | Quitar `DELETE` a `authenticated` en `sii-xml-archive` | 1 migración | R-17 |
| 6 | Trigger de auditoría en `sii_folios.folio_actual` | 1 migración | R-20 |
| 7 | `assert storeId === get_store_id()` en `initForStore` | ~5 líneas | R-06 |
| 8 | Regla ESLint: `SiiEngine` sólo importable desde `src/lib/sii/**` | 1 config | R-05 |
| 9 | Corpus dorado de 1 XML por tipo como snapshot de Jest | 1–2 días | R-25 |

Los puntos 1–8 son **menos de un día en total** y cierran seis riesgos altos. Ese es el argumento más fuerte del veredicto A: los riesgos que más duelen son los más baratos de arreglar, y ninguno de ellos se arregla migrando de motor.
