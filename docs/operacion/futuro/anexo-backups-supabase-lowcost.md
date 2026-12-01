# Backups y recuperación de bajo costo — Supabase + Storage (YAHPOS)

**Autor:** infra · **Fecha:** 2026-12-01 · **Estado:** propuesta (nada implementado)
**Alcance:** PostgreSQL, Auth y Storage del proyecto Supabase de YAHPOS; no cubre Edge Functions ni configuración del dashboard.

---

## 1. Recomendación en una línea

Quedarse en **Supabase Pro** (backups diarios nativos de 7 días) y sumar **un dump lógico diario cifrado a Cloudflare R2** más un **espejo semanal de los buckets de Storage** (con historial por `--backup-dir`), todo orquestado con **GitHub Actions**: cubre la base y los objetos, es exportable fuera de Supabase, y en el escenario actual cuesta **US$0/mes adicionales** (dentro del free tier de R2 y de la cuota incluida de Actions).[3][12] **PITR (US$100/mes) se posterga** a fase 2 con un disparador explícito.[6]

## 2. Hallazgos que condicionan la decisión

1. **El repo no tiene ningún backup automatizado.** `scripts/db-migrate.mjs` y `scripts/deploy.mjs` sólo *exigen declarar* `--i-have-a-backup` para producción; ningún script lo crea (`scripts/db-migrate.mjs:16`, `scripts/deploy.mjs:14`). No hay workflow con `schedule` en `.github/workflows/`.
2. **Los backups de Supabase no incluyen Storage**: la base sólo guarda metadatos de los objetos; restaurar un backup viejo no devuelve archivos borrados después.[1]
3. **Borrar el proyecto borra también sus backups** en S3, de forma irreversible.[1]
4. **Con el pipeline físico actual** (Postgres ≥ 15.8.1.079) ya no se genera el archivo lógico descargable `backup.gz`; para tener una copia *exportable* hay que hacer `db dump`/`pg_dump` propio.[1][22]
5. **Storage no tiene versionado por S3**: el endpoint S3 de Supabase rechaza `x-amz-object-lock-*`, y el versionado S3 no está soportado; los objetos borrados se pierden.[9] Existe *object versioning* nativo, pero está en **alpha pública** y sólo se maneja por SDK/API, no por S3.[10]
6. **El archivo legal (`legal-archive`) exige ≥6 años** (`supabase/migrations/051_legal_archive.sql`), así que su copia externa necesita inmutabilidad real (S3 Object Lock COMPLIANCE), un plan distinto al de este documento y ya decidido en la tarjeta `t_f3c79142`.

## 3. Supuestos (verificar antes de implementar)

| Supuesto | Valor usado | Cómo verificarlo |
|---|---|---|
| Plan actual | **Pro (US$25/mes)** | Dashboard → Organization → Billing. Si fuera Free: no hay backups automáticos y el proyecto se pausa tras 1 semana sin actividad.[5] |
| Tamaño de base | ≤ 200 MB (dump comprimido ~30 MB) | `select pg_database_size(current_database())/1024/1024` en SQL Editor |
| Volumen de Storage | ≤ 2 GB en 6 buckets (`store-logos`, `site-assets`, `sii-xml-archive`, `invoice-files`, `sii_files`, `legal-archive`) | Dashboard → Storage |
| Volumen de pedidos | bajo (< 50/mes) | tabla `orders` |
| Región del proyecto | no relevante para el destino (R2 es global) | — |

> Si el proyecto está en **Free**, el primer paso —antes de cualquier workflow— es pasar a Pro: sin Pro no hay backups nativos y el proyecto se pausa por inactividad.[5]

**Objetivos para etapa temprana:** RPO ≤ 24 h y RTO ≤ 4 h para datos operativos (catálogo, pedidos, usuarios); para `legal-archive`, RPO ≤ 24 h y RTO ≤ 8 h, con la copia inmutable como fuente de verdad. No se persigue un RPO de minutos: eso es exactamente lo que compra PITR y se decide en fase 2 (§11).

## 4. Qué cubre (y qué no) cada capa de Supabase

| Capa | Base de datos | Auth (usuarios) | Storage (objetos) | Exportable | Retención |
|---|---|---|---|---|---|
| Daily backups Pro | Sí | Sí (hash de passwords) | **No** | **No** (pipeline físico)[22] | 7 días[1] |
| PITR 7 días | Sí (RPO ~2 min)[1] | Sí | **No** | No | 7 días[1] |
| Dump lógico propio | Sí | Parcial (según schemas incluidos)[2] | **No** | **Sí** | la que definas |
| Copia externa de Storage | metadatos sí | — | **Sí** | Sí | la que definas |

