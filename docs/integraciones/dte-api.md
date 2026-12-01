# API y persistencia de documentos DTE

Soporte de datos y endpoints para el ciclo de vida de un DTE (Documento Tributario
Electrónico). Cubre la migración `041_dte_documents_lifecycle.sql`, el repositorio
`src/lib/sii/dte-repository.ts`, la auditoría `src/lib/sii/audit.ts` y las rutas bajo
`/api/sii/documentos`.

## 1. Modelo de datos

### `sii_documents` (columnas agregadas por 041)

| Columna | Tipo | Para qué |
|---|---|---|
| `rut_emisor` | varchar(20) | RUT del emisor con DV. Junto a `tipo_dte` y `folio` identifica el documento. |
| `rut_receptor` | varchar(20) | RUT del receptor declarado (`66666666-6` en boletas). |
| `razon_social_receptor` | varchar(200) | `RznSocRecep` del DTE. |
| `fecha_emision` | date | `FchEmis` del DTE. **No** es `created_at`. |
| `mnt_neto`, `mnt_exe`, `mnt_iva` | integer | Desglose de montos. `monto_total` ya existía. |
| `ted_xml` | text | Timbre Electrónico (TED) embebido, extraído del XML firmado. |
| `ambiente` | varchar(20) | `certification` \| `production`, copiado de `sii_config`. |
| `idempotency_key` | text | Clave del cliente para reintentos seguros. Única por tienda. |
| `intentos_envio` | integer | Contador de reintentos; se usa como claim optimista. |
| `enviado_at`, `aceptado_at` | timestamptz | Marcas de tiempo de envío y aceptación. |
| `sii_glosa` | text | Glosa legible del SII (complementa `sii_response`). |

Columnas preexistentes que se conservan: `xml_content` (XML firmado), `xml_envio`
(sobre EnvioDTE), `track_id`, `estado`, `estado_sii`, `sii_response`, `metadata`,
`storage_path`.

El backfill de la migración completa `rut_emisor` desde `sii_config`,
`fecha_emision` desde `created_at::date`, el desglose desde `metadata` (sólo valores
numéricos) y normaliza `estado_sii NULL` a `PENDIENTE`. No inventa montos.

### `sii_document_events` (nueva)

Historial append-only por documento: `EMISION`, `ENVIO`, `CONSULTA_ESTADO`,
`ACUSE`, `RECHAZO`, `REINTENTO`, `TRANSICION_ESTADO`, `ANULACION`. Guarda
`estado_anterior`, `estado_nuevo`, `track_id`, `origen` (`motor` \| `api` \| `sistema`)
y `detalle` JSONB.

Un trigger (`trg_sii_document_log_transition`) inserta `TRANSICION_ESTADO` en cada
`UPDATE` de `estado`/`estado_sii`, aunque el escritor se olvide de registrar el
evento. Los cambios de estado nunca quedan sin traza.

### `sii_logs` (columnas agregadas)

Tabla de auditoría existente, extendida para registrar **cada llamada al SII**:

| Columna | Contenido |
|---|---|
| `operacion` | `SEMILLA` \| `TOKEN` \| `ENVIO_DTE` \| `CONSULTA_ESTADO` \| `CONSULTA_ACEPTACION` |
| `endpoint` | `GetTokenFromSeed`, `DTEUpload`, `QueryEstUp`, `MOCK_DTEUpload`… |
| `request_resumen` | XML de envío sin firma ni detalles, o JSON truncado |
| `response_resumen` | `STATUS`, `TRACKID`, `GLOSA` o cuerpo truncado |
| `resultado` | `OK` \| `ERROR` \| `TIMEOUT` |
| `http_status`, `duracion_ms`, `ambiente`, `document_id` | contexto de la llamada |

Reglas de redacción en `src/lib/sii/audit.ts`: el token de sesión del SII, la cookie
`TOKEN=` y los bloques `<Signature>`/`<SignatureValue>` se reemplazan por
`[REDACTADO]`/`[FIRMA]` antes de persistir. Los resúmenes se truncan a 1.200
caracteres. Si la tabla no tiene las columnas (migración no aplicada), el registro
falla en silencio y la operación del DTE continúa.

## 2. Índices, unicidad e idempotencia

