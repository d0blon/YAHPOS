# Multi-tenancy — Sección SII/DTE: folios, CAF, certificados y emisión

> **Alcance:** auditoría estática (solo lectura) del aislamiento por tenant de folios, CAF,
> certificados digitales, emisión y envío de DTE. No se modificó código, ni certificados, ni
> `.env.local`; no se ejecutó SQL contra ninguna base.
>
> **Repositorio auditado:** `austral-market-next` (YAHPOS!), checkout `c32d1c2`
> (`fix(lib/request-ip): resuelve la IP del rate limit con proxy de confianza (D-008)`),
> rama de trabajo del tablero `backend/t_4cf2070e`. El árbol tenía cambios de otros workers;
> las citas son al contenido leído en este checkout.
>
> **Regla de evidencia:** cada afirmación cita `archivo:línea`. Todo lo que depende del estado
> real de la base (grants, `pg_policies`, formato de las filas, flag `public` de los buckets)
> aparece en §9 como **NO VERIFICADO**, con la consulta exacta para cerrarlo.
>
> **Secretos:** este documento referencia ubicaciones (columna, variable, archivo), nunca
> valores. Los materiales de prueba del repo son sintéticos y están declarados como tales
> (`fixtures/dte/README.md:1-30`).

---

## 1. Resumen ejecutivo

El aislamiento **cross-tenant** del subsistema SII está bien encaminado: el `store_id` sale
siempre del perfil de la sesión —nunca del body ni de un header— (`src/lib/api-utils.ts:41-68`),
el motor filtra explícitamente por `store_id` en un cliente service-role
(`src/lib/sii/engine.ts:89-103`), la reserva de folios valida membresía dentro de la función
(`supabase/migrations/029_reserve_folios.sql:21-23`) y el CAF se valida contra el RUT del
emisor, el tipo de DTE, el rango y la vigencia de 6 meses **antes** de timbrar
(`src/lib/sii/caf.ts:61-124`, `src/lib/sii/engine.ts:390-403`).

Los riesgos reales **no son de cruce entre tiendas por código**, sino de tres clases:

1. **Una función `SECURITY DEFINER` sin chequeo de membresía** (`get_next_folio`,
   `007_sii_folio_rpc.sql:4-27`) cuya única barrera es un `REVOKE` que el propio repo declara
   como *no aplicado* (`039_function_privileges_hardening.sql:6`). Si el `REVOKE` no está en
   vivo, cualquier usuario autenticado puede consumir folios ajenos y leer el `caf_xml` ajeno
   → **P0 condicional**.
2. **Aislamiento por fila sin gate de rol**: las policies de `sii_folios` y `sii_config` son
   `FOR ALL` con `store_id = get_store_id()` y sin restricción de rol
   (`025_fix_get_store_id_live_lookup.sql:65-72`). Cualquier miembro de la tienda
   —incluido `customer`— es `authenticated` y por PostgREST con la anon key puede leer el CAF
   cifrado y **escribir** `folio_actual`, el certificado cifrado o el ambiente → **P1**.
3. **Clave de cifrado única y global**, sin derivación por tenant ni KMS
   (`src/lib/crypto.ts:16-35`), con relleno a 32 bytes cuando `NODE_ENV !== 'production'`
   (`src/lib/crypto.ts:23-25`) y una clave de 12 caracteres documentada en un entorno real
   (`docs/env.md:45`) → **P1**.

Además hay un defecto de integridad fiscal que no es de tenancy pero afecta folios: un folio
preasignado por el cliente no se contrasta con `folio_actual`
(`src/lib/sii/engine.ts:351-374`). El otro defecto de esta sección —un endpoint de certificación
que emitía DTEs reales con folios hardcodeados y sin marca de prueba— quedó cerrado el
2026-11-23 al eliminarse ese endpoint (rama `sii/t_221a0da2`, commit `aafc918`); ver P1-4.

---

## 2. Dónde se inyecta el tenant (mapa de puntos de entrada)