Dos avisos operativos de Supabase: los backups diarios **no guardan las contraseñas de roles custom** (hay que resetearlas tras restaurar)[1], y restaurar un backup o un PITR **reemplaza el estado actual** del proyecto, que queda inaccesible durante el proceso.[1]

## 5. Matriz comparativa

Costos incrementales sobre el plan Pro (US$25/mes), escenario *piloto* (~5 GB de copias; ver §6). RPO/RTO son objetivos de diseño, no SLA.

| # | Opción | Costo/mes | Cobertura | RPO | RTO | Esfuerzo | Riesgo principal |
|---|---|---|---|---|---|---|---|
| A | **Sólo daily backups Pro** | $0 (incluido) | DB + Auth | 24 h | 1–3 h (restore in-place con downtime) | nulo | Sin Storage, sin copia exportable, se pierde con el proyecto[1] |
| B | **PITR 7 días** | **$100** (+$100 por cada 7 días extra)[6] | DB + Auth | ~2 min[1] | 1–3 h | bajo (add-on) | No cubre Storage; no entra en el spend cap[6]; reemplaza el estado actual[1] |
| C | **Dump diario → R2** | **$0** (free tier 10 GB)[3] | DB (schema+datos) | 24 h | 1–2 h en proyecto nuevo | medio (workflow CI) | Sin Storage; requiere credenciales y disciplina de restore |
| D | **C + espejo de Storage → R2** (recomendada) | **$0** piloto · $0,38 a 35 GB[3] | DB + Storage | 24 h DB · 7 días objetos | 2–4 h | medio | Igual que C + validar `--backup-dir`; Storage alpha no cuenta como backup[10] |
| E | **Dump + Storage → S3 Glacier IR** | $0,02 piloto · $0,14 a 35 GB[20] | DB + Storage | 24 h | 2–6 h (+ retrieval) | alto (IAM, lifecycle, Object Lock) | Mínimo 90 días y facturación por objeto de 128 KB; egreso $0,09/GB tras 100 GB[21][23] |
| F | **Dump + Storage → Backblaze B2** | $0,03 piloto · $0,24 a 35 GB[4] | DB + Storage | 24 h | 2–4 h | medio | Egreso gratis sólo hasta 3× lo almacenado[4] |
| G | **Proyecto clon/branch como destino de restore** | $10/mes (compute Micro) o $0,01344/hora de branch[5] | DB + Auth (clone)[11] | — | 30–60 min | bajo | Es destino de prueba, no un backup |

**Por qué D y no E/F:** a este volumen la diferencia de almacenamiento es de centavos; lo que decide es el **egreso y la fricción de restore**. R2 no cobra egreso y expone API S3, y su free tier de 10 GB cubre el piloto completo.[3] S3 sólo se justifica para el archivo legal, donde hace falta Object Lock COMPLIANCE (opción aparte, ya decidida). B2 es un buen plan B si no se quiere depender de Cloudflare.[4]

## 6. Costos estimados (precios verificados, no de memoria)

Escenarios: 42 copias de la base (30 diarias + 12 mensuales) + copia de Storage con histórico.

| Escenario | GB totales | R2 Standard[3] | B2[4] | S3 Standard[20] | S3 Glacier IR[20] | PITR[6] |
|---|---|---|---|---|---|---|
| Piloto (hoy) | 5,1 | **$0,00** (free tier) | $0,03 | $0,12 | $0,02 | $100 |
| Crecimiento (12 m) | 35,5 | **$0,38** | $0,24 | $0,82 | $0,14 | $100 |
| Escala | 147,5 | **$2,06** | $1,00 | $3,39 | $0,59 | $100 |

Notas de facturación que cambian el número:

