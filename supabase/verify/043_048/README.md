# Verificación y aplicación de 043 + 048 (tarjeta t_2f0116c2)

Estado al **2026-11-26**: las migraciones **NO están aplicadas** en producción
(`bddpzqayurvhgpllykku`). Este directorio deja todo listo para aplicarlas y
verificarlas en cuanto el dueño autorice y provea una vía de ejecución
(`SUPABASE_DB_URL`, token de Management API o SQL Editor).

| Artefacto | Qué es |
|---|---|
| `APPLY_043_048_sql_editor.sql` | Bundle generado (043 → 048 + tracking + checks) para pegar en el SQL Editor. 54 KB. |
| `build_bundle.mjs` | Generador del bundle desde las migraciones reales, con sha256. |
| `live_matrix.mjs` | Arnés de la matriz A-01…A-07 con un `customer` desechable real + limpieza. |
| `run_local.mjs` | Ensayo del bundle y del rollback en PostgreSQL 18 (embedded-postgres), sin tocar producción. |
| `last_run_before.json` | Evidencia del estado **pre-migración** (2026-11-26). |
| `043_hotfix_t_2f0116c2.patch` | Diff del hotfix de tipos en 043 (ver §5). |

sha256 de las fuentes al generar este bundle:

```
043_rls_role_scoped_policies.sql  4151a2d8d9523ed32bf1f699b515fdd44f9adec7b6c4eea44c9a5ec26dae446e
048_stores_supervisor_pin_hash.sql f81294053dd9b5cfcd0aeda6de6f898f7300b5351f02314637b28387423e71a1
```

---

## 1. Estado real de producción (verificado, no inferido)

Pruebas de sólo lectura contra `https://bddpzqayurvhgpllykku.supabase.co`:

| Prueba | Resultado | Lectura |
|---|---|---|
| `GET /rest/v1/stores?select=id,supervisor_pin_hash` (anon y service_role) | `400 42703` columna inexistente | **048 NO aplicada** |
| `POST /rest/v1/rpc/store_has_supervisor_pin` | `404 PGRST202` | **048 NO aplicada** |
| `POST /rest/v1/rpc/verify_store_supervisor_pin` | `404 PGRST202` | **048 NO aplicada** |
| `GET /rest/v1/` (OpenAPI): RPCs expuestas | 11, ninguna `current_store_role`/`has_store_role`/`is_store_member` | **043 NO aplicada** |
| `orders` / `settings` / `subscriptions` / `profiles` de la tienda | 48 / 53 / 1 / 9 filas visibles | base pre-043 |

Matriz **pre-migración** con un `customer` desechable real (`last_run_before.json`):

| Caso | HTTP real | Vulnerable |
|---|---|---|
| A-03 `POST /rest/v1/settings` | **201** | sí: cualquier miembro escribe settings |
| A-01 `PATCH /rest/v1/orders?id=<real>` | **200 + 1 fila** | sí: customer muta órdenes de la tienda |
| A-02 `PATCH /rest/v1/subscriptions?id=<real>` | **200 + 0 filas** | no explotable (grant sí, policy UPDATE no) |
| A-05a `GET /rest/v1/stores?select=id,config` | **200 + supervisorPin en claro** | sí: A-05 |
| A-05b `GET ...?select=supervisor_pin_hash` | **400 42703** | columna aún no existe |
| A-05c RPC `verify_store_supervisor_pin` | **404 PGRST202** | RPC aún no existe |
| A-07 `GET /rest/v1/profiles` | **200 + 9 filas** (PII de la tienda) | sí: H-03 |

Limpieza del ensayo: **0 residuos** de dominio (usuario auth, profile, user_stores,
fila settings y hasta las filas de `security_audit_log` del test). Los conteos
volvieron a 48/53/1/3/4.

Preflight de datos para el CHECK de roles de 043: 63 profiles con
`{owner:16, developer:3, customer:32, cashier:6, admin:1, manager:4, warehouse:1}`
— **todos** dentro de la lista de `check_role`; ninguno queda fuera. 043 no toca
`storage.*`.

## 2. Bloqueo actual para aplicar en vivo

Esta sesión/equipo **no tiene** ninguna de estas vías:

- `psql` en PATH, `supabase` CLI en PATH, `SUPABASE_DB_URL` / `DIRECT_DATABASE_URL`,
  `SUPABASE_ACCESS_TOKEN` ni `SUPABASE_PROJECT_REF` en el entorno.