| Punto | Cómo se resuelve el tenant | Evidencia |
|---|---|---|
| Todas las rutas `/api/sii/**` con `withAuth` | `storeId` = `profiles.store_id` del `auth.uid()`; nunca del request | `src/lib/api-utils.ts:41-68` |
| Rutas que no usan `withAuth` (caf, enviar, estado, config, wizard) | `profiles.store_id` leído con el cliente de sesión | `api/sii/caf/route.ts:30-52`; `api/sii/enviar/route.ts:21-36`; `api/sii/estado/[id]/route.ts:22-31`; `api/sii/config/route.ts:67-73` |
| Motor DTE | `initForStore(storeId)` filtra `sii_config` por `store_id`, con cliente **service-role** (bypass RLS) | `src/lib/sii/engine.ts:89-103` |
| Emisión | `emitirDocumento(payload, storeId, metadata)`; el RUT emisor del payload se **sobrescribe** con `this.config.rutEmisor` | `src/lib/sii/engine.ts:376-381` |
| Envío | `enviarDocumentoAlSII(documentId, storeId)`; busca el documento con `.eq('id').eq('store_id')` | `src/lib/sii/engine.ts:573-587` |
| Cola offline del POS | `storeId` del body **comparado** contra el de la sesión, 403 si difiere | `api/sii/sync/route.ts:32-36` |
| Reserva de folios offline | `profile.store_id` pasado a `reserve_folios`, que revalida contra `get_store_id()` | `api/sii/folios/offline/route.ts:36-40`; `029:21-23` |
| Cross-store legítimo (plataforma) | Solo roles `developer`/`superadmin`, con `admin client` y filtro por `id` de config | `admin/facturacion/actions.ts:9,41-51`; `developer/actions/sii.ts:21-37,142-146` |

**Conclusión del punto:** no se encontró ningún endpoint SII que acepte `store_id` del cliente
para decidir el tenant. El único caso de tienda arbitraria es el camino de plataforma, gateado
por rol y con `UUID_RE` (`admin/facturacion/actions.ts:45-50`).

Cada request construye su propio `new SiiEngine()` (nunca singleton compartido), así que la
configuración (RUT, PFX, ambiente) no puede filtrarse entre requests:
`api/sii/documentos/route.ts:99-100`, `api/sii/enviar/route.ts:33-34`,
`api/sii/documentos/[id]/reintentar/route.ts:71-72`, `api/sii/estado/[id]/route.ts:59-60`,
`api/sii/sync/route.ts:100-101`, `api/sii/route.ts:36-37`,
`api/wizard/prueba/route.ts:89-90`.

---

## 3. Inventario de activos sensibles × tenancy × cifrado × riesgo