| Objeto | Definición | Qué garantiza |
|---|---|---|
| `sii_documents_store_folio_key` (030) | único `(store_id, tipo_dte, folio)` WHERE `metadata.test <> 'true'` | No repetir folio en una tienda. |
| `sii_documents_rut_tipo_folio_key` (041) | único `(rut_emisor, tipo_dte, folio)` WHERE `rut_emisor IS NOT NULL AND metadata.test <> 'true'` | Un folio real es único **por emisor**, aunque la empresa tenga varias tiendas. |
| `sii_documents_idempotency_key` (041) | único `(store_id, idempotency_key)` WHERE `idempotency_key IS NOT NULL` | Un reintento del mismo request no crea otro documento ni gasta folio. |
| `idx_sii_documents_tipo_folio` | `(tipo_dte, folio)` | Búsqueda por folio. |
| `idx_sii_documents_rut_receptor` | `(rut_receptor)` | Documentos de un cliente. |
| `idx_sii_documents_store_estado` | `(store_id, estado_sii)` | Listado por estado. |
| `idx_sii_documents_store_fecha` | `(store_id, fecha_emision DESC, created_at DESC)` | Listado por rango de fecha. |
| `idx_sii_document_events_document` / `_store_tipo` / `_store_fecha` | — | Historial por documento y feed por tienda. |
| `idx_sii_logs_document` / `_store_operacion` / `_resultado` | — | Auditoría por documento, operación y fallos. |

Las emisiones de certificación (`metadata.test = true`) quedan fuera de las
unicidades: el set del SII reemite los mismos folios a propósito.

### Idempotencia de emisión

`POST /api/sii/documentos` con `idempotencyKey`:

1. El motor inserta el documento con `idempotency_key`.
2. Si el índice único rechaza el insert (23505), el motor busca el documento
   existente por `(store_id, idempotency_key)` y devuelve `{ success: true,
   idempotente: true }` con el folio original. **No se consume un folio nuevo.**
3. La ruta responde 200 (no 201) y no registra un segundo evento `EMISION`.

Sin `idempotencyKey`, el índice `(rut_emisor, tipo_dte, folio)` sigue impidiendo
duplicar un folio real: el intento responde `409 FOLIO_DUPLICADO`.

### Idempotencia de reintento

`POST /api/sii/documentos/[id]/reintentar` usa tres capas:

1. `puedeReintentar()`: con `track_id` el SII ya recibió el DTE → 409. Un rechazo con
   track id se corrige con nota de crédito, no reenviando el mismo folio.
2. `reclamarReintento()`: `UPDATE ... SET intentos_envio = intentos_envio + 1 WHERE
   intentos_envio = <valor leído>`. Dos clics simultáneos: sólo uno obtiene la fila;
   el otro recibe `409 REINTENTO_EN_CURSO` sin llamar al SII.
3. El motor (`yaFueRecibido`) evita un segundo envío si el estado ya es
   `ENVIADO`/`ACEPTADO`.

## 3. RLS

Las tres tablas (`sii_documents`, `sii_document_events`, `sii_logs`) tienen
`ENABLE` + `FORCE ROW LEVEL SECURITY` y la misma política del resto del sistema:

```sql
create policy store_isolation_policy on public.sii_documents
  for all to authenticated
  using (store_id = public.get_store_id())
  with check (store_id = public.get_store_id());
```

`get_store_id()` (025) resuelve la tienda del `auth.uid()` contra `profiles`. No se
agrega lectura de plataforma: el soporte usa `service_role` desde el servidor, igual
que el motor. Los endpoints usan el cliente de sesión (no el admin) para las
lecturas, así que un `store_id` de otra tienda no es visible ni manipulable.

Verificación (en PostgreSQL real): un tenant no ve documentos, eventos ni logs del
otro (0 filas) y un `INSERT` con `store_id` ajeno falla con `42501`.

## 4. Endpoints

Todas las rutas exigen sesión y rol en `SII_OPERATION_ROLES`
(`owner`, `admin`, `manager`, `cashier`, `developer`) o `superadmin`. El `store_id`
sale del perfil, nunca del body ni del query.

### `POST /api/sii/documentos` — emitir

Body:

