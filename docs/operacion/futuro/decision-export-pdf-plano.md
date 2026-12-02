# Decisión D-05 — Exportar el plano 2D a PDF

**Fecha:** 2026-12-01 · **Origen:** acta de decisiones del dueño (`t_9a2f034d`, D-05) · **Tarjetas:** `t_f3cb7620`
(raíz), `t_86c9b6b6` (generador), `t_67978ae2` (botón), `t_4d4341f5` (tests), `t_17b11ce4` (verificación en
navegador), `t_20762d95` (este registro)
**Rama:** `merge/floorplan-mvp` @ `a707eaf` (+ cierre `a2bf577`) · **Estado:** decisión tomada, contrato fijado y
generador verificado sobre el código de `t_86c9b6b6`; falta integrar el botón (`t_67978ae2`) y repetir la evidencia E2E

Este documento es el acta técnica de D-05. Fija **qué** se exporta, **con qué librería y por qué**, **cómo se pagina**,
**cómo se nombra**, **qué metadatos lleva** y **quién puede exportar**. El contrato del layout (unidades, JSONB, RLS)
sigue viviendo en `floor-plan-2d-mvp-spec.md` y no cambia por esta decisión: el PDF es un **derivado de lectura** del
mismo contenido que el PNG.

---

## 1. La decisión

| Aspecto | Decisión | Estado |
|---|---|---|
| ¿Hay export PDF en el MVP? | **Sí, además del PNG** (respuesta del dueño a D-05: "PNG + PDF recomendado"; el JSON es formato interno, no de intercambio) | Decidido por el dueño el 2026-12-01 |
| Librería | **jsPDF `^4.2.1`** (MIT), generación en el cliente | Fijado aquí (§2); generador escrito en `t_86c9b6b6` |
| Formato de página | **A4 horizontal** por defecto; **A3 horizontal** cuando en A4 la escala queda bajo 0,2 pt/cm (≈1:142); **nunca se recorta** | Fijado aquí (§3.2); implementado en `pdfPageLayout` |
| Escala | `scalePtPerCm` calculada contra el área útil, con tope de ampliación de 2,5 pt/cm (≈1:11); la leyenda rotula `1:N` | Fijado aquí (§3.1); implementado |
| Contenido | Fondo + fixtures + cabecera y pie. **Sin grilla, sin selección, sin handles** | Implementado y cubierto por tests |
| Nombre de archivo | `plano-<slug-sucursal>-<YYYYMMDD>.pdf` (mismo helper que el PNG) | Implementado (§3.5) |
| Gating | **Se permite exportar sin permiso de edición** (`canEdit === false` incluido) | Fijado aquí (§4) |
| SVG | Sigue **fuera de alcance**: sólo se cierra la parte PDF de D-05 | Sin cambio |

Lo que **no** cambia: la importación de imagen/PDF de fondo sigue prohibida en el MVP (D-04), el layout sigue
guardándose sólo en centímetros y el PDF **no se sube a Storage**: es una descarga local, igual que el PNG.

---

## 2. Librería: jsPDF, y por qué

### 2.1 Candidatas

| Criterio | `jsPDF` 4.2.1 | `pdf-lib` 1.17.1 |
|---|---|---|
| Licencia | **MIT** | **MIT** |
| ¿Ya está en el proyecto? | **Sí**: `package.json` la declara desde `9dc4750` (`^4.2.1`, lock en `4.2.1`) y la usa el PDF del DTE (`src/lib/sii/pdf-generator.ts`) | No: sería una dependencia nueva |
| Peso publicado (npm `dist.unpackedSize` / `dist.fileCount`) | 30.192.058 B / 18 archivos | 19.461.112 B / 1.647 archivos |
| Payload cliente medido¹ (minificado; gzip / brotli) | 821.819 B → **251.586 B gzip** / 209.953 B brotli | 524.253 B → **206.632 B gzip** / 168.826 B brotli |
| Encaje con lo que necesitamos | `unit:'pt'` + `format:[w,h]` (hoja a medida), `setProperties` (metadatos), `rect`/`moveTo`/`lineTo`/`text`, `compress:true` | API de modificación de documentos; para dibujar hay que construir cada operador de contenido a mano |
| Curva de riesgo | Cero dependencia nueva; mismo motor que ya produce los PDF fiscales | Motor nuevo en el árbol, sin uso previo |