| # | Activo | Dónde vive | ¿Tenant-scoped? | Cifrado en reposo | Quién puede leerlo | Riesgo |
|---|---|---|---|---|---|---|
| 1 | **CAF completo** (incluye `<RSASK>`, clave privada con la que se firma el TED) | `public.sii_folios.caf_xml` (TEXT) — `006_consolidate_schema.sql:85-92` | **Sí**: `store_id` FK + policy `store_isolation_policy` (`025:71-72`) | **Sí, si el valor está en formato `02:` (AES-256-GCM)**; `decodeCaf` también acepta texto plano `<...` y CBC legacy (`caf-store.ts:10-23`) | Motor (service-role) y **cualquier `authenticated` de la tienda vía PostgREST** (policy sin rol) | **Alto** (P1-1, P1-6; P0-1 si el REVOKE de `get_next_folio` no está aplicado) |
| 2 | **Contador y rango de folios** (`folio_desde/hasta/actual`, `activo`) | `public.sii_folios` — `006:85-96` | **Sí** (`store_id`; UNIQUE `store_id,tipo_dte,folio_desde` en `038:197-198`) | N/A (no es secreto, es integridad) | Lectura: cualquier miembro. Escritura: la policy es `FOR ALL` sin gate de rol (`025:71-72`) | **Alto**: sobreconsumo/salto de folios vía UPDATE directo (P1-1) |
| 3 | **Certificado digital PFX** (cifrado) | `public.sii_config.certificado_pfx_encrypted` — `006:78` | **Sí** (`store_id`; UNIQUE `uq_sii_config_store` en `038:195-196`) | **Sí**: `encrypt()` AES-256-GCM con prefijo `02:` (`crypto.ts:28-35`), aplicado al subir (`wizard/certificado/route.ts:56`, `sii/config/route.ts:120-122`) | Motor (service-role) + cualquier `authenticated` de la tienda puede leer el **ciphertext** por PostgREST | **Medio-Alto** (ciphertext + clave global: P1-3) |
| 4 | **Password del PFX** (cifrada) | `public.sii_config.certificado_password_encrypted` — `006:79` | **Sí** | **Sí** (misma clave global) | Ídem anterior | **Medio-Alto** |
| 5 | **Clave maestra de cifrado** | Variable de entorno `SII_ENCRYPTION_KEY` (servidor), 32 chars exigidos en producción (`crypto.ts:16-22`) | **NO** — una sola clave para todas las tiendas | N/A (es la llave) | Proceso servidor | **Alto** si se filtra: descifra todos los CAF/PFX de todos los tenants. Sin KMS ni rotación por tenant (script manual: `scripts/rotate-sii-encryption-key.mjs`) |
| 6 | **Datos del emisor** (RUT, giro, acteco, resolución) | `public.sii_config` — `006:69-77` + `027:17-33` | **Sí** | No | Cualquier miembro de la tienda; las APIs de sesión no exponen columnas cifradas (`sii/config/route.ts:44-45`) | **Medio** (P1-1: escritura sin gate de rol permitiría cambiar `rut_emisor`/`environment`) |
| 7 | **DTE firmado (XML)** y XML de envío | `public.sii_documents.xml_content` / `xml_envio` (`006:104-105`) + bucket `sii-xml-archive` con ruta `${storeId}/${año}/${mes}/…` (`engine.ts:451,522-527`) | **Sí** (RLS `041:319-327`; policy de storage por carpeta `038:226-231`) | No (XML no lleva llaves; sí datos fiscales) | `authenticated` de la tienda (grants `041:356-358`) | **Medio** (P1-2: `DELETE`/`UPDATE` a cualquier `authenticated`) |
| 8 | **Historial de eventos y logs de llamadas al SII** | `sii_document_events`, `sii_logs` (`041:197-215,268-277`) | **Sí** (`041:329-347`) | No (resúmenes, sin token ni certificado: `041:281-283`) | `authenticated` de la tienda | **Bajo-Medio** |
| 9 | **Lote de folios reservado offline** | `localStorage` del navegador, clave `${storeId}:${tipoDte}` (`src/stores/siiStore.ts:19-35`; `src/lib/tenant-state.ts:57-74`) | **Sí** (prefijo por tienda + purga al cambiar de tenant) | No | Usuario/terminal de esa tienda | **Medio** (manipulable desde el cliente: P2-2) |
| 10 | **Material de prueba** (CAF sintético, PFX autofirmado) | `fixtures/dte/*.xml`, `fixtures/dte/emisor-prueba.pfx` (versionados) | N/A | No (no son secretos reales) | Público en el repo | **Bajo**: declarado sintético y regenerable (`fixtures/dte/README.md:1-30`); no hay CAF ni PFX productivos versionados (`.gitignore:89-99`) |

---

## 4. Folios: control de consumo y concurrencia

### 4.1 Lo que está bien

- **Reserva atómica online**: `get_next_folio(p_store_id, p_tipo_dte)` bloquea la fila con
  `FOR UPDATE`, ordena por `folio_desde ASC` y **incrementa el contador en la misma
  transacción** (`007_sii_folio_rpc.sql:17-43`). Dos emisiones simultáneas no pueden obtener el
  mismo folio dentro de una tienda.
- **Reserva de lote offline**: `reserve_folios` valida membresía contra `get_store_id()` antes
  de tocar nada (`029:21-23`), toma `FOR UPDATE` (`029:29-38`) y entrega `[v_actual, v_actual+tomar-1]`
  (`029:44-52`).
- **Devolución de folio si falla la emisión**: `liberarFolio` sólo revierte si
  `folio_actual = reservado + 1`, para no pisar un folio que otra emisión ya tomó
  (`engine.ts:182-192`, invocado en `engine.ts:550-552`).
- **Unicidad real**: índice parcial `(store_id, tipo_dte, folio)` que excluye
  `metadata.test=true` (`030:4-6`) + índice `(rut_emisor, tipo_dte, folio)` (`041:138-141`)
  + trigger con mensaje descriptivo (`032:15-51`).

