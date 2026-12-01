# Entorno de certificación SII

Guía operativa para dejar reproducible el ambiente técnico de certificación ante
el SII (certificado digital, CAF de folios y apuntamiento a maullín/palena).
Complementa `docs/guias/ONBOARDING_DTE.md` (flujo funcional del wizard).

## 1. Contrato de variables

Todas las variables viven en `.env.example` con placeholders. Ningún valor real
se commitea: `.env*` (salvo `.env.example`), `certs/`, `*.pfx`, `*.p12`, `*.key`
y los CAF están en `.gitignore`.

| Variable | Obligatoria | Ejemplo / placeholder | Uso |
|---|---|---|---|
| `SII_ENV` | No (default `certification`) | `certification` | `certification` → maullín; `production` → palena. Acepta alias `maullin`, `prod`. |
| `SII_BASE_URL` | No | `https://maullin.sii.cl` | Override del host (proxy/mock). Vacío = host canónico de `SII_ENV`. Sin path. |
| `SII_CERT_PATH` | Sí, salvo PFX base64 | `certs/sii/emisor.pfx` | Ruta al PKCS#12. Debe quedar fuera de git. |
| `SII_CERT_PASSWORD` | Sí | `********` | Contraseña del PFX. Secret manager o `.env.local`. |
| `SII_CERT_PFX_BASE64` | Alternativa a `SII_CERT_PATH` | `MIIJ...` | PFX en base64 para CI. Si ambos existen, gana base64. |
| `SII_CAF_DIR` | No (default `certs/sii/caf`) | `certs/sii/caf` | Directorio con los CAF de certificación en disco. |
| `SII_RUT_EMISOR` | Recomendada | `76123456-0` | Cruza certificado ↔ CAF ↔ `sii_config.rut_emisor`. |
| `SII_TIMEOUT_MS` | No (default `30000`) | `30000` | Timeout de red contra el SII. |
| `SII_ENCRYPTION_KEY` | Sí en producción | 32 caracteres | AES-256-GCM que cifra PFX y CAF en la base de datos. |

`SII_API_URL` y `SII_ENVIRONMENT` ya no se leen: fueron reemplazadas por
`SII_ENV` / `SII_BASE_URL`.

### Precedencia del ambiente

1. `sii_config.environment` de la tienda en la base de datos (autoritativo por tenant).
2. `SII_ENV` del despliegue (default del motor y de las herramientas).
3. `certification` como fallback seguro: nunca se apunta a producción por omisión.

El host efectivo se resuelve en `src/lib/sii/soap.ts` (`hostSii`) y el contrato en
`src/lib/sii/env-config.ts` (`loadSiiEnvConfig`).

## 2. Certificado digital

1. Obtenga el certificado de firma electrónica del emisor (formato PKCS#12
   `.pfx`/`.p12`) en la CA autorizada. Para certificación sirve el certificado de
   pruebas acordado con el SII; **no use el de producción para certificar**.
2. Guárdelo fuera del repositorio, por ejemplo `certs/sii/emisor.pfx`
   (`certs/` está ignorado por git) y con permisos restrictivos.
3. Registre la contraseña sólo en el secret manager (Vercel/Doppler/AWS Secrets
   Manager) o en `.env.local` para desarrollo. Nunca en `.env.example`, README,
   commits ni logs.
4. En CI use `SII_CERT_PFX_BASE64` desde un secreto y escriba el archivo en
   `$RUNNER_TEMP`, como hace `.github/workflows/sii-env-check.yml`.

Rotación: renueve antes del vencimiento (la verificación avisa con 30 días de
anticipación), actualice el secreto y vuelva a ejecutar `npm run sii:env:check`.
El certificado cifrado en `sii_config` se reemplaza desde el wizard
(`POST /api/wizard/certificado`).

## 3. CAF de certificación

1. Solicite los CAF de certificación en el portal del SII para cada tipo de
   documento a certificar (33, 34, 39, 41, 52, 56, 61 según el set).
2. Guarde los XML en `SII_CAF_DIR` (default `certs/sii/caf`). El motor los
   consume desde `sii_folios`, donde se guardan cifrados con `SII_ENCRYPTION_KEY`
   mediante `ingestarCaf()` (`src/lib/sii/caf-ingest.ts`); el directorio es la
   fuente para verificar y para volver a cargarlos si se recrea el ambiente.
