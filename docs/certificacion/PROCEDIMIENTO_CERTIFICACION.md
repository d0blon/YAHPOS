# Procedimiento: correr la certificación DTE cuando el RUT ya está habilitado

Este documento es el “qué hacer el día que el SII habilite el envío”. Asume que el motor ya está en el repo y que los defectos de la corrida del 2026-11-23 están corregidos (ver [`INFORME_CERTIFICACION_2026-11-23.md`](INFORME_CERTIFICACION_2026-11-23.md)).

**Precondición dura:** sin `QueryEstUp` respondiendo `EPR`/`RPR` para un envío de prueba, no hay certificación posible. Si responde `106 “Usuario sin permiso de envío”`, el problema está en el portal del SII, no en el código.

---

## 1. Cargar el material (pantallas reales)

| Qué | Dónde | Cómo se valida |
|---|---|---|
| Certificado `.pfx` + clave | `/admin/configuracion` → SII → Certificado digital. Elegir archivo, escribir clave y pulsar **“Validar y guardar certificado”** (no se sube al elegir el archivo) | El toast debe decir guardado OK. Si responde `400 Error validando certificado`, la clave es incorrecta: el PFX nunca se guarda a medias |
| RUT / razón social / giro / dirección / comuna | misma pantalla → Datos del emisor | El RUT debe coincidir con el del certificado; el motor rechaza `RUT_CERT_MISMATCH` |
| Resolución (`fch_resol`, `nro_resol`) | misma pantalla | **Certificación:** `nro_resol = 0` y `fch_resol` = la fecha que muestra el SII al iniciar la certificación. **Producción:** los valores reales de la resolución |
| CAF por tipo de documento | `/admin/configuracion/dte` (wizard) → paso CAF | Se carga el XML crudo descargado del SII. El wizard verifica `RE` contra el RUT configurado |

Verificación rápida por base (`sii_config`): `rut_emisor`, `razon_social`, `fch_resol`, `nro_resol`, `acteco` no nulos y `environment` correcto.

---

## 2. Verificar credenciales contra el SII (no gasta folios)

```bash
cd "C:/Users/Blaz Baez/Desktop/E-commerce Project/austral-market-next"
export TZ=America/Santiago
TSX="../dte-parity/node_modules/.bin/tsx"
$TSX scratch/certificacion-2026-11/01-auth-sii.ts
```

Debe terminar en `Resultado: AUTENTICADO` con `ESTADO 00 / Token Creado`.
Si falla acá, **no sigas**: revisar certificado, clave, vigencia y ambiente.

---

## 3. Enviar el set de pruebas

```bash
# 1) generar y firmar sin enviar (no consume folios)
DRY_RUN=1 SET_REFS=1 FCH_RESOL=AAAA-MM-DD CORRIDA=dryrun $TSX scratch/certificacion-2026-11/02-emitir-enviar.ts

# 2) validar el sobre contra el XSD oficial antes de gastar un folio
java "../dte-parity/tools/ValidateXsd.java" \
  "docs/certificacion/evidencias/<fecha>/dryrun/<caso>.envio-firmado.xml" \
  "../dte-parity/schemas/EnvioBOLETA_v11.xsd"

# 3) enviar
SET_REFS=1 FCH_RESOL=AAAA-MM-DD $TSX scratch/certificacion-2026-11/02-emitir-enviar.ts
```

Lectura del resultado (`<RECEPCIONDTE>`):

| `STATUS` | Significado | Qué hacer |
|---|---|---|
| `0` | Recibido, con `TRACKID` | Seguir al paso 4. **No es aceptación** |
| `7` | Rechazado | Leer `<DETAIL><ERROR>`: trae línea y regla del XSD. Corregir y reenviar con **otro folio** solo si el folio quedó inválido |

Alternativa por el camino real del motor (deja el documento en la base):

```bash
FOLIO=<siguiente libre> $TSX scratch/certificacion-2026-11/05-engine-e2e.ts
```

---

## 4. Consultar el veredicto (esto es lo que certifica)

```bash
# por sobre
$TSX scratch/certificacion-2026-11/03-consultar-estado.ts <TRACKID>

# por documento
$TSX scratch/certificacion-2026-11/04-consultar-estado-dte.ts 39 <folio> <montoTotal>
```

| Respuesta | Significado |
|---|---|
| `ESTADO 000` + `RESP_BODY` con `ACEPTADOS` | Aceptado |
| `ESTADO 000` + `RECHAZADOS`/`NO ACEPTADOS` | Rechazado: la glosa viene en el cuerpo |
| `EPR` / `RPR` | En proceso / procesado con reparos — reintentar en 5–10 min |
| `106 Usuario sin permiso de envio` | **Bloqueo de portal**, no de código (ver precondición) |
| `FAU` / “DTE No Recibido” | El SII no registró el documento: mismo bloqueo que 106 |

Verificación independiente (otra implementación, otro WS): `node ../dte-parity/tmp-wsreclamo.mjs <folio…>` → devuelve fecha de recepción si el SII lo registró.

---

## 5. Cerrar la certificación

1. Enviar el **RCOF** del período (Consumo de Folios) — el XML se arma con `src/lib/sii/rcof.ts`; el envío usa el mismo `DTEUpload`.
2. **Declarar Avance** en el portal de certificación con fecha y número de cada envío (= `track_id`).
3. Esperar el set oficial aceptado sin reparos. Recién entonces el SII habilita producción.

---

## 6. Reglas que no se negocian

- **`TRACKID` no es aceptación.** Solo `ACEPTADOS` lo es.
- **Un folio gastado sin documento es un folio perdido.** El motor ahora devuelve el folio cuando falla la validación; los scripts deben persistir el DTE (o conciliar con `08-reconciliar.ts`).
- **No usar el set del repo como set oficial.** El set real lo entrega el SII al postular (estructuras con montos exactos).
- **Nunca un CAF de otro RUT.** El motor lo bloquea (`LOCAL-RE`), pero los CAF mock del seed siguen en la tabla: no cargarlos en producción.