### 4.2 Riesgos

| ID | Riesgo | Evidencia |
|---|---|---|
| **P0-1** | `get_next_folio` es `SECURITY DEFINER` y **no** valida que `p_store_id` sea la tienda del llamador: recibe la tienda como parámetro. Su única protección es el `REVOKE` de `032:61-63` (repetido en `039:12-13`), y el propio archivo 039 declara **"NO APLICADA aún"** (`039:6`). Con el `REVOKE` ausente, cualquier `authenticated` puede invocar `rpc/get_next_folio(<uuid ajeno>, 39)` y (a) consumir folios de otro tenant y (b) recibir el `caf_xml` de ese rango. | `007_sii_folio_rpc.sql:4-27` (sin `get_store_id()`), `032:61-63`, `039:6,12-13` |
| **P1-1** | La policy de `sii_folios` es `FOR ALL` con `store_id = get_store_id()` y **sin condición de rol**: cualquier membro `authenticated` de la tienda (incl. `customer`, que sí tiene `store_id` por `038:114-154`) puede por PostgREST leer `caf_xml` (ciphertext) y **actualizar** `folio_actual`/`activo`/`folio_hasta`, saltando el RPC y sus locks. | `025:71-72`; ausencia de `REVOKE`/grants por columna en migraciones (sólo existen para `sii_documents/events/logs`, `041:352-361`) |
| **P1-5** | Folio preasignado por el cliente **no** se contrasta con `folio_actual` ni con un lote reservado: el motor sólo verifica que el folio caiga dentro de algún CAF vigente del rango. | `engine.ts:351-374`; entrada del folio desde el POS en `sync/route.ts:32,93` |
| **P2-3** | `liberarFolio` es un `UPDATE` condicional no transaccional respecto del `INSERT` del documento; bajo concurrencia extrema puede devolver un folio ya consumido si el contador coincide. | `engine.ts:182-192` |
| **P2-2** | El pool de folios offline vive en el navegador; el servidor no puede distinguir un folio reservado legítimamente de uno inyectado desde devtools dentro del rango reservado. | `src/stores/siiStore.ts:19-35,113-134`; `folioKey()` |

---

## 5. CAF: almacenamiento, cifrado y acceso

- **No se guarda en Storage.** El CAF nunca se persiste en un bucket: el único bucket que el
  motor usa es `sii-xml-archive` para el DTE firmado (`engine.ts:522-527`). El bucket
  `sii_files` tiene policy (`038:233-238`) pero **no tiene ningún consumidor en `src/`**
  (grep de `storage.from(` sólo devuelve `sii-xml-archive`).
- **Se guarda cifrado en la fila**: `ingestarCaf` cifra con `encodeCaf` → `encrypt()`
  (AES-256-GCM, prefijo `02:`) antes del `upsert` (`caf-ingest.ts:152-170`;
  `caf-store.ts:10-12`; `crypto.ts:28-35`).
- **Tolerancia a texto plano**: `decodeCaf` acepta cualquier valor que empiece con `<` y lo
  devuelve tal cual (`caf-store.ts:19-23`). Es deliberado para filas históricas, pero implica
  que **el esquema no garantiza** que todas las filas estén cifradas: no hay `CHECK` de formato
  ni migración de datos verificada.
- **El CAF no sale por las APIs**: `GET /api/sii/caf` selecciona sólo
  `tipo_dte, folio_actual, folio_hasta, fecha_autorizacion` y devuelve únicamente
  `tipos_disponibles` (`api/sii/caf/route.ts:93-98,125-130`); la reserva offline devuelve sólo
  `start/end` (`api/sii/folios/offline/route.ts:45-52`). El comentario de `engine.ts` sobre
  "el CAF nunca sale del servidor" se cumple **en las rutas**, no a nivel de base (ver P1-1).
- **Validaciones antes de usar un CAF** (defensa real contra CAF ajeno/vencido):
  RUT del `<RE>` vs `sii_config.rut_emisor` (`caf.ts:69-83`), tipo de DTE (`caf.ts:85-90`),
  folio dentro de `D..H` (`caf.ts:92-97`), vigencia de 6 meses desde `FA` (`caf.ts:25,99-121`),
  invocadas en `engine.ts:390-403`. Si el RUT del CAF no coincide con el configurado, la emisión
  se aborta y el folio se devuelve.