3. Cada CAF autoriza por 6 meses desde su `FA`; un DTE firmado después del
   límite se rechaza con `CAF-3-517`. La verificación calcula ese límite por
   archivo y advierte 30 días antes.
4. Rotación: cuando el rango se agota o el CAF vence, solicite uno nuevo,
   cárguelo por el wizard y archive el anterior. El motor no reutiliza folios ya
   consumidos (`folio_actual` en `sii_folios`).

Los CAF contienen la llave privada del timbre: se tratan como secreto. El script
de verificación nunca imprime el XML ni la llave.

## 4. Verificación

```bash
# 1. Material sintético (sólo desarrollo/CI, autofirmado, no válido ante el SII)
npm run sii:dev:fixtures

# 2. Verificación completa contra ese material
SII_ENV=certification \
SII_CERT_PATH=certs/sii/dev/emisor.pfx \
SII_CERT_PASSWORD=dev-only \
SII_CAF_DIR=certs/sii/dev/caf \
SII_RUT_EMISOR=76123456-0 \
SII_ENCRYPTION_KEY=0123456789abcdef0123456789abcdef \
npm run sii:env:check
```

Con el material real basta exportar las variables (o tenerlas en `.env.local`)
y ejecutar:

```bash
npm run sii:env:check          # certificado + CAF, sin red
npm run sii:env:check:net      # además valida semilla SOAP contra el SII
```

Qué comprueba:

- `SII_ENV` válido y host coherente con el ambiente; override de `SII_BASE_URL`.
- PFX abre con la contraseña, está vigente, expone CN/O/RUT y el par
  certificado/llave firma y verifica con **RSA-SHA1** (exigido por el SII) y
  SHA-256. Avisa si la llave es menor a 2048 bits.
- El RUT del certificado coincide con `SII_RUT_EMISOR` (y su DV es correcto).
- Cada CAF: RE, TD, rango `RNG.D`-`RNG.H`, `FA` no futura, vigencia de 6 meses y
  llave `RSASK` que firma contra el `RSAPK` del propio CAF.
- Con `--network`: `GET` al host y `POST DTEWS/CrSeed.jws` (semilla). Éxito =
  `ESTADO 00`; la semilla no se imprime.

Códigos de salida: `0` sin fallos, `1` con fallos. `--json` entrega el reporte
para máquinas y `--allow-empty-caf` permite CI sin folios en disco.

## 5. CI

`.github/workflows/sii-env-check.yml` es **manual** (`workflow_dispatch`) para no
exigir secretos en cada PR. Usa `SII_CERT_PFX_BASE64`, `SII_CERT_PASSWORD`,
`SII_RUT_EMISOR` y `SII_ENCRYPTION_KEY` desde *repository secrets*, escribe el
PFX en `$RUNNER_TEMP` y nunca imprime valores. Los CAF no se versionan: en CI se
ejecuta con `--allow-empty-caf`; la validación de folios se hace en el ambiente
que tiene acceso al directorio real.

Checklist antes de certificar:

- [ ] `SII_ENV=certification` (maullín) y certificado de certificación cargado.
- [ ] `npm run sii:env:check:net` termina con `FALLOS: 0` y semilla `ESTADO 00`.
- [ ] Hay CAF vigente para cada tipo del set y el RE coincide con el emisor.
- [ ] `SII_ENCRYPTION_KEY` de 32 caracteres en el ambiente.
- [ ] `git status` no muestra certificados, `.env.local` ni CAF.
- [ ] Los secretos de producción (palena) no se usaron en la certificación.

## 6. Problemas frecuentes

| Síntoma | Causa probable | Acción |
|---|---|---|
| `PKCS#12 MAC could not be verified` | Contraseña incorrecta o archivo corrupto | Verifique `SII_CERT_PASSWORD`; reexporte el PFX. |
| `El RUT del certificado no coincide` | Certificado de otra empresa/persona | Use el certificado del RUT emisor. |
| `CAF vencido` (`CAF-3-517`) | `FA` + 6 meses ya pasó | Solicite un CAF nuevo al SII. |
| `RE del CAF no coincide` | CAF de otro contribuyente | Cargue el CAF del emisor correcto. |
| `CrSeed.jws respondió 404` | `SII_BASE_URL` apunta al host equivocado | Use `maullin` para certificación. |
| Semilla responde `ESTADO 99` | Mantención/bloqueo del SII | Reintente; revise el portal del SII. |
