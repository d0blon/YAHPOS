# Fixtures DTE — material SINTÉTICO

Todo lo de este directorio es **de prueba**. Ningún archivo aquí sirve para emitir un DTE
real ni para autenticarse ante el SII.

| Archivo | Qué es | Cómo se generó |
|---|---|---|
| `emisor-prueba.pfx` | PKCS#12 autofirmado, RUT `76123456-0`, CN `EMISOR DE PRUEBA`, password `prueba123` | `node-forge` con PRNG sembrado (determinista) |
| `caf39.ownfmt.xml` | CAF sintético boleta 39, folios 1–100, llave RSA-1024 en componentes (`<M><E><D>…`) | llave propia; **no** firmado por el SII |
| `caf34.ownfmt.xml` | CAF sintético factura exenta 34, folios 1–100 | ídem |
| `caf33.ownfmt.xml` | CAF sintético factura 33, folios 1–100 | ídem |
| `caf39.xml` / `caf33.xml` | Los mismos CAF en el formato real del SII (`<RSASK>` como PEM) | ídem |
| `dte-34-firmado.xml` | DTE 34 firmado (XMLDSig + TED), emitido con las fixtures de arriba | motor real, reloj congelado |
| `envio-39-firmado.xml` | `EnvioBOLETA` con `Documento` + `SetDTE` firmados | motor real, reloj congelado |
| `schemas/*.xsd` | Esquemas oficiales del SII (`DTE_v10`, `SiiTypes_v10`, `xmldsignature_v10`, `EnvioDTE_v10`, `EnvioBOLETA_v11`) | descargados del SII; sin modificar |
| `tools/ValidateXsd.java` | Validador XSD mínimo, sin dependencias | usa el parser del JDK |

## Por qué son seguros

- El certificado es **autofirmado**: emisor = sujeto, sin cadena a una CA. El SII no lo acepta.
- Los CAF tienen `<FRMA>` firmada con la **propia llave del CAF**, no por el SII. El SII
  responde `CAF-3-517` / rechazo de folio.
- Los folios 1–100 no existen en ningún contribuyente real.
- No hay credenciales, tokens ni certificados productivos. `*.pem` y `.env*` están en
  `.gitignore`; `certs/sii/` no tiene archivos versionados (hay un test que lo verifica).

## Regenerar

Las fixtures se producen desde el harness de paridad (`../dte-parity`, fuera del repo porque
el `tsconfig` de la app incluye `**/*.ts`):

```bash
cd "../E-commerce Project/dte-parity"
TZ=America/Santiago npx tsx fixtures/make-fixtures.ts   # CAF + certificado (determinista)
TZ=America/Santiago npx tsx scripts/make-fixtures-repo.ts  # escribe este directorio
```

## Validar a mano

```bash
cd "E-commerce Project/austral-market-next"
java fixtures/dte/tools/ValidateXsd.java \
     fixtures/dte/dte-34-firmado.xml \
     fixtures/dte/schemas/DTE_v10.xsd
# → PASS
```

Requiere Java 11+ (probado con OpenJDK 21). La suite `src/__tests__/unit/dte_motor.test.ts`
hace esta validación automáticamente y la omite con aviso si no hay `java` en el PATH.