---

## 6. Certificados digitales

- **Almacenamiento:** tabla `public.sii_config`, columnas `certificado_pfx_encrypted` y
  `certificado_password_encrypted` (`006:78-79`). No hay secret manager ni storage externo.
- **Cifrado:** `encrypt()` AES-256-GCM con `SII_ENCRYPTION_KEY` de 32 caracteres
  (`crypto.ts:16-35`); se aplica al cargar el PFX desde el wizard
  (`wizard/certificado/route.ts:56-71`) y desde `POST /api/sii/config`
  (`sii/config/route.ts:120-125`).
- **Nunca se devuelve al navegador:** el GET de configuración excluye explícitamente las
  columnas cifradas (`sii/config/route.ts:44-45`) y el POST las borra de la respuesta aunque el
  `select()` las traiga (`sii/config/route.ts:130-138`). `/api/sii/auth/token` descifra el PFX
  en servidor y responde sólo `{success:true}` sin exponer el token
  (`api/sii/auth/token/route.ts:57-72`).
- **Validación por tenant antes de firmar:**
  - el RUT del certificado se extrae del CN/OU y se compara con `rut_emisor`
    (`emisor-config.ts:157-162`);
  - la vigencia se valida fail-closed en el constructor del firmante
    (`signer.ts:71-79`);
  - el PFX que falla al abrirse no cae a modo mock silencioso: el motor exige signer real
    (`engine.ts:63-70,319`) y el endpoint de token responde 422
    (`api/sii/auth/token/route.ts:63-68`).
- **Rotación/expiración:** no hay rotación automática ni alerta por vencimiento en el código.
  `sii_config.certificado_expira` existe (`006:81`) y se devuelve en el GET
  (`sii/config/route.ts:45`), pero ninguna ruta la calcula ni la actualiza: la fecha la aporta
  el wizard al subir, o queda `NULL`. La rotación de la **clave** sí tiene procedimiento manual
  documentado (`docs/env.md:109`, `scripts/rotate-sii-encryption-key.mjs`).
- **¿Certificados compartidos entre tenants?** No. Cada fila de `sii_config` es de una tienda
  (`UNIQUE (store_id)`, `038:195-196`) y el motor descifra el PFX de **esa** fila
  (`engine.ts:99-112`). No hay columna ni fallback a un certificado "de plataforma".

---

## 7. Emisión y envío: dónde puede romperse la correspondencia emisor↔tenant

Cadena verificada, de payload a SII:

1. `storeId` de la sesión → `initForStore()` carga `sii_config` de esa tienda
   (`engine.ts:98-103`), descifra PFX y password (`engine.ts:110-112`).
2. `RUTEmisor` del payload se **sobrescribe** con el config de la tienda; un payload malicioso
   no puede declarar otro emisor (`engine.ts:376-381`).
3. El CAF se valida contra ese RUT (`engine.ts:390-403`).
4. La firma usa el PFX de la tienda (`engine.ts:440-443`).
5. El sobre de envío usa `RutEmisor`/`RutEnvia` del mismo config
   (`engine.ts:610-611`; `envio.ts:95-99,142-149`).
6. El envío se hace al host que corresponde al **ambiente de la tienda**
   (`envio.ts:124-131`), y `environment` se lee de `sii_config` (`engine.ts:122`).
7. El archivo se archiva bajo `${storeId}/…` (`engine.ts:451,522-527`).

**Puntos débiles de esta cadena:**

