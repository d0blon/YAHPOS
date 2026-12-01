# Comparativa de multi-tenancy: Vercel Platforms vs. Spree vs. YAHPOS

> **Estado:** propuesta de arquitectura (insumo para `docs/operacion/multitenancy-analysis.md`).
> **Autor:** rol `arquitecto`. **Fecha:** 2026-11-23. **Rama de trabajo:** ninguna (documento no commiteado; ver §9).
> **Alcance:** investigación externa + lectura estática del repo. No se ejecutó código, SQL ni despliegues.
> **Regla de lectura:** toda afirmación sobre terceros lleva fuente enlazada en la misma fila o párrafo. Toda afirmación sobre el repo lleva `archivo:línea`. Lo que no pude verificar en vivo está marcado **A VERIFICAR**.

---

## 1. Resumen ejecutivo

Los tres modelos comparados separan tenants en **la capa de aplicación**, no en la de infraestructura:

| | Dónde vive el límite entre tenants | Qué NO resuelve |
|---|---|---|
| **Vercel Platforms** | `proxy.ts` resuelve host → tenant y lo inyecta como header; el filtrado por `tenantId` lo escribe el desarrollador en cada consulta | Aislamiento de datos: Vercel lo declara responsabilidad de la app ([concepts](https://vercel.com/docs/platforms/multi-tenant-platforms/concepts)) |
| **Spree** | `default_scope` de Rails sobre `tenant_id` (gem `spree_multi_tenant`, licencia Enterprise) | Consultas que escapan del scope (`insert_all`/`upsert_all`) requieren `tenant_id` manual ([core concepts](https://spreecommerce.org/docs/developer/multi-tenant/core-concepts)) |
| **YAHPOS hoy** | Postgres RLS sobre `store_id` + resolución de host en `src/proxy.ts` | Zonas sin policy, `service_role`, funciones `SECURITY DEFINER` y propagación de headers (ver §5) |

Conclusión: **el patrón de YAHPOS (base compartida + RLS) es el correcto para el tamaño actual y no debe cambiarse**; lo que falta es disciplina de borde (headers no falsificables, verificación de dominio, suite de tests de aislamiento) y un **escape hatch** deliberado para tenants que exijan silo. Ese híbrido es exactamente el *bridge model* de AWS ([whitepaper](https://docs.aws.amazon.com/whitepapers/latest/saas-tenant-isolation-strategies/the-bridge-model.md)).

---

## 2. Vercel Platforms (multi-tenant Next.js)

### 2.1 Modelo y resolución de tenant
- Dos arquitecturas oficiales: **multi-tenant** (un codebase, **un deployment**, muchos dominios) y **multi-project** (un proyecto y deployment por tenant, con env vars y builds aislados). La elección es de producto: multi-tenant cuando la funcionalidad es igual y solo cambia el contenido ([Vercel for Platforms](https://vercel.com/docs/platforms)).
- Tres estrategias de identificación, todas en `proxy.ts`: subdominio (`tenant1.yourapp.com`), dominio custom (lookup en DB por hostname) y path (`/tenant1/...`) ([concepts](https://vercel.com/docs/platforms/multi-tenant-platforms/concepts)).
- El proxy debe **borrar** cualquier `x-tenant-id` entrante y reinjectarlo, y el valor debe viajar en `NextResponse.next({ request: { headers } })`. La doc es explícita: *setear `response.headers` manda el header al navegador, donde los Server Components no pueden leerlo* ([concepts](https://vercel.com/docs/platforms/multi-tenant-platforms/concepts)).
- Recomiendan cachear el lookup de tenant (KV/Redis) con clave derivada del host para no pegarle a la DB en cada request ([concepts](https://vercel.com/docs/platforms/multi-tenant-platforms/concepts)).

### 2.2 Aislamiento de datos
- **No hay aislamiento provisto por la plataforma.** La guía es: `tenantId` en cada query + proxy que restringe el acceso + configuración de tenant en un store global ([concepts](https://vercel.com/docs/platforms/multi-tenant-platforms/concepts)). Es decir: el mismo modelo "por convención" que Spree, sin capa de enforcement en la base.
- La diferencia real la hace **multi-project**: builds, ejecución de funciones, env vars y datos separados por proyecto, con "complete isolation" ([multi-project concepts](https://vercel.com/docs/platforms/multi-project-platforms/concepts)).

### 2.3 Dominios y TLS
- Subdominios: se agrega `*.acme.com` al proyecto; **un certificado wildcard por nivel** (no cubre `docs.tenant1.acme.com`), validado por DNS challenge, lo que exige nameservers de Vercel o delegación de validación ([configuring domains](https://domains.vercel.com/docs/platforms/multi-tenant-platforms/configuring-domains), [limits](https://vercel.com/docs/platforms/multi-tenant-platforms/limits)).
- Dominios custom: flujo programático `addProjectDomain` → `verified:false` → challenge TXT → `verifyProjectDomain` → `getProjectDomain`; SSL automático por dominio ([reference](https://vercel.com/docs/platforms/multi-tenant-platforms/reference)).
- **Public Suffix List:** si los tenants pueden publicar contenido, hay que registrar el dominio raíz en la PSL; si no, `tenant1.acme.com` puede setear una cookie `Domain=acme.com` que el navegador enviará a `tenant2.acme.com` ([configuring domains](https://domains.vercel.com/docs/platforms/multi-tenant-platforms/configuring-domains)).

### 2.4 Secretos y configuración por tenant
- Las env vars son **por proyecto y por environment** (Production/Preview/Development), no por dominio ni por tenant; se declaran a nivel team y se enlazan a proyectos ([environment variables](https://vercel.com/docs/environment-variables)).
- Límite: 64 KB por deployment en total y 5 KB por variable en runtime `edge` ([environment variables](https://vercel.com/docs/environment-variables)).
- Cambiar una env var **no aplica retroactivamente**: afecta solo a deployments nuevos, hay que redeployar ([environment variables](https://vercel.com/docs/environment-variables)).
- Consecuencia dura: en multi-tenant **no existe** "secreto por tenant" en Vercel; los secretos por tenant (p. ej. certificados SII) deben vivir en DB/KV cifrados. Solo multi-project da env vars aisladas por tenant ([multi-project concepts](https://vercel.com/docs/platforms/multi-project-platforms/concepts)).

### 2.5 Límites del modelo
- Dominios por proyecto: Hobby 50; Pro "ilimitado" con soft limit 100.000; Enterprise soft limit 1.000.000 ([limits](https://vercel.com/docs/platforms/multi-tenant-platforms/limits)).
- Rate limits de la API de dominios: 100 altas/hora, 50 verificaciones/hora, 100 bajas/hora por team ([limits](https://vercel.com/docs/platforms/multi-tenant-platforms/limits)) → el onboarding masivo de dominios es un proceso por lotes, no instantáneo.
- Certificados SSL propios y multi-tenant preview URLs: **solo Enterprise** ([limits](https://vercel.com/docs/platforms/multi-tenant-platforms/limits)).
- Precio: por plan + uso (bandwidth, invocaciones, build minutes); los dominios no se cobran aparte dentro del plan ([reference](https://vercel.com/docs/platforms/multi-tenant-platforms/reference)).

---

## 3. Spree (e-commerce Rails)

### 3.1 Modelo de stores
- En Spree 5.x, `Store` es *el* límite de tenant: productos, órdenes, canales, mercados, categorías y métodos de pago/envío pertenecen a exactamente un store ([Stores](https://spreecommerce.org/docs/developer/core-concepts/stores)).
- La doc distingue dos problemas que suelen confundirse: **varias marcas/dominios** → usar *channels* dentro de un store (patrón recomendado y soportado en core); **SaaS con tenants aislados** → `spree_multi_tenant`, un gem aparte ([Stores](https://spreecommerce.org/docs/developer/core-concepts/stores)).
- El gem de multi-tenant **requiere licencia Spree Enterprise** (credenciales Keygen) y Spree ≥ 5.1 ([quickstart](https://spreecommerce.org/docs/developer/multi-tenant/quickstart)). Es decir: el multi-tenancy real de Spree es producto pago, no core.

### 3.2 Cómo aísla datos
- **Row-level multi-tenancy**: `tenant_id` en cada modelo; `Spree.base_class` se reemplaza por `SpreeMultiTenant::Base`; toda query agrega `tenant_id = current_tenant.id` y toda escritura lo setea solo ([core concepts](https://spreecommerce.org/docs/developer/multi-tenant/core-concepts)).
- El aislamiento es **de aplicación (ActiveRecord `default_scope`), no de base**: la propia doc advierte que `insert_all`/`upsert_all` **no** aplican el scope y exigen `tenant_id` manual ([core concepts](https://spreecommerce.org/docs/developer/multi-tenant/core-concepts)).
- Selección de tenant: por subdominio o por `Spree::CustomDomain`; un tenant puede tener varios stores; `Spree::Store.default` devuelve el default del *primer* tenant ([core concepts](https://spreecommerce.org/docs/developer/multi-tenant/core-concepts)).
- Admin y API quedan aislados; los **staff users sí son compartidos** entre tenants (pueden administrar varios), y se ajusta Devise para que el email sea único *por tenant* y no global ([quickstart](https://spreecommerce.org/docs/developer/multi-tenant/quickstart)).

### 3.3 Qué resuelve por convención y qué por base de datos
| Necesidad | Spree core | Spree + multi-tenant |
|---|---|---|
| Catálogo compartido entre marcas | channels + publications ([Stores](https://spreecommerce.org/docs/developer/core-concepts/stores)) | — |
| Aislamiento de catálogo/órdenes por tenant | no | `tenant_id` + scope de app ([core concepts](https://spreecommerce.org/docs/developer/multi-tenant/core-concepts)) |
| Enforcement en la base (RLS) | no | **no**; sigue siendo app-level |
| Backups/restore por tenant | no | no documentado; requiere tooling propio |
| Subdominios y dominios custom | `Store#url` + `CustomDomain` | igual + routing por tenant ([core concepts](https://spreecommerce.org/docs/developer/multi-tenant/core-concepts)) |

Lectura: Spree resuelve el **modelo de datos y el scoping por convención** (muy valioso), pero delega el aislamiento real a la disciplina del ORM. Es el mismo riesgo que YAHPOS ya mitigó al poner RLS en la base.

---

## 4. Patrón de aislamiento: row-level vs. schema-per-tenant vs. db-per-tenant

### 4.1 Vocabulario con fuente primaria
- AWS: **silo** (recurso dedicado por tenant), **pool** (recurso compartido) y **bridge** (mezcla: cómputo compartido + storage dedicado, o al revés); el bridge es lo que aparece cuando se descompone el sistema ([bridge model](https://docs.aws.amazon.com/whitepapers/latest/saas-tenant-isolation-strategies/the-bridge-model.md)). El costo por tenant es más fácil de atribuir en silo ([pool isolation](https://docs.aws.amazon.com/whitepapers/latest/saas-tenant-isolation-strategies/pool-isolation.md)).
- Azure: base compartida = máxima densidad y **menor costo**, pero arrastra límites de escala, *noisy neighbor* y requisitos heterogéneos de los tenants; base por tenant cuando se necesita aislamiento de performance, backup/restore independiente o residencia regional ([storage & data](https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/approaches/storage-data)).
- Azure (SaaS patterns): una base multitenant **sacrifica aislamiento**; el `tenant_id` debe existir en cada tabla y las queries deben garantizar que nunca se expongan dos tenants ([SaaS tenancy patterns](https://learn.microsoft.com/en-us/azure/azure-sql/database/saas-tenancy-app-design-patterns)).
- Azure (tenancy models): con deployment compartido "típicamente dependes del código de la aplicación y de un identificador en la base" para separar datos; el nivel de aislamiento afecta seguridad, costo y performance ([tenancy models](https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/considerations/tenancy-models)).

### 4.2 RLS en Postgres/Supabase (lo que aplica a YAHPOS)
- Con RLS habilitado y **sin policies, el default es deny**; el *table owner* normalmente **no** está sujeto a RLS salvo `FORCE ROW LEVEL SECURITY`; superusers y roles `BYPASSRLS` siempre escapan ([PostgreSQL 5.10](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)). → Nuestro helper `get_store_id()` declarado con `BYPASSRLS` (documentado en `supabase/migrations/038_multi_tenant_hardening.sql:2-4`) es correcto para leer `profiles`, pero **cualquier policy que dependa de un rol con BYPASSRLS no filtra nada**.
- Supabase: hacen falta **grants + policies**; agregar policies no revoca grants previos; `service_role` bypasea RLS; **las vistas creadas por `postgres` escapan a RLS**; la verificación recomendada es un test pgTAP de allow/deny por operación y por rol ([Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)).
- Backups en Supabase son **por proyecto** (diarios; PITR opcional) y no incluyen objetos de Storage ([backups](https://supabase.com/docs/guides/platform/backups)) → en base compartida **no hay restore por tenant** sin export selectivo.

### 4.3 Trade-offs (síntesis, con la fuente que respalda cada fila)

| Dimensión | Row-level (`tenant_id` + RLS) | Schema-per-tenant | DB-per-tenant |
|---|---|---|---|
| Aislamiento | Policy en la base; default-deny; el bug típico es una policy ausente o un rol que la bypasea ([PG](https://www.postgresql.org/docs/current/ddl-rowsecurity.html), [Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security)) | Namespace separado; el riesgo es `search_path` mal seteado ([Azure bridge/storage](https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/approaches/storage-data)) | Físico; el riesgo pasa a ser el código cross-tenant ([AWS silo](https://docs.aws.amazon.com/whitepapers/latest/saas-tenant-isolation-strategies/silo-isolation.md)) |
| Migraciones | **Una** ejecución para todos | N ejecuciones / N schemas; drift entre tenants | N ejecuciones / N servidores |
| Backup/restore por tenant | Difícil (export selectivo) ([Supabase backups](https://supabase.com/docs/guides/platform/backups)) | `pg_dump -n` posible | Nativo |
| Costo/operación | Mínimo; densidad máxima ([Azure](https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/approaches/storage-data)) | Medio; catálogo y pools crecen con N | Alto; N bases y N backups |
| Noisy neighbor | Débil (cómputo compartido) ([Azure SaaS patterns](https://learn.microsoft.com/en-us/azure/azure-sql/database/saas-tenancy-app-design-patterns)) | Medio | Fuerte |
| Techo práctico | Miles–cientos de miles de tenants | Decenas–cientos | Decenas |

> Las cifras de "techo" son rangos de industria, no límites de producto documentados; úsense solo como orden de magnitud y **címense a la capacidad real del plan de Supabase contratado** (A VERIFICAR).

---

## 5. Lo que YAHPOS hace hoy (evidencia en repo)

| Pieza | Implementación actual | Evidencia |
|---|---|---|
| Resolución de tenant | host → RPC `get_store_by_domain(host)` → headers `x-store-id/tier/slug/name/colors`; sin tienda ⇒ redirect al root | `src/proxy.ts:161-187` |
| Propiedad del header | Headers seteados sobre **`response`**, no sobre el request | `src/proxy.ts:174-181` |
| Consumo server-side | Server layouts/components leen `headers().get('x-store-id')` | `src/app/layout.tsx:61-63`, `src/app/(shop)/layout.tsx:14`, `src/app/(shop)/page.tsx:745` |
| Contexto en cliente | `SaaSProvider` recibe `initialStoreId`; sin él no fetchea config | `src/providers/SaaSProvider.tsx:141-142,171-194` |
| Aislamiento de datos | `store_id` + RLS; `auth.get_store_id()` desde claims; hardening progresivo | `supabase/migrations/001_fix_multitenancy_rls.sql:6-10`, `025`, `026`, `034`, `038`, `039`, `040` |
| Superficie RLS | ~97 sentencias `CREATE POLICY` en 41 migraciones | `grep` sobre `supabase/migrations/*.sql` (cifra **A VERIFICAR** contra la BD viva) |
| Dominios | `stores.subdomain` (UNIQUE), `stores.custom_domain` (UNIQUE), `domain_verified` | `supabase/migrations/017_domain_management.sql:5-7`, `042_stores_domain_verified.sql` |
| Verificación de dominio | Solo `dns.resolveCname(domain)` y `includes(rootDomain)`; sin challenge TXT | `src/app/api/verify-dns/route.ts:14-25` |
| Secretos por tenant | PFX/CAF cifrados en `sii_config` (AES-256) con **una** `SII_ENCRYPTION_KEY` global | `src/lib/crypto.ts:3-20`, `supabase/migrations/027`, `DEPLOY.md §4.1` |
| Deploy | **Un** proyecto Vercel + **una** base Supabase; `vercel.json` mínimo | `vercel.json`, `docs/operacion/DEPLOY.md §4.1` |
| Fallback peligroso | Migración inicial rellenó `store_id` con un UUID hardcodeado | `supabase/migrations/001_fix_multitenancy_rls.sql:52-59` |

### 5.1 Hallazgo P0 a verificar (no concluyente)
`src/proxy.ts:174-181` escribe `x-store-*` en la **respuesta**, mientras el render server-side los lee del **request** (`src/app/layout.tsx:61`). Según la documentación de Vercel/Next, los headers de tenant deben viajar en `NextResponse.next({ request: { headers } })` justamente porque `response.headers` no es visible para Server Components ([concepts](https://vercel.com/docs/platforms/multi-tenant-platforms/concepts)). **A VERIFICAR** con una request real (¿los layouts ven `x-store-id`?). Si no lo ven, el branding server-side dependería de otra ruta y existiría una ventana donde el cliente define el tenant. La tarea de inventario backend/RLS debe cerrar esto con evidencia de runtime.

---

## 6. Tabla comparativa (dimensión × Vercel × Spree × YAHPOS)

| Dimensión | Vercel Platforms (multi-tenant) | Spree (multi-store / multi-tenant) | YAHPOS actual | YAHPOS propuesto |
|---|---|---|---|---|
| **Resolución de tenant** | `proxy.ts` por subdominio, dominio custom (lookup) o path; borra el header entrante y lo reinjecta al request ([concepts](https://vercel.com/docs/platforms/multi-tenant-platforms/concepts)) | Store actual por subdominio o `Spree::CustomDomain`; luego `tenant_id` del store ([core concepts](https://spreecommerce.org/docs/developer/multi-tenant/core-concepts)) | RPC por host en `src/proxy.ts`; headers seteados en la **respuesta** (ver §5.1) | Igual lookup, pero headers inyectados en el **request** + eliminación de `x-store-*` entrantes + caché del lookup |
| **Aislamiento de datos** | Ninguno de plataforma; `tenantId` en cada query, responsabilidad de la app ([concepts](https://vercel.com/docs/platforms/multi-tenant-platforms/concepts)) | `default_scope` por `tenant_id` en el ORM; `insert_all/upsert_all` escapan ([core concepts](https://spreecommerce.org/docs/developer/multi-tenant/core-concepts)) | RLS sobre `store_id` con default-deny y helpers `SECURITY DEFINER`; ~97 policies ([PG](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)) | Mantener RLS + suite pgTAP allow/deny por tabla/rol + inventario de "escapes" (`service_role`, vistas, `SECURITY DEFINER`, raw SQL) |
| **Dominios / TLS** | `*.dominio` (1 cert wildcard por nivel, DNS challenge) + dominios custom vía API con TXT y SSL automático; PSL recomendada para cookies ([configuring domains](https://domains.vercel.com/docs/platforms/multi-tenant-platforms/configuring-domains), [reference](https://vercel.com/docs/platforms/multi-tenant-platforms/reference)) | `Store#url` + `CustomDomain`; el TLS lo resuelve el hosting (Rails), no Spree ([core concepts](https://spreecommerce.org/docs/developer/multi-tenant/core-concepts)) | `subdomain` + `custom_domain` en DB; verificación solo por CNAME; sin llamadas a la API de dominios de Vercel en `src/` (`grep api.vercel.com` solo aparece en `scripts/rollback.mjs`) | Verificación con challenge TXT + API de dominios de Vercel (alta/verify/baja) + PSL para `yahpos.cl` |
| **Secretos por tenant** | **No soportado**: env vars por proyecto/environment, no por dominio; cambios requieren redeploy; 64 KB/5 KB ([environment variables](https://vercel.com/docs/environment-variables)) | Settings por store en DB; llaves de pago por store; sin KMS por tenant documentado ([Stores](https://spreecommerce.org/docs/developer/core-concepts/stores)) | PFX/CAF cifrados por fila con **una** clave global (`SII_ENCRYPTION_KEY`) ([DEPLOY.md §4.1](docs/operacion/DEPLOY.md)) | Mantener secreto-en-DB; agregar rotación versionada por tenant y, si un tenant lo exige, clave por tenant (envelope encryption) |
| **Migraciones** | Un deployment ⇒ una migración aplica a **todos** los tenants a la vez | Una corrida de migración para todos los tenants del gem | 41 migraciones SQL versionadas; backfill inicial con UUID hardcodeado (`001:52-59`) | Migraciones con post-condición fail-closed (ya es el estilo de `038`/`042`) + test de aislamiento en CI antes de promover |
| **Esfuerzo operativo** | Bajo por tenant (sin provisioning); alto cuando se necesita backup/aislamiento por tenant (ahí se pasa a multi-project) ([Vercel for Platforms](https://vercel.com/docs/platforms)) | Medio: licencia Enterprise + gem + ajustes de Devise/admin; aislamiento depende de disciplina del ORM ([quickstart](https://spreecommerce.org/docs/developer/multi-tenant/quickstart)) | Medio-alto: cada feature nueva exige policy + prueba de aislamiento; un solo proyecto/base ⇒ blast radius total | Bajar el costo con plantillas de policy + tests automáticos; silo selectivo (proyecto/base dedicada) solo para tenants que lo paguen |
| **Backup / restore por tenant** | No por dominio; sí por proyecto (multi-project) ([multi-project reference](https://vercel.com/docs/platforms/multi-project-platforms/reference)) | No documentado por tenant | No: backups por proyecto Supabase; PITR global ([Supabase backups](https://supabase.com/docs/guides/platform/backups)) | Export selectivo por `store_id` documentado + runbook; ofrecer silo a quien exija restore independiente |
| **Costo marginal por tenant** | Casi cero (mismo deployment); dominios sin costo extra dentro del plan ([reference](https://vercel.com/docs/platforms/multi-tenant-platforms/reference)) | Costo de licencia Enterprise + infra Rails compartida | Casi cero en Vercel/Supabase; costo real = mantenimiento de RLS | Igual, con inversión única en tooling de tests y automatización de dominios |

---

## 7. Qué adoptar (accionable)

1. **Propagar el tenant en el request, no en la respuesta.** Cambiar `src/proxy.ts:170-181` para setear `x-store-*` sobre `requestHeaders` y devolver `NextResponse.next({ request: { headers: requestHeaders } })`, borrando primero cualquier `x-store-*` entrante. Fuente: [Vercel concepts](https://vercel.com/docs/platforms/multi-tenant-platforms/concepts). Cierra §5.1 y elimina la dependencia de que el cliente "colabore".
2. **Cachear la resolución host→store.** Hoy es un RPC por request (`src/proxy.ts:167`); con Redis/Upstash ya presente (`DEPLOY.md §4.1`, filas Upstash) se puede cachear con clave `store:host:<host>` y TTL corto + invalidación al cambiar dominio. Fuente: [Vercel concepts](https://vercel.com/docs/platforms/multi-tenant-platforms/concepts).
3. **Verificación de dominio con challenge, no solo CNAME.** `src/app/api/verify-dns/route.ts` acepta cualquier CNAME que "contenga" el dominio raíz: un tenant podría reclamar un host que no controla. Adoptar el patrón de Vercel: alta → `verified:false` → TXT de ownership → verify → marcar `domain_verified` ([reference](https://vercel.com/docs/platforms/multi-tenant-platforms/reference), [concepts](https://vercel.com/docs/platforms/multi-tenant-platforms/concepts)). La columna ya existe (`042_stores_domain_verified.sql`).
4. **Registrar el dominio raíz en la Public Suffix List.** Sin PSL, una cookie `Domain=.yahpos.cl` de un tenant es legible por otro. Fuente: [configuring domains](https://domains.vercel.com/docs/platforms/multi-tenant-platforms/configuring-domains). Verificar antes si Supabase Auth setea `Domain` explícito (A VERIFICAR en `@supabase/ssr`).
5. **Suite de tests de aislamiento como parte del feature, no después.** Supabase recomienda un archivo pgTAP por tabla con allow/deny para `select/insert/update/delete` por rol ([Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)); hoy existen `supabase/smoke_test_isolation.sql` y `smoke_test_038_isolation.sql` como base. Spree aporta la idea de "todo modelo nuevo nace scoped" ([core concepts](https://spreecommerce.org/docs/developer/multi-tenant/core-concepts)).
6. **Inventario explícito de escapes de RLS.** Spree documenta que `insert_all/upsert_all` requieren `tenant_id` manual; el equivalente nuestro es `service_role`, vistas y funciones `SECURITY DEFINER` ([Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [PG BYPASSRLS](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)). Debe ser una lista corta, revisada y con test.
7. **Separar "canal" de "tenant" en el modelo.** Spree recomienda channels dentro de un store para varias vitrinas/marcas, y stores aislados solo para SaaS ([Stores](https://spreecommerce.org/docs/developer/core-concepts/stores)). En YAHPOS: POS, e-commerce y mayorista son **canales del mismo store**, no tenants distintos; evita duplicar catálogo y policies.
8. **Escape hatch de silo por contrato.** Definir desde ya el procedimiento para mover un tenant a proyecto/base Supabase dedicada (bridge model) cuando exija backup/restore o aislamiento regulatorio ([AWS bridge](https://docs.aws.amazon.com/whitepapers/latest/saas-tenant-isolation-strategies/the-bridge-model.md), [Azure storage](https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/approaches/storage-data)). Sin esto, la única respuesta comercial a un cliente grande es "no".

---

## 8. Qué evitar (y por qué)

| Evitar | Por qué | Fuente |
|---|---|---|
| Aislamiento **solo** por convención de ORM (estilo `default_scope`) | Un `insert_all`, un raw SQL o un job de background se salta el scope y filtra datos entre tenants | [Spree core concepts](https://spreecommerce.org/docs/developer/multi-tenant/core-concepts), [Azure SaaS patterns](https://learn.microsoft.com/en-us/azure/azure-sql/database/saas-tenancy-app-design-patterns) |
| Confiar en `x-store-id`/`x-tenant-id` enviado por el cliente | Ya está documentado como falsificable en `src/app/api/dashboard/route.ts:48`; Vercel exige borrar el header entrante en el proxy | [Vercel concepts](https://vercel.com/docs/platforms/multi-tenant-platforms/concepts) |
| Poner secretos por tenant en env vars de Vercel | Las env vars son por proyecto+environment; un secreto por tenant obligaría a un proyecto por tenant y a redeploy para rotar | [environment variables](https://vercel.com/docs/environment-variables) |
| Depender de features Enterprise de Vercel (certificados propios, preview URLs multi-tenant) | Bloquea el roadmap por contrato, no por código | [limits](https://vercel.com/docs/platforms/multi-tenant-platforms/limits) |
| Schema-per-tenant "porque suena más aislado" | Multiplica migraciones y drift por tenant sin resolver el problema actual (ya hay RLS); solo se justifica con requisito de migración/backup por tenant | [Azure storage](https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/approaches/storage-data), [PG RLS](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) |
| DB-per-tenant como default | Costo y operación lineal con N; se pierde analítica cross-tenant | [AWS pool isolation](https://docs.aws.amazon.com/whitepapers/latest/saas-tenant-isolation-strategies/pool-isolation.md) |
| Fallbacks silenciosos a "la primera tienda" / store por defecto | Spree advierte que `Store.default` devuelve el default del primer tenant; YAHPOS ya sufrió el equivalente (UUID hardcodeado en `001:52-59`) | [Spree core concepts](https://spreecommerce.org/docs/developer/multi-tenant/core-concepts) |
| Asumir que RLS cubre `service_role`, vistas o el owner de la tabla | `service_role` y roles `BYPASSRLS` escapan; las vistas creadas por `postgres` también | [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [PG 5.10](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) |

---

## 9. Decisión recomendada (para `DECISIONES.md`)

**Mantener un solo deployment y una sola base con RLS por `store_id`** (pool), endureciendo el borde y agregando un **escape hatch de silo** documentado. Justificación: es el patrón de menor costo y mayor densidad ([Azure](https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/approaches/storage-data)), ya está implementado y probado parcialmente en el repo, y las alternativas (schema/DB por tenant) no resuelven ningún requisito verificable hoy. El riesgo residual (bug de policy, escape por `service_role`, header falsificable) se mitiga con tests y con el cambio de propagación de contexto (§7.1), no cambiando de patrón.

**Nota de estado:** este documento **no fue commiteado**. Vive en el worktree compartido en `docs/propuestas/multitenancy-comparativa-vercel-spree.md` porque el repo estaba en una rama de otro rol con cambios sin commitear; la versión entregada al tablero va adjunta a la tarea `t_59572621`. El rol que consolide `docs/operacion/multitenancy-analysis.md` debe decidir rama y commit (`docs(arq): ...`).

---

## 10. Fuentes consultadas (2026-11-23)

**Vercel**
- https://vercel.com/docs/platforms — multi-tenant vs multi-project.
- https://vercel.com/docs/platforms/multi-tenant-platforms/concepts — identificación de tenant, aislamiento, headers, wildcard, TLS, PSL.
- https://vercel.com/docs/platforms/multi-tenant-platforms/reference — ciclo de vida de dominios, error codes, FAQ de límites y pricing.
- https://vercel.com/docs/platforms/multi-tenant-platforms/limits — límites por plan y rate limits de dominios.
- https://domains.vercel.com/docs/platforms/multi-tenant-platforms/configuring-domains — wildcard, PSL, cookies cross-tenant.
- https://vercel.com/docs/platforms/multi-project-platforms/concepts — aislamiento real (builds, env, datos).
- https://vercel.com/docs/platforms/multi-project-platforms/reference — backup/borrado por proyecto, migración.
- https://vercel.com/docs/environment-variables — alcance por proyecto/environment, límites, redeploy.
- https://vercel.com/templates/next.js/platforms-starter-kit y https://github.com/vercel/platforms — starter kit (Redis + Domains API).

**Spree**
- https://spreecommerce.org/docs/developer/core-concepts/stores — Store como límite de tenant, channels vs stores aislados.
- https://spreecommerce.org/docs/developer/multi-tenant/core-concepts — `tenant_id`, `SpreeMultiTenant::Base`, scoping, `insert_all`, tenant selector.
- https://spreecommerce.org/docs/developer/multi-tenant/quickstart — licencia Enterprise, gem, Devise, aislamiento de admin/API.
- https://spreecommerce.org/docs/developer/core-concepts/architecture — stores/channels/markets.

**Patrones y base de datos**
- https://docs.aws.amazon.com/whitepapers/latest/saas-tenant-isolation-strategies/the-bridge-model.md y `/pool-isolation.md` — silo/pool/bridge.
- https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/approaches/storage-data — costo, densidad, RLS, noisy neighbor.
- https://learn.microsoft.com/en-us/azure/azure-sql/database/saas-tenancy-app-design-patterns — base multitenant sacrifica aislamiento.
- https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/considerations/tenancy-models — niveles de aislamiento.
- https://www.postgresql.org/docs/current/ddl-rowsecurity.html — default-deny, owner/BYPASSRLS, combinación de policies.
- https://supabase.com/docs/guides/database/postgres/row-level-security — grants+policies, vistas, `service_role`, tests pgTAP.
- https://supabase.com/docs/guides/platform/backups — backups por proyecto, PITR, Storage fuera del backup.