- `.env.local` sólo trae `NEXT_PUBLIC_SUPABASE_URL`, anon key y service_role key
  (ninguna sirve para DDL: PostgREST no expone SQL; sus 11 RPCs son de negocio).
- El SQL Editor del dashboard está **sin sesión** (el navegador abre `sign-in`) y
  el vault de logins está vacío.
- El workflow `deploy.yml` de GitHub sí tiene `SUPABASE_DB_URL` como secret, pero
  (a) `main` **no contiene** 043/048, y (b) ese workflow también despliega la app
  a producción: usarlo excede esta tarjeta.

**Se necesita del dueño**: autorización explícita + respaldo/PITR confirmado y
una de estas vías:

1. **SQL Editor** (la más simple): pegar `APPLY_043_048_sql_editor.sql` completo
   y ejecutar. El bundle registra 043/048 en `supabase_migrations.schema_migrations`
   y recarga el schema cache de PostgREST.
2. **DB URL**: exportar `SUPABASE_DB_URL` (no commitear) y correr
   `node scripts/db-migrate.mjs --target production --plan` y luego
   `--apply --i-have-a-backup --allow-prod`. **Ojo:** en este working tree hay
   migraciones sin trackear (045/046/047 de otras tarjetas) y `db:migrate` aplica
   *todas* las pendientes; usar un checkout limpio de `backend/t_f91f8a8b` o el
   bundle del SQL Editor.
3. **Management API**: `npx supabase login` (device flow que el dueño aprueba en
   el navegador) y ejecutar el bundle por `POST /v1/projects/<ref>/database/query`
   con el access token. No requiere la password de la base.

## 3. Aplicación (SQL Editor) y verificación

1. Confirmar respaldo/PITR (Dashboard → Database → Backups).
2. SQL Editor → pegar `APPLY_043_048_sql_editor.sql` → Run.
   - 043 y 048 traen `begin/commit`: si una falla, esa migración se revierte entera.
   - Si 048 falla después de 043, 043 queda aplicada (mejora por sí sola); corregir
     y re-ejecutar el bundle (ambas son idempotentes).
3. Verificar la salida final del bundle: 2 filas en `schema_migrations`, columna
   `stores.supervisor_pin_hash`, 3 RPCs, policies `rls043_*` y
   `plaintext_pin=false` en todas las tiendas.
4. Matriz post-migración real:

```bash
node supabase/verify/043_048/live_matrix.mjs --phase after
```

Códigos esperados (los evalúa el arnés):

| Caso | Esperado post-043/048 |
|---|---|
| A-03 `POST /rest/v1/settings` | `401/403 42501` (RLS management-only) |
| A-01 `PATCH /rest/v1/orders` | `200` con **0 filas** (o `42501`) |
| A-02 `PATCH /rest/v1/subscriptions` | `401/403 42501` (grant revocado) |
| A-05a `GET stores?id,config` | `200` sin `supervisorPin` (o 0 filas / 42501) |
| A-05b `GET stores?select=supervisor_pin_hash` | `401/403 42501` (column grant) |
| A-05c RPC `verify_store_supervisor_pin` (customer) | `403 42501` con mensaje `prohibido` |
| A-07 `GET /rest/v1/profiles` | `200` con **1 fila** (la propia) |

El arnés crea su propio `customer` desechable (GoTrue Admin API), firma un JWT
real y limpia usuario, profile, user_stores, settings y auditoría al final.
Reporta `cleanup_ok` y los residuos en el JSON.

## 4. Rotación del PIN de la tienda `c828f16e-4572-4700-97e6-66b6180d6a9d`

El PIN actual estuvo expuesto en claro en `stores.config`; debe rotarse a un PIN
**nuevo** elegido por el dueño (nunca reutilizar el expuesto).

**Cuidado:** `set_store_supervisor_pin()` usa `auth.uid()`; ejecutada desde el SQL
Editor o psql (rol `postgres`, sin JWT) devuelve `sin tienda asociada`. Opciones:

- **Con sesión real owner/manager** (PostgREST):
  `POST /rest/v1/rpc/set_store_supervisor_pin {"p_pin":"<nuevo>"}` con el JWT del
  manager. Es la vía prevista por 048.
- **Como postgres** (SQL Editor / psql), escritura directa con bcrypt:

```sql
update public.stores
   set supervisor_pin_hash = extensions.crypt('<PIN-NUEVO>', extensions.gen_salt('bf', 10))
 where id = 'c828f16e-4572-4700-97e6-66b6180d6a9d';
```

Después de 048, el backfill ya creó el hash desde el PIN viejo y borró
`config->>'supervisorPin'`; la rotación reemplaza ese hash. Comprobar con
`store_has_supervisor_pin()` = true y `verify_store_supervisor_pin('<nuevo>')` =
true (como manager/cashier), y que `config ? 'supervisorPin'` sea `false`.

## 5. Hallazgos que cambian el plan

### 5.1 HOTFIX obligatorio en 043: `orders.user_id` es TEXT

En producción `orders.user_id` es **text** (guarda ids legacy tipo `"1"`), no
uuid. Las 4 comparaciones con `auth.uid()` (uuid) hacían fallar la creación de
las policies con `operator does not exist: text = uuid`, y 043 no se podía
aplicar. El fix castea a text:

```sql
user_id = (select auth.uid())::text          -- orders select_own / insert_self
o.user_id = (select auth.uid())::text        -- order_items select / insert_own
```

Está aplicado en `supabase/migrations/043_rls_role_scoped_policies.sql` (con
comentario `HOTFIX t_2f0116c2`) y en `043_hotfix_t_2f0116c2.patch`. **QA debe
re-correr su suite 118/118 con este archivo antes de aplicar.** Tipos ya
verificados con literales no-UUID: `orders.store_id/picker_id/branch_id`,
`user_stores.user_id`, `pos_drafts.user_id`, `profiles.id/store_id` y
`settings.store_id` son uuid; `order_items.order_id` es bigint.

### 5.2 Orden de despliegue de la UI del PIN

048 instala un trigger que **descarta silenciosamente** `supervisorPin` de
`config`. La UI actual (pre-048) sigue escribiendo ahí: el guardado parecerá
funcionar pero no persistirá, y el estado “hay PIN” se leerá de `config` (vacío).
Hay que desplegar la UI que usa `store_has_supervisor_pin()` / RPCs
(tarjeta t_dd6e44f3) junto con o inmediatamente después de 048.

### 5.3 Migraciones pendientes fuera de alcance

Producción no tiene 042 (`stores.domain_verified` ausente) ni 045/046/047.
043/048 **no las necesitan** (probado en PostgreSQL 18 sin ellas), pero
`db:migrate` las aplicaría si se corre desde este working tree sucio. Auditoría
de pendientes recomendada en tarjeta aparte.

### 5.4 `anon` pierde SELECT en `stores`

048 revoca el grant de tabla de `anon`. El branding público ya se sirve por
`get_store_by_domain()` (038); se revisó el código de `main`: todas las lecturas
de `stores` listan columnas explícitas (ningún `select('*')`), así que el cambio
de grants no rompe esos call sites.

## 6. Rollback

| Migración | Rollback | Notas |
|---|---|---|
| 043 | `supabase/rollbacks/043_rls_role_scoped_policies.down.sql` | restaura policies pre-043 (degrada seguridad) |
| 048 | `supabase/rollbacks/048_stores_supervisor_pin_hash.down.sql` | **nuevo en esta tarjeta**: quita RPCs/trigger y restaura grants de tabla, **sin dropear** la columna ni perder hashes. El PIN en claro de `config` no se puede recuperar: si se vuelve al frontend viejo hay que reponer un PIN nuevo a mano (bloque comentado al final del archivo). |

## 7. Evidencia local (PostgreSQL 18 real)

`node supabase/verify/043_048/run_local.mjs` — base efímera `embedded-postgres`
18.7 con roles y `auth.uid()` tipo Supabase, `pgcrypto` en schema `extensions` y
baseline 047 + tablas que 043/048 tocan. Resultado: **18/18 PASS**, incluyendo:

- bundle completo corre en una sola pasada y registra 043/048;
- backfill bcrypt y limpieza de `config->>'supervisorPin'`, resto de config intacto;
- trigger descarta re-introducir el PIN; 59 policies `rls043_*`;
- `authenticated` sin grant de tabla, con grant de columna en `config` y **sin**
  grant en `supervisor_pin_hash`;
- rollback 048 deja RPCs/trigger fuera, grants de tabla restaurados y hash intacto;
- re-aplicar 048 es idempotente y conserva el hash.