- R2: 10 GB-mes gratis, luego $0,015/GB-mes; egreso gratis; 1 M operaciones Clase A gratis.[3] El free tier hace que el piloto cueste **cero**.
- R2 no soporta versionado S3 (`GetBucketVersioning`/`PutBucketVersioning` no implementados)[19]; la retención se resuelve con prefijos fechados y reglas de ciclo de vida.[18]
- B2: $6,95/TB-mes (~$0,0068/GB), sin mínimo de tamaño ni permanencia, egreso gratis hasta 3× lo almacenado.[4]
- S3: Standard $0,023/GB-mes; Glacier IR $0,004; Glacier Flexible $0,0036; el precio de Deep Archive **no aparece** en el CSV regional (sólo staging y retrieval), así que no se usa en la tabla.[20]
- Egreso S3: 100 GB/mes gratis a nivel global y luego $0,09/GB.[21] Restaurar 150 GB desde S3 costaría ~$4,6; desde R2/B2, $0.
- GitHub Actions: 10 min/día ≈ 300 min/mes ≈ $1,80, dentro de los **US$12/mes incluidos** en el plan Free.[12] Los workflows programados sólo se desactivan por inactividad en repos **públicos**, no en privados.[13]
- Egreso de Supabase al copiar: el espejo semanal de ~2 GB consume ~8 GB/mes, dentro de los 250 GB incluidos en Pro; el dump diario agrega < 1 GB/mes.[5]
- La base Pro incluye 100 GB de Storage y 8 GB de disco; el proyecto está muy por debajo de ambos, así que no hay costo extra por tamaño.[5]

## 7. Configuración recomendada (fase 1)

```
Supabase Pro ($25/mes, ya pagado)
 ├─ daily backups nativos 7 días ............ red de seguridad "in-place"
 ├─ legal-archive (versioning alpha ON) ..... defensa contra borrado accidental[10]
 │
 └─ GitHub Actions (cron diario 03:00 UTC)
     ├─ pg_dump -Fc --schema=public --schema=supabase_migrations ──► age (clave pública) ──► r2://yahpos-backups/db/YYYY/MM/
     └─ semanal: rclone sync de los 6 buckets ──► r2://yahpos-backups/storage/current/
                                                   └─ --backup-dir versiones/YYYY-MM-DD (90 días)
```

Decisiones de diseño:

1. **Cifrado en el cliente con `age`** antes de subir: la clave privada nunca sale del gestor de contraseñas del dueño; CI sólo necesita la clave **pública** (`-r`).[16] Así un leak de las credenciales de R2 no expone datos.
2. **Credenciales mínimas**: token R2 limitado al bucket `yahpos-backups` con Object Read & Write; contraseña de Postgres en secreto de Actions; rotación cada 90 días.
3. **Conexión del dump**: `pg_dump` necesita una sesión estable, por eso Supabase recomienda la conexión **directa** para backup/restore; en redes IPv4-only (el caso habitual de un runner) la ruta documentada es el **session pooler en el puerto 5432**. El transaction pooler (6543) no preserva estado de sesión y no sirve para esto.[7]
4. **Retención**: base 30 diarios + 12 mensuales; Storage `current/` + versiones 90 días; el archivo legal **no expira** (va al plan con Object Lock).
5. **Alerta de frescura**: el mismo workflow verifica que exista un objeto con menos de 26 h; si no, falla y notifica. Un backup que dejó de correr en silencio es peor que no tenerlo.
6. **Por qué no Vercel Cron**: en Hobby los cron jobs corren como máximo **una vez al día** y con precisión de ±59 min[14]; además la función tiene un límite de 300 s y no trae binarios de Postgres.[15] Para un dump con `pg_dump` + `rclone`, GitHub Actions es más simple y no consume el runtime del sitio.

## 8. Pasos de implementación (reproducibles)

### 8.1 Preparación (una vez)

```bash
# 1) Bucket y token en Cloudflare R2: crear bucket "yahpos-backups"
#    (Settings → R2 → Manage API Tokens → Object Read & Write, sólo ese bucket)

# 2) Par de claves age: la privada va al gestor de contraseñas, la pública al CI
age-keygen -o yahpos-backup.key          # imprime "Public key: age1..."
age-keygen -y yahpos-backup.key > yahpos-backup.pub

# 3) Secretos en GitHub (Settings → Secrets → Actions):
#    SUPABASE_DB_URL   postgresql://postgres.<ref>:<password>@aws-N-<region>.pooler.supabase.com:5432/postgres
#    AGE_RECIPIENT     age1...            (clave pública)
#    R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET=yahpos-backups
#    SUPABASE_S3_ACCESS_KEY_ID / SUPABASE_S3_SECRET_ACCESS_KEY   (Storage → S3 access keys)[8]
```

### 8.2 Workflow de backup diario (`.github/workflows/backup.yml`)