¹ Medición reproducible, fuera de la rama (no toca `package.json`): `esbuild 0.28.2`, `node v24.14.1`,
`--bundle --minify --format=esm --platform=browser --target=es2020` sobre una entrada que sólo importa la librería,
con `zlib` nivel 9 y brotli calidad 11. Comandos y números en §5.1.

### 2.2 Decisión

**jsPDF.** No es la más liviana (pdf-lib pesa ~41 kB brotli menos, −20 %), pero:

1. **No agrega una dependencia**: jsPDF ya está declarada y ya genera los PDF del DTE. Sumar pdf-lib sería un segundo
   motor de PDF en el proyecto para dibujar rectángulos.
2. **El delta no cae en la primera carga**: el generador se importa desde el handler del botón con
   `await import('jspdf')`, así que la librería vive en un **chunk perezoso** que se descarga al pulsar "Exportar PDF".
   El `First Load JS` de `/admin/planos/[planId]` no cambia.
3. Ambas son MIT: el requisito de licencia libre se cumple con cualquiera; la ventaja de jsPDF es de superficie (una
   dependencia menos que auditar).

**Umbral de reversión:** si el chunk perezoso de jsPDF supera **300 kB gzip** en el build integrado, o el `next build`
lo arrastra a la primera carga por un import estático accidental, se cambia a pdf-lib. El contrato de §3 sobrevive al
cambio: lo único específico de jsPDF es la creación del documento y el trazado, no la geometría ni el paginado.

---

## 3. Contrato del archivo

### 3.1 Unidades y escala

- El layout vive en **centímetros enteros** (ADR-014). El PDF no introduce px: la única conversión es
  **`CM_TO_PT` = 28,3465 pt/cm** (72 / 2,54), exportada y testeable (`cmToPt`).
- La escala del impreso es **`scalePtPerCm`**: cuántos puntos de papel mide 1 cm del plano. Se calcula contra el área
  útil de la hoja (`min(útil_ancho/ancho_cm, útil_alto/alto_cm)`), con **tope de ampliación de 2,5 pt/cm** para que un
  local diminuto no se estire a un plano absurdo.
- Lo que se rotula es `1:round(CM_TO_PT / scalePtPerCm)`: la escala **impresa** (cuánto se encogió el local al pasarlo
  al papel), no el zoom del editor.

### 3.2 Hoja y criterio de fallback

| Hoja | Tamaño en pt | Área útil (margen 36, cabecera 40, pie 30) |
|---|---|---|
| **A4 horizontal** (default) | 841,89 × 595,28 | 769,89 × 453,28 |
| **A3 horizontal** (fallback) | 1.190,55 × 841,89 | 1.118,55 × 699,89 |

Regla (`PDF_MIN_SCALE_PT_PER_CM = 0.2`):

1. Se calcula la escala que daría A4.
2. Si es **≥ 0,2 pt/cm** (≈ **1:142** o mejor), se emite A4.
3. Si es menor, se emite A3 con su propia escala.
4. **A3 es el techo**: si ni en A3 se llega a 0,2 pt/cm, se usa A3 igual y la leyenda rotula la escala real — no se
   recorta, no se pagina y no se sube a A2 en el MVP.

Por qué un umbral de escala y no "que entre": cualquier local real excede una hoja a tamaño natural (8 × 6 m son
22.677 × 17.008 pt), así que "no entra" siempre daría A3. El criterio útil es **legibilidad**: bajo 0,2 pt/cm un
fixture mínimo de 10 cm mide 2 pt y su etiqueta no se lee.

Tabla calculada **con el código del generador** (verificado en §5.2):

| Local | Hoja | Escala | Góndola de 60 cm | Fixture mínimo de 10 cm |
|---|---|---|---|---|
| Almacén 8 × 6 m | A4 | 1:38 | 45,3 pt | 7,6 pt |
| Sucursal 12 × 10 m | A4 | 1:63 | 27,2 pt | 4,5 pt |
| Sucursal 20 × 15 m | A4 | 1:94 | 18,1 pt | 3,0 pt |
| Supermercado 40 × 30 m | **A3** | 1:122 | 14,0 pt | 2,3 pt (en A4 habría sido 1:188) |

### 3.3 Composición de la página