```json
{
  "payload": {
    "Encabezado": {
      "TipoDTE": 39,
      "Folio": 0,
      "FchEmis": "2026-11-23",
      "RUTRecep": "66666666-6",
      "RznSocRecep": "Consumidor Final",
      "MntTotal": 1190
    },
    "Detalles": [
      { "NmbItem": "Café 250g", "QtyItem": 1, "PrcItem": 1190, "MontoItem": 1190 }
    ]
  },
  "idempotencyKey": "pos-venta-8812",
  "metadata": { "offline_id": "8812" }
}
```

- `Folio: 0` (u omitido) hace que el motor reserve el siguiente folio del CAF.
- `idempotencyKey` es opcional pero **recomendada**: es la única forma de reintentar
  sin riesgo de consumir otro folio.

Respuestas:

| Código | Body | Cuándo |
|---|---|---|
| 201 | `{ success, documentId, folio, idempotente: false, documento }` | DTE firmado y persistido. |
| 200 | `{ success, documentId, folio, idempotente: true, documento }` | La clave ya existía: se devuelve el DTE original. |
| 400 | `{ error, details }` | Payload inválido (falta `Encabezado`/`Detalles`/`TipoDTE`). |
| 403 | `{ error }` | Rol sin permiso. |
| 409 | `{ success: false, error, code: "FOLIO_DUPLICADO" }` | Folio real ya emitido para ese RUT y tipo. |
| 422 | `{ success: false, error, code: "EMISION_FALLIDA" }` | Fallo del motor (CAF, firma, configuración). |

La emisión **no** envía al SII: deja el DTE en `FIRMADO` / `PENDIENTE`.

### `GET /api/sii/documentos` — listar

Query: `desde`, `hasta` (`AAAA-MM-DD`, sobre `fecha_emision`), `estado`
(`PENDIENTE|ENVIADO|ACEPTADO|RECHAZADO_SII`), `tipo` (33/39/41/52/56/61),
`rutReceptor`, `limit` (1–200, default 50), `offset` (default 0).

```json
{
  "items": [ { "id": "…", "tipo_dte": 39, "folio": 101, "estado_sii": "ACEPTADO", "…": "…" } ],
  "total": 1,
  "limit": 50,
  "offset": 0,
  "filtros": { "desde": "2026-11-01", "hasta": "2026-11-30", "estado": "ACEPTADO", "tipo": 39, "rutReceptor": null }
}
```

### `GET /api/sii/documentos/[id]` — estado persistido

Devuelve `{ documento, eventos }` sin llamar al SII. Un id de otra tienda responde
404 (RLS no lo devuelve). Para preguntarle el veredicto al SII existe
`GET /api/sii/estado/[id]`, que actualiza `estado_sii` y registra la consulta.

### `POST /api/sii/documentos/[id]/reintentar` — reintentar envío

Sin body. Reenvía al SII un DTE `FIRMADO` o `RECHAZADO` sin track id.

| Código | Body | Cuándo |
|---|---|---|
| 200 | `{ success, documentId, trackId, yaEnviado, estado, estado_sii }` | Enviado (o ya estaba enviado). |
| 404 | `{ error }` | Documento inexistente o de otra tienda. |
| 409 | `{ success: false, error, estado, estado_sii, track_id }` | Ya tiene track id / aceptado / enviado. |
| 409 | `{ success: false, error, code: "REINTENTO_EN_CURSO" }` | Otra petición reclamó el reintento. |
| 502 | `{ success: false, error, estado, estado_sii }` | El SII o el motor fallaron. |

### Flujo de estados

```
POST /documentos ──► FIRMADO / PENDIENTE
                       │
     POST /documentos/[id]/reintentar ──► ENVIADO (track_id, enviado_at)
                       │                        │
                       │                        ├─ GET /api/sii/estado/[id] ──► ACEPTADO (aceptado_at)
                       │                        └─ GET /api/sii/estado/[id] ──► RECHAZADO (sii_response)
                       └─ fallo de envío ──► RECHAZADO / RECHAZADO_SII (sin track_id → reintentable)
```

Cada transición deja un `sii_document_events` (trigger) y cada llamada al SII deja
un `sii_logs` con `event_type = 'SII_CALL'`.

## 5. Migración

```bash
# 1. Plan (no aplica nada)
node scripts/db-migrate.mjs --target staging --plan

# 2. Aplicar (requiere SUPABASE_DB_URL o el CLI linkeado)
node scripts/db-migrate.mjs --target staging --apply

# 3. Rollback
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
  -f supabase/rollbacks/041_dte_documents_lifecycle.down.sql
```