```yaml
name: backup
on:
  schedule: [{ cron: "0 3 * * *" }]   # 00:00 Chile (UTC-3)
  workflow_dispatch:
permissions: { contents: read }
jobs:
  db:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - name: Cliente PostgreSQL 17 + age + rclone
        run: |
          sudo install -d /usr/share/postgresql-common/pgdg
          sudo curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc \
            https://www.postgresql.org/media/keys/ACCC4CF8.asc
          echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] \
            https://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" \
            | sudo tee /etc/apt/sources.list.d/pgdg.list
          sudo apt-get update
          sudo apt-get install -y postgresql-client-17 age rclone
      - name: Dump (public + historial de migraciones)
        env: { DB_URL: "${{ secrets.SUPABASE_DB_URL }}" }
        run: pg_dump "$DB_URL" --format=custom --no-owner --no-privileges \
               --schema=public --schema=supabase_migrations --file=dump.pgcustom
      - name: Cifrar
        env: { AGE_RECIPIENT: "${{ secrets.AGE_RECIPIENT }}" }
        run: age -r "$AGE_RECIPIENT" -o "yahpos-$(date -u +%F).pgcustom.age" dump.pgcustom
      - name: Subir a R2
        env:
          RCLONE_CONFIG_R2_TYPE: s3
          RCLONE_CONFIG_R2_PROVIDER: Cloudflare
          RCLONE_CONFIG_R2_ACCESS_KEY_ID: ${{ secrets.R2_ACCESS_KEY_ID }}
          RCLONE_CONFIG_R2_SECRET_ACCESS_KEY: ${{ secrets.R2_SECRET_ACCESS_KEY }}
          RCLONE_CONFIG_R2_ENDPOINT: https://${{ secrets.R2_ACCOUNT_ID }}.r2.cloudflarestorage.com
          RCLONE_CONFIG_R2_REGION: auto
        run: rclone copy "yahpos-*.age" "r2:${{ secrets.R2_BUCKET }}/db/$(date -u +%Y/%m)/"
      - name: Alerta de frescura (falla si no hay objeto de las últimas 26 h)
        run: |
          if [ -z "$(rclone lsf "r2:${{ secrets.R2_BUCKET }}/db/" --recursive --max-age 26h)" ]; then
            echo "::error::No hay ningún backup de menos de 26 h en R2"; exit 1
          fi
      - name: Copia mensual (sólo el día 1)
        if: ${{ github.event_name == 'schedule' }}
        run: |
          if [ "$(date -u +%d)" = "01" ]; then
            rclone copy "yahpos-*.age" "r2:${{ secrets.R2_BUCKET }}/db-mensual/$(date -u +%Y)/" --ignore-existing
          fi
```

`pg_dump` en formato custom permite restaurar selectivamente (`pg_restore -t tabla`). El dump incluye `supabase_migrations.schema_migrations` —la tabla que usa `scripts/db-migrate.mjs`— para que el entorno restaurado no intente reaplicar migraciones ya aplicadas.[2] Si se prefiere el CLI de Supabase, `supabase db dump` requiere Docker y produce roles/schema/data por separado.[2]

### 8.3 Espejo semanal de Storage (mismo workflow, otro job)

```bash
# remoto Supabase (S3 protocol; requiere habilitarlo en Storage → Settings)[8]
rclone config create supa s3 provider=Other \
  endpoint="https://<ref>.storage.supabase.co/storage/v1/s3" region="<region>" \
  access_key_id="$SUPABASE_S3_ACCESS_KEY_ID" secret_access_key="$SUPABASE_S3_SECRET_ACCESS_KEY"

# espejo con historial de cambios/borrados en versiones/<fecha>/
rclone sync supa: r2:yahpos-backups/storage/current \
  --backup-dir "r2:yahpos-backups/storage/versiones/$(date -u +%F)" \
  --checksum --fast-list
```

Las claves S3 de Supabase dan acceso total a todos los buckets y saltan RLS: son de uso exclusivo del job, nunca del navegador.[8] El versionado S3 **no** funciona contra Supabase; el historial lo aporta `--backup-dir` en el destino.[9][17]

### 8.4 Retención en R2

Reglas de ciclo de vida del bucket:[18]

| Prefijo | Regla |
|---|---|
| `db/` | expirar a los 30 días |
| `db-mensual/` | expirar a los 365 días; el job del día 1 copia ahí el dump del día (`rclone copy --ignore-existing`) |
| `storage/versiones/` | expirar a los 90 días |
| `storage/current/` | sin expiración (es el espejo vivo, incluido `legal-archive`) |
| `legal/` | **sin expiración**; copia primaria inmutable al bucket S3 con Object Lock (plan `t_f3c79142`) |