| ID | Hallazgo | Evidencia |
|---|---|---|
| **P1-4** | **Resuelto 2026-11-23.** El endpoint de certificación que emitía con folios hardcodeados (`Folio: 1, 2, 3`), sin `metadata.test` y sin `get_next_folio` se eliminó (rama `sii/t_221a0da2`, commit `aafc918`): no queda superficie que emita DTEs fuera del motor con folios fijos. La certificación vigente usa el catálogo único `src/lib/sii/test-cases.ts` (`Folio: 0`), valida el CAF del tipo y deja que el motor reserve el folio real. | Verificado en el árbol: `src/app/admin/facturacion/pruebas/actions.ts:82`; `src/app/api/sii/` ya no tiene ruta de certificación; `030:4-6` |
| **P1-5** | El folio preasignado desde el POS no se valida contra el contador: se acepta cualquier folio dentro de `D..H` de algún CAF activo. Permite saltos y colisiones diferidas entre terminales. | `engine.ts:351-374`; `sync/route.ts:93` |
| **P2-5** | `SII_BASE_URL` permite redirigir el envío (que incluye el XML firmado y el `Cookie: TOKEN=…`) a un host arbitrario. Es una palanca de despliegue, pero no está restringida a dominios del SII. | `envio.ts:129-130,174-180` |
| **P2-4** | Los visores de XML/PDF permiten a `developer` leer documentos de otra tienda, pero la consulta va con el cliente de sesión y RLS (`store_id = get_store_id()`) no le devuelve filas: la rama es inalcanzable (funcional roto, **no** fuga). |  `api/sii/documentos/[id]/xml/route.ts:41-55`; `api/sii/documentos/[id]/pdf/route.ts:37-51`; `041:323-327` |

---

## 8. Estados, reintentos e idempotencia

- **No hay cola ni worker**: el envío es síncrono en el request, con 5 reintentos y backoff
  1.5x (máx 10 s) sólo para 5xx y errores de red; los 4xx no se reintentan
  (`envio.ts:151-210`). `vercel.json` no declara crons ni colas, y no hay `pg_cron`/`bullmq`
  en `src/`.
- **Idempotencia de emisión:** índice único parcial `(store_id, idempotency_key)`
  (`041:145-147`); al chocar, el motor relee el documento existente y lo devuelve con
  `idempotente: true` en vez de gastar otro folio (`engine.ts:487-513`;
  `api/sii/documentos/route.ts:116-129`).
- **Idempotencia de envío:** si ya hay `track_id`, `enviarDocumentoAlSII` corta y devuelve
  `yaEnviado` (`engine.ts:589-592`); `puedeReintentar` sólo admite `FIRMADO` o
  `RECHAZADO_SII` sin track (`dte-repository.ts:227-232`).
- **Claim de reintento concurrente:** `UPDATE … WHERE intentos_envio = actual` optimista; el
  segundo clic no encuentra la fila y responde 409 `REINTENTO_EN_CURSO`
  (`dte-repository.ts:201-217`; `api/sii/documentos/[id]/reintentar/route.ts:59-69`).
- **Auditoría de llamadas al SII** por `store_id`, con operación, endpoint, duración, resultado
  y ambiente, sin token ni certificado en el payload (`engine.ts:201-237,629-663`;
  `041:279-286`).
- **Aislamiento de los jobs:** al no haber jobs persistentes, no hay estado de worker
  compartido que pueda mezclar tenants; el único estado cliente es el `localStorage`
  tenant-scoped de §3 fila 9.

---

## 9. NO VERIFICADO (requiere acceso a la base / dashboard)

Todo lo siguiente es determinante para cerrar P0-1 y P1-1. **No ejecuté ninguna consulta**
(mandato de solo lectura, y las respuestas no deben imprimir valores cifrados).

```sql
-- 1. ¿Está aplicado el REVOKE de get_next_folio? (P0-1)
select has_function_privilege('authenticated','public.get_next_folio(uuid,integer)','EXECUTE') as auth_ejecuta,
       has_function_privilege('anon',         'public.get_next_folio(uuid,integer)','EXECUTE') as anon_ejecuta;
-- Esperado: false / false

-- 2. Grants de tabla en las tablas SII sin REVOKE explícito en migraciones (P1-1)
select table_name, grantee, string_agg(privilege_type, ',' order by privilege_type) as privs
from information_schema.role_table_grants
where table_schema='public'
  and table_name in ('sii_folios','sii_config','sii_certification_cases')
group by 1,2 order by 1,2;

-- 3. Policies reales (rol incluido) de las tablas SII (P1-1, P1-2)
select tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname='public'
  and tablename in ('sii_folios','sii_config','sii_documents','sii_document_events','sii_logs')
order by 1,2;

-- 4. ¿Quedan CAF en texto plano? (P1-6) — sólo conteo, nunca el valor
select count(*) filter (where caf_xml like '<%')  as caf_texto_plano,
       count(*) filter (where caf_xml like '02:%') as caf_gcm,
       count(*) filter (where caf_xml not like '02:%' and caf_xml not like '<%') as caf_cbc_legacy
from public.sii_folios;

-- 5. ¿Los buckets de SII son públicos? (P2-1)
select id, public from storage.buckets where id in ('sii-xml-archive','sii_files');
-- Esperado: public = false
```