- Márgenes **36 pt** (12,7 mm) a los cuatro lados; **cabecera de 40 pt** y **pie de 30 pt** reservados. El contenido
  (local + fixtures) se centra en el área útil restante.
- **Cabecera:** sucursal en negrita de 12 pt a la izquierda, nombre del plano alineado a la derecha (se recorta con `…`
  si no cabe), línea `PLANO 2D · documento generado desde el editor` en 7 pt y una regla fina.
- **Pie:** `Fecha: dd-mm-yyyy`, `Escala 1:N · Hoja A4|A3 horizontal` y, a la derecha, `YAHPOS · <hoja>`.
- **Contenido:** rectángulo del local (relleno y trazo de `PLAN_COLORS`) y los fixtures con `FIXTURE_PALETTE`,
  respetando `z_index` (empate → orden del array, para que dos exports del mismo plano sean idénticos). El tipo `otro`
  va con trazo discontinuo, igual que en pantalla. Sin grilla, sin selección, sin handles.
- **Etiqueta del fixture:** sólo se imprime si la caja mide al menos **30 × 12 pt** (mismo umbral que el editor); se
  trunca con `…` en vez de envolver, para no salirse de la figura.
- Una sola página, `compress: true`.

### 3.4 Metadatos del PDF

| Campo | Valor |
|---|---|
| `title` | `<Sucursal> · <Nombre del plano>` (sin nombre → `Plano 2D`) |
| `subject` | `Plano 2D de <Sucursal> · <dd-mm-yyyy>` |
| `author` | `YAHPOS` |
| `creator` | `YAHPOS · editor de planos 2D` |
| `keywords` | `plano,<Sucursal>,<Nombre del plano>,<YYYYMMDD>` |

Leídos del archivo real en §5.2, con acentos y `·` intactos.

### 3.5 Nombre de archivo

`plano-<slug-sucursal>-<YYYYMMDD>.pdf`

- `slug`: minúsculas, sin acentos (NFD + strip de diacríticos), todo lo no alfanumérico a `-`, extremos recortados;
  vacío → `sucursal`. `Sucursal Ñuñoa` → `sucursal-nunoa`.
- Fecha: **hora local**. Un `YYYY-MM-DD` suelto se interpreta como fecha local a propósito (`new Date('2026-12-01')`
  es medianoche UTC y en Chile caería el día anterior).
- Es el **mismo helper** que el PNG (`planExportFileName`), extraído para que los dos exports no puedan divergir.

---

## 4. Gating del botón

**Decisión: "Exportar PDF" se muestra y funciona también en solo lectura (`canEdit === false`).**

Justificación:

1. **Exportar es lectura.** D-02 restringe *mutaciones* (`owner`/`admin`); exportar no cambia el layout, no llama a
   `PATCH`/`publish` y no puede producir un 403.
2. **Coherencia con el PNG**, que ya se ofrece sin gating: en `Toolbar.tsx` el botón `Exportar PNG` no consulta
   `canEdit`, a diferencia de Rotar/Eliminar/Guardar. Gatear sólo el PDF sería una asimetría sin motivo.
3. **No hay fuga nueva.** Quien abre el editor ya recibió el layout por `GET` con la RLS de lectura; el PDF se dibuja
   en su navegador con esos mismos datos.
4. **El generador es puro.** `renderFloorPlanPdf` recibe el layout en cm y no toca el `Stage`, el store ni la cámara:
   no puede alterar el estado de edición ni depende del viewport. (El PNG sí necesita su ajuste temporal de cámara
   porque captura lo que se ve; el PDF no, y por eso exportar en solo lectura es todavía más seguro.)
5. Estados que **sí** deshabilitan el botón: generación en curso (`isLoading`) y plano sin cargar o en error. Un fallo
   de generación muestra un aviso y deja el botón utilizable.

**Deuda aceptada:** el PDF (como el PNG de hoy) sale sin marca de agua ni identificación de quién exportó. Si el dueño
quiere trazabilidad de quién imprimió un plano, es Fase C (marca de agua usuario/fecha) y hay que decidir antes si el
dato es del tenant o de plataforma.

---

## 5. Verificación hecha para esta decisión

Todo se ejecutó **fuera de la rama** (directorio temporal, sin tocar `package.json` ni `src/`).

### 5.1 Peso de la librería (medido)