Aplicada en orden: después de 040. Es idempotente (`IF NOT EXISTS` / `DROP ... IF
EXISTS`), así que puede reejecutarse sin efectos. Los `CHECK` se agregan `NOT VALID`
para no bloquear por datos históricos; tras limpiar datos se pueden validar:

```sql
alter table public.sii_documents validate constraint sii_documents_estado_check;
alter table public.sii_documents validate constraint sii_documents_estado_sii_check;
alter table public.sii_logs validate constraint sii_logs_resultado_check;
alter table public.sii_logs validate constraint sii_logs_operacion_check;
```

### Verificación reproducible

`supabase/verify/041/run.mjs` levanta un PostgreSQL efímero (embedded-postgres),
aplica un baseline que imita el esquema vivo de Supabase y corre 44 checks:
esquema, backfill, RLS cruzada, unicidades, idempotencia, eventos, auditoría,
rollback y reaplicación.

```bash
npm install --no-save embedded-postgres pg
node supabase/verify/041/run.mjs
```

Resultado esperado: `TODO OK — 44/44 checks`.

Pruebas de la API (contrato HTTP, motor mockeado):

```bash
npx jest src/__tests__/unit/dte_api_routes.test.ts src/lib/sii/__tests__/dte_lifecycle.test.ts
```

## 6. Prueba manual con un DTE de prueba

Con la migración aplicada y una sesión iniciada en la app, el `id` de la tienda en
`profiles.store_id` y las cookies `sb-*-auth-token` del navegador:

```bash
BASE=http://localhost:3000
COOKIE='sb-<ref>-auth-token=<valor>'   # DevTools → Application → Cookies

# 1. Emitir un DTE de prueba (boleta exenta, sin CAF real en certificación)
curl -sS -X POST "$BASE/api/sii/documentos" \
  -H 'content-type: application/json' -H "Cookie: $COOKIE" \
  -d '{
    "payload": {
      "Encabezado": {"TipoDTE": 39, "Folio": 0, "FchEmis": "2026-11-23", "RUTRecep": "66666666-6", "MntTotal": 1000},
      "Detalles": [{"NmbItem": "Producto de prueba", "QtyItem": 1, "PrcItem": 1000, "MontoItem": 1000}]
    },
    "idempotencyKey": "manual-test-2026-11-23-01"
  }'

# 2. Repetir la MISMA llamada: debe responder 200 con el mismo folio e idempotente=true

# 3. Consultar estado persistido + eventos
curl -sS "$BASE/api/sii/documentos/<documentId>" -H "Cookie: $COOKIE"

# 4. Listar por rango y estado
curl -sS "$BASE/api/sii/documentos?desde=2026-11-01&hasta=2026-11-30&estado=PENDIENTE" \
  -H "Cookie: $COOKIE"

# 5. Reintentar el envío
curl -sS -X POST "$BASE/api/sii/documentos/<documentId>/reintentar" -H "Cookie: $COOKIE"
```

Auditoría de las llamadas al SII del documento:

```sql
select operacion, endpoint, resultado, duracion_ms, http_status,
       left(request_resumen, 80) as request, left(response_resumen, 80) as response,
       created_at
  from public.sii_logs
 where document_id = '<documentId>'
 order by created_at;
```

## 7. Decisiones y límites

- **Una sola tabla de auditoría.** Se extendió `sii_logs` en vez de crear
  `sii_audit_calls`: el motor ya escribía ahí y partir la auditoría en dos tablas
  habría dejado llamadas sin trazabilidad en una de ellas.
- **Unicidad por RUT, no por tienda.** Dos tiendas de la misma empresa comparten
  rangos de folio; el índice `(rut_emisor, tipo_dte, folio)` es el que evita el
  duplicado real.
- **Sin lectura de plataforma en RLS.** Consistente con las tablas SII existentes:
  el soporte opera con `service_role` desde el servidor.
- **`estado` y `estado_sii` conviven.** La UI histórica lee `estado`; la API filtra
  por `estado_sii`. La migración valida ambos sets de valores.
- **Fuera de alcance:** acuses automáticos de aceptación (se consumen vía
  `GET /api/sii/estado/[id]`), libro de compras/ventas y nota de crédito automática
  para corregir un rechazo con track id.