Prueba negativa de tenancy pendiente (no ejecutada): con la sesión de un usuario `cashier` de
la tienda A, intentar por PostgREST `select caf_xml from sii_folios where store_id = <B>` (debe
devolver 0 filas), y `update sii_folios set folio_actual = folio_actual - 1 where store_id = <A>`
(no debería ser posible; hoy, según `025:71-72`, **sí lo sería**).

---

## 10. Gaps priorizados

### P0 (bloqueante: CAF o certificado accesible cross-tenant)

- **P0-1 — `get_next_folio` sin chequeo de membresía, protegido sólo por un `REVOKE` no
  verificado.**
  `007_sii_folio_rpc.sql:4-27` no valida `p_store_id` contra `get_store_id()`; la barrera es
  `032:61-63` y `039:6` declara esa migración **no aplicada**. Con el grant abierto, un
  `authenticated` de cualquier tienda obtiene `v_caf_xml` de otra tienda (ciphertext `02:`, o
  el XML íntegro con `<RSASK>` si la fila es legacy) y consume folios ajenos.
  **Cierre:** (a) verificar §9.1; (b) agregar dentro de la función
  `IF p_store_id IS DISTINCT FROM public.get_store_id() THEN RAISE EXCEPTION` —mismo patrón ya
  usado en `029:21-23`— para que la autorización no dependa de un `GRANT`; (c) aplicar 039/040.
  *Requiere autorización del dueño (toca RPC de folios).*

### P1 (alto: escalada intra-tenant o debilidad de cifrado con impacto fiscal)

- **P1-1 — Policies `FOR ALL` sin gate de rol en `sii_folios` y `sii_config`.**
  Cualquier `authenticated` con ese `store_id` (incluye `customer`) puede leer el CAF cifrado y
  el PFX cifrado, y **escribir** `folio_actual`, `folio_hasta`, `certificado_pfx_encrypted`,
  `rut_emisor` o `environment` por PostgREST, esquivando todos los gates de rol de las rutas.
  Evidencia: `025:65-72`; ninguna migración revoca privilegios de tabla ni columnas de estas dos
  tablas (sí lo hace `041:352-361` para las otras tres).
  **Cierre:** policies separadas por `cmd` con `to authenticated` + rol de `profiles`
  (`SII_MANAGEMENT_ROLES` para config y CAF; `SII_OPERATION_ROLES` para lectura operativa),
  `REVOKE` de `INSERT/UPDATE/DELETE` para `authenticated` en `sii_folios`/`sii_config`, y
  escritura sólo por service-role.

- **P1-2 — `sii_documents` borrable/editable por cualquier `authenticated` de la tienda.**
  `041:356-358` concede `select, insert, update, delete` a `authenticated` y la policy es
  `FOR ALL` sin rol (`041:322-327`): el registro de un DTE aceptado puede alterarse o
  eliminarse desde el navegador con la anon key. Rompe la trazabilidad legal (6 años).
  **Cierre:** `REVOKE DELETE, UPDATE` para `authenticated`; mutaciones sólo desde las rutas con
  `service_role` o funciones `SECURITY DEFINER` con claim de rol.

- **P1-3 — Clave de cifrado única y global, con relleno silencioso fuera de producción.**
  `crypto.ts:16-26`: una sola `SII_ENCRYPTION_KEY` para todos los tenants, sin derivación por
  `store_id` ni KMS; si `NODE_ENV !== 'production'` la clave se rellena/trunca a 32 bytes
  (`crypto.ts:23-25`) y `docs/env.md:45` documenta un entorno con clave de **12 caracteres**
  (entropía real 12, no 32) protegiendo CAF y PFX de todas las tiendas.
  **Cierre:** derivar clave por tenant (`HKDF(master, store_id)`), fallar cerrado si
  `NODE_ENV` no es `production` con clave distinta de 32, y rotar con el script existente.