```
npm install jspdf@4.2.1 pdf-lib@1.17.1 esbuild      # node v24.14.1, esbuild 0.28.2
npx esbuild entry-jspdf.mjs --bundle --minify --format=esm --platform=browser --target=es2020 --outfile=out-jspdf.js
npx esbuild entry-pdflib.mjs --bundle --minify --format=esm --platform=browser --target=es2020 --outfile=out-pdflib.js
```

| Salida | crudo | gzip −9 | brotli −11 |
|---|---|---|---|
| `out-jspdf.js` (jsPDF 4.2.1) | 821.819 B | **251.586 B** | 209.953 B |
| `out-pdflib.js` (pdf-lib 1.17.1) | 524.253 B | 206.632 B | 168.826 B |

`npm view`: `jspdf@4.2.1` → `license MIT`, `dist.unpackedSize 30192058`, `dist.fileCount 18`; `pdf-lib@1.17.1` →
`license MIT`, `dist.unpackedSize 19461112`, `dist.fileCount 1647`.

### 5.2 Generador real ejecutado (no un prototipo)

Se copiaron `planRender.ts`, `planRenderPdf.ts` y `src/lib/floorplan/*` del worktree de `t_86c9b6b6` a un directorio
temporal, se empaquetaron con esbuild (`--platform=node`, `jspdf` externo) y se ejecutó `renderFloorPlanPdf` en node;
el PDF resultante se reabrió con `pdf-lib`:

| Comprobación | Resultado medido |
|---|---|
| Local 20 × 15 m con 2 fixtures | **1 página**, MediaBox **841,89 × 595,28** (A4 horizontal exacta) |
| Peso del archivo | **3.854 B** (`compress:true`) |
| `title` | `Sucursal Providencia · Plano Principal` |
| `subject` | `Plano 2D de Sucursal Providencia · 01-12-2026` |
| `author` / `creator` | `YAHPOS` / `YAHPOS · editor de planos 2D` |
| `keywords` | `plano,Sucursal Providencia,Plano Principal,20261201` |
| Nombre | `plano-sucursal-providencia-20261201.pdf` |
| Escala | 1:94 (coherente con §3.2) |
| Local 40 × 30 m | MediaBox **1.190,55 × 841,89** (A3 horizontal), 3.840 B, `plano-sucursal-nunoa-20261201.pdf` |

Conclusión: el contrato es emitible con jsPDF sin post-proceso, el paginado A4→A3 funciona con el código real y no
hace falta `puppeteer`/print-to-PDF ni tocar el servidor.

### 5.3 Lo que **no** se verifica aquí

- **Tests unitarios**: existen en el worktree de `t_4d4341f5` (`src/components/floorplan/planRenderPdf.test.ts`, 5
  grupos: escala cm→pt, dimensiones de hoja, metadatos, "no incluye grilla ni selección", determinismo). Los corre y
  reporta su handoff; este documento no afirma su resultado.
- **Descarga en navegador real**: la corrida de `t_17b11ce4` del 2026-12-01 23:23 UTC dio **8 PASS / 4 FAIL sobre 12
  comprobaciones**; los 4 fallos son el mismo: el botón `Exportar PDF` **no existía** en la toolbar porque
  `t_67978ae2` todavía no había integrado `Toolbar.tsx`. PNG, consola y lectura siguieron OK. Hay que repetir la
  corrida cuando el botón esté integrado (ver §6.4).

---

## 6. Handoff

### 6.1 Qué se hizo en este ítem (`t_20762d95`)

Registro de la decisión y del contrato, y verificación del generador sobre el código de la tarjeta hermana. **Sólo
documentación**: no se tocó código, `globals.css` ni la migración 057.

### 6.2 Archivos tocados

| Archivo | Cambio |
|---|---|
| `docs/operacion/futuro/decision-export-pdf-plano.md` | **Nuevo**: este acta |
| `docs/operacion/futuro/floor-plan-2d-mvp-cierre.md` | D-05 actualizada; fila del export PDF en §1; nueva §7 con el estado del export y enlace al acta; pendiente de §5 reescrito |
| `docs/operacion/futuro/floor-plan-2d-mvp-spec.md` | §1.1 fila 10 (aceptación), §1.2 (PDF sale de "fuera de alcance"), nueva §6.6bis con el contrato, §9 D-05 actualizada |
| `docs/arquitectura/DECISIONES.md` | **ADR-016**: jsPDF, A4→A3, exportable sin permiso de edición |