## 9. Restauración y prueba de restore

### 9.1 Base de datos (a un proyecto nuevo o Postgres local)

```bash
# 1) bajar y descifrar el último dump
rclone copy r2:yahpos-backups/db/2026/12/ ./restore/
age -d -i ~/keys/yahpos-backup.key -o dump.pgcustom ./restore/yahpos-2026-12-01.pgcustom.age

# 2) destino: proyecto Supabase nuevo (recomendado) o Docker local
docker run -d --name restore-pg -e POSTGRES_PASSWORD=tmp -p 55432:5432 postgres:17
pg_restore --no-owner --no-privileges --single-transaction \
  -d "postgresql://postgres:tmp@localhost:55432/postgres" dump.pgcustom

# 3) el historial de migraciones ya viene dentro del dump (supabase_migrations).
#    Sólo si se restauró un dump sin ese schema, reinsertarlo:
#    pg_dump ... --schema=supabase_migrations -f history.sql  &&  psql "$NEW_DB_URL" -f history.sql

# 4) cutover real: actualizar env en Vercel y redesplegar
vercel env rm NEXT_PUBLIC_SUPABASE_URL production --yes
vercel env add NEXT_PUBLIC_SUPABASE_URL production   # URL del proyecto restaurado
# ... repetir con ANON_KEY y SERVICE_ROLE_KEY, luego:
vercel --prod
curl -fsS https://<dominio>/api/health
```

Supabase también permite **restaurar a un proyecto nuevo** desde el dashboard (clona base, roles, usuarios de Auth y la clave de cifrado de Vault; **no** los objetos de Storage).[11] Es la vía de menor fricción para un cutover completo; el dump propio es la vía cuando Supabase no está disponible o se quiere un destino fuera de Supabase.

### 9.2 Storage

```bash
rclone copy r2:yahpos-backups/storage/current/legal-archive/ supa:legal-archive --checksum
# verificar integridad contra lo que la base declara
psql "$DB_URL" -c "select count(*) from public.legal_documents;"
```

### 9.3 Checklist de prueba de restore (mensual, ~45 min)

- [ ] El workflow de backup corrió las últimas 7 noches (sin huecos ni fallos).
- [ ] `pg_restore` del último dump termina con exit 0 en un proyecto/Postgres **scratch**.
- [ ] Conteos clave coinciden con producción: `orders`, `products`, `legal_documents` (±0 filas del día).
- [ ] Historial `supabase_migrations` presente y `node scripts/db-migrate.mjs --target <scratch> --plan` no propone reaplicar lo ya aplicado.
- [ ] Login con un usuario de prueba funciona (si se restauró `auth`; si no, dejar constancia de la limitación).
- [ ] 3 documentos legales al azar: `sha256` del objeto restaurado == `legal_documents.sha256`.
- [ ] Un logo y un asset del editor cargan desde el bucket restaurado.
- [ ] RTO medido y anotado (objetivo: ≤ 4 h).
- [ ] La clave privada de `age` sigue descifrando (prueba de escrow).
- [ ] Destruir el entorno scratch y confirmar que producción no se tocó.

## 10. Riesgos y mitigaciones

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Proyecto en Free (sin backups, se pausa) | Pérdida total | Verificar plan; pasar a Pro antes de cualquier otra cosa[5] |
| Backups nativos no incluyen Storage | Pérdida de logos/XML/PDF | Espejo externo semanal (§8.3)[1] |
| `age` mal usado (clave privada perdida) | Copias indescifrables | Escrow en gestor de contraseñas + prueba mensual de descifrado |
| Token R2 con permisos de más | Borrado de copias | Token limitado a `yahpos-backups` (no de cuenta), bucket privado, rotación 90 días; el `--backup-dir` necesita mover objetos dentro del bucket, así que el permiso de escritura incluye borrado: nunca compartir el bucket con otros usos |
| Secreto en logs de CI | Exposición | `::add-mask::`, nunca `echo` de variables, revisar workflows |
| Workflow desactivado o roto en silencio | Backups viejos sin saberlo | Chequeo de frescura + notificación; el job falla si no hay objeto < 26 h[13] |
| Versionado de Storage en alpha | Falsa sensación de respaldo | Tratarlo como comodidad, no como backup; la copia externa es la fuente[10] |
| Restore in-place destructivo | Perder el estado actual | Probar siempre en scratch; PITR reemplaza el estado[1] |
| Retención legal (≥6 años) | Multa/incumplimiento | `legal-archive` al bucket S3 con Object Lock COMPLIANCE (plan aparte) |
| Costos de egreso al restaurar | Sorpresa en la factura | R2/B2 elegidos justamente por egreso gratis[3][4] |
| Dumps con PII sin cifrar | Fuga de datos | `age` antes de subir + bucket privado; cifrado en reposo del proveedor |