- **P1-4 — La ruta de certificación emitía DTEs reales con folios hardcodeados y sin marca de
  prueba. RESUELTO (2026-11-23).** El endpoint se eliminó en la rama `sii/t_221a0da2`
  (commit `aafc918`); no quedan folios fijos en el código.
  **Cierre verificado:** el catálogo único `src/lib/sii/test-cases.ts` usa `Folio: 0` y el motor
  reserva el folio real del CAF; `api/wizard/prueba/route.ts` emite con `metadata.test=true`.

- **P1-5 — Folio preasignado sin contraste con `folio_actual`.** `engine.ts:351-374`.
  **Cierre:** rechazar folios `< folio_actual` o no incluidos en un lote reservado por ese
  terminal (tabla de reservas con `terminal_id`), y exigir `idempotency_key`.

- **P1-6 — CAF legacy en texto plano tolerado.** `caf-store.ts:19-23`.
  **Cierre:** `CHECK (caf_xml like '02:%')` tras migrar las filas (script de re-cifrado ya
  existe: `scripts/rotate-sii-encryption-key.mjs` procesa `sii_folios`,
  `rotate-sii-encryption-key.mjs:166`).

### P2 (medio/bajo)

- **P2-1 — Flag `public` de los buckets SII fuera de versionado.** `038:226-238` define
  policies pero ningún `insert into storage.buckets` crea `sii-xml-archive` ni `sii_files`:
  si el bucket quedó `public=true` en el dashboard, cualquier XML de DTE (RUT, montos, líneas)
  es legible por URL. Verificar §9.5 y fijarlo con migración.
- **P2-2 — Pool de folios offline manipulable en el cliente.** `siiStore.ts:19-35,113-134`.
- **P2-3 — `liberarFolio` no es atómico con el `INSERT` del documento.** `engine.ts:182-192`.
- **P2-4 — Rama `developer` inalcanzable en visores de XML/PDF** (`xml/route.ts:53`,
  `pdf/route.ts:49`): funcional roto, no fuga. Unificar con `createAdminClient()` + chequeo de
  `is_platform_role()` si el soporte necesita cross-store.
- **P2-5 — `SII_BASE_URL` sin allowlist** (`envio.ts:129-130`): permite exfiltrar XML firmado
  y token si se manipula esa variable. Restringir a los hosts del SII salvo en `NODE_ENV=test`.

---

## 11. Controles que NO deben romperse al aplicar el hardening

1. `reserve_folios` conserva `EXECUTE` en `authenticated` y su chequeo de membresía
   (`029:21-23`; advertido en `040:27-28`).
2. Los helpers `SECURITY DEFINER` (`get_store_id`, `is_platform_role`) conservan `EXECUTE` en
   `authenticated`: son la base de todas las policies (`040:24-25`).
3. `get_store_by_domain` debe seguir público para login/branding, devolviendo sólo branding
   (`038:82-108`).
4. `engine.ts`, `signer.ts` y `templates/*` son zona roja: ningún cambio de hardening debe
   alterar el orden TED→firma→XML ni los algoritmos exigidos por el SII (`040:31-34`).
5. El fail-closed actual (token MOCK, CAF vencido, RUT de certificado ≠ RUT emisor, PFX sin
   vigencia) debe sobrevivir a cualquier refactor: `engine.ts:63-70,319,323-328`,
   `emisor-config.ts:157-162`, `signer.ts:71-79`.

---

## 12. Limitaciones de esta auditoría

- **Sin acceso a la base ni al dashboard**: todo lo que depende del catálogo (`pg_policies`,
  `role_table_grants`, `storage.buckets`, formato de filas de `sii_folios`) queda en §9.
- **Sin emisión real**: no se emitió ningún DTE (ni en RE); este documento es análisis estático.
- **Checkout con cambios de otros workers** (`git status` mostraba archivos modificados): si
  alguno de ellos toca `src/lib/sii/**` o `src/app/api/sii/**` después de este commit, las
  líneas citadas pueden desplazarse.
- No se leyeron `.env.local`, certificados reales ni CAF productivos; las rutas de secretos se
  citan por columna/variable, nunca por valor.