### 6.3 Gates

| Gate | Resultado |
|---|---|
| `npx tsc --noEmit` / `npx eslint src` / `npx jest` / `npx next build --webpack` | **No aplican a este ítem**: el diff es sólo `.md`. Los corre el ítem que integra el código (`t_f3cb7620`) sobre el árbol completo |
| Enlaces y paths citados en este documento | **Verificados por script** sobre los 4 `.md` tocados: todos los paths que agrego resuelven. Único enlace roto del archivo, **preexistente** y ajeno a D-05: `docs/operacion/H4_PRICE_CLP_MEDICION.md` (ADR-011, `DECISIONES.md:263`) |
| Generador | Ejecutado fuera de la rama con esbuild + node (§5.2): PDF válido en A4 y A3 |

### 6.4 Evidencias

| Evidencia | Dónde | Estado |
|---|---|---|
| Peso de jsPDF vs pdf-lib (§5.1) | medición propia, reproducible con los comandos de §5.1 | **Hecha** |
| PDF del generador real, A4 y A3 (§5.2) | `generado-plano.pdf` (3.854 B) en directorio temporal; no se versiona | **Hecha** |
| Suite unitaria del generador | `src/components/floorplan/planRenderPdf.test.ts` (integrada en la rama) | **Hecha**: 30 casos del generador; la suite completa pasa 61 suites / 599 tests |
| Capturas de toolbar (edición y solo lectura) y del editor | `toolbar-edit.png`, `toolbar-readonly.png`, `editor-edit.png` en los adjuntos de `t_17b11ce4` (no se versionan, igual que la evidencia del MVP) | **Hecha**: el botón `Exportar PDF` aparece junto a `Exportar PNG` en ambos modos |
| Descarga del PDF en navegador real + nombre/tamaño/página | `pdf-verify-result.json` de `t_17b11ce4` | **Hecha**: `plano-sucursal-centro-20261201.pdf`, 4.071 B, 1 página A4L, 36/36 comprobaciones, 0 errores de consola |

### 6.5 Pendientes y deuda

1. **Integración y verificación**: **cerradas** en `t_f3cb7620`; el botón (`t_67978ae2`) y la suite (`t_4d4341f5`) están
   integrados y la corrida de navegador de `t_17b11ce4` pasó 36/36 (la de 8/12 queda como histórico de la primera corrida,
   no como regresión).
2. **Peso en el build real**: **medido** al integrar: jsPDF queda en un chunk perezoso de 330.286 B crudos / **104.781 B
   gzip** que no entra en el First Load de `/admin/planos/[planId]`; por debajo del umbral de reversión de 300 kB gzip (§2.2).
3. **Histórico de corridas E2E**: la corrida fallida de §5.3 queda registrada para no confundirla con una regresión del
   PDF cuando se repita.
4. **Marca de agua / trazabilidad de quién exporta**: Fase C (§4).
5. **SVG** sigue fuera de alcance; D-05 se cierra con PNG + PDF.
6. Al cerrar `t_f3cb7620`: **hecho** — la fila "Export PDF" del cierre (§1) y D-05 (§2) pasaron a entregado con esta evidencia.

---

## 7. Trazabilidad

- Acta de decisiones del dueño: `floor-plan-2d-mvp-spec.md` §9 (D-05) y `floor-plan-2d-mvp-cierre.md` §2.
- Contrato del layout y del render: `floor-plan-2d-mvp-spec.md` §6.6 (PNG) y §6.6bis (PDF).
- Registro de decisión: `docs/arquitectura/DECISIONES.md` ADR-016; contexto en ADR-014 (cm) y ADR-015 (matriz de
  edición, que este documento no cambia).
- Código (integrado en `qa/t_17b11ce4` y `merge/floorplan-mvp`): `src/components/floorplan/planRenderPdf.ts`
  (`renderFloorPlanPdf`, `pdfPageLayout`, `CM_TO_PT`, `PDF_MIN_SCALE_PT_PER_CM`) y helpers compartidos en
  `planRender.ts` (`planExportFileName`); tests en `planRenderPdf.test.ts` (`t_4d4341f5`).
- Tarjetas: `t_f3cb7620` (raíz), `t_86c9b6b6`, `t_67978ae2`, `t_4d4341f5`, `t_17b11ce4`, `t_20762d95` (este acta).