## 11. Fase 2: cuándo pagar PITR

PITR cuesta **US$100/mes por 7 días** de retención, no entra en el spend cap y desactiva los daily backups.[1][6] Se justifica cuando ocurra **cualquiera** de estos disparadores:

1. El archivo legal (`legal-archive`) entra en operación real con documentos tributarios.
2. Volumen de pedidos o ingresos tal que perder 24 h de datos cueste más que US$100/mes.
3. Un incidente demuestre que el RPO de 24 h es insuficiente (postmortem).

Mientras tanto, el dump diario + los daily backups de Pro dan dos capas por $0 incremental. Si se activa PITR, mantener igual el dump externo: PITR vive dentro de Supabase y no protege contra el borrado del proyecto.[1]

## 12. No verificado

- **Plan real del proyecto** (Pro vs Free) y **tamaños reales** de base y Storage: no hay acceso al dashboard ni al Management API desde este entorno; los costos usan los supuestos de §3.
- **Precio de S3 Deep Archive**: no está en el CSV regional de precios; no se usó en la comparación.[20]
- **Compatibilidad exacta `pg_dump` cliente/servidor**: depende de la versión de Postgres del proyecto; usar un cliente igual o superior (el workflow instala 17).
- **Que el runner de GitHub Actions tenga IPv6**: se asume IPv4-only y por eso se indica session pooler; si el proyecto tiene add-on IPv4, la conexión directa también sirve.[7]
- **Costo real de operaciones R2** del espejo semanal: depende de la cantidad de objetos; a miles de objetos queda dentro del 1 M gratis.[3]

## Sources

[1] https://supabase.com/docs/guides/platform/backups — Supabase Docs — Database Backups
[2] https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore — Supabase Docs — Backup and Restore using the CLI
[3] https://developers.cloudflare.com/r2/pricing — Cloudflare R2 — Pricing
[4] https://www.backblaze.com/cloud-storage/pricing — Backblaze B2 — Pricing
[5] https://supabase.com/pricing — Supabase — Pricing & Fees
[6] https://supabase.com/docs/guides/platform/manage-your-usage/point-in-time-recovery — Supabase — Manage PITR usage
[7] https://supabase.com/docs/guides/database/connecting-to-postgres — Supabase — Connect to your database
[8] https://supabase.com/docs/guides/storage/s3/authentication — Supabase — S3 Authentication
[9] https://supabase.com/docs/guides/storage/s3/compatibility — Supabase — S3 Compatibility (sin versionado)
[10] https://supabase.com/docs/guides/storage/buckets/object-versioning — Supabase — Object Versioning (public alpha)
[11] https://supabase.com/docs/guides/platform/clone-project — Supabase — Restore to a new project
[12] https://docs.github.com/en/billing/concepts/product-billing/github-actions — GitHub — Actions billing
[13] https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows — GitHub — schedule (60 días, solo repos públicos)
[14] https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing — Vercel — Cron Jobs usage & pricing
[15] https://vercel.com/docs/functions/limitations — Vercel — Functions limits
[16] https://github.com/FiloSottile/age — age — file encryption
[17] https://rclone.org/s3 — rclone — S3 / Cloudflare R2
[18] https://developers.cloudflare.com/r2/buckets/object-lifecycles — Cloudflare R2 — Object lifecycles
[19] https://developers.cloudflare.com/r2/api/s3/api — Cloudflare R2 — S3 API compatibility (sin versionado)
[20] https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/us-east-1/index.csv — AWS S3 price list us-east-1 (CSV, pub. 2026-11-29)
[21] https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSDataTransfer/current/us-east-1/index.csv — AWS Data Transfer price list us-east-1 (CSV)
[22] https://supabase.com/kb/troubleshooting/download-logical-backups — Supabase KB — download logical backups
[23] https://docs.aws.amazon.com/AmazonS3/latest/userguide/storage-class-intro.html — AWS — S3 storage classes (mínimos de permanencia)
