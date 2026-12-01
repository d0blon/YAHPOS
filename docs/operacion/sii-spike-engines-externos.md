# Spike: engines externos SII (emisso-sii, ruraldte-engine, LibreDTE)

Análisis estático y documental de tres alternativas open source para emitir DTE
chilenos, con el objetivo de decidir si conviene integrar o adaptar código de
terceros al motor propio (`src/lib/sii/*`).

**Fecha del análisis:** 2026-11-23. **Alcance:** lectura de repositorios, API de
GitHub, artefacto publicado en JSR y documentación de licencias. **Fuera de
alcance:** clonar en el repo de producción, instalar dependencias de terceros y
cualquier llamada al SII.

## Método y evidencia

- Metadatos (estrellas, forks, issues, releases, actividad) vía GitHub REST API;
  árbol de archivos vía `git/trees?recursive=1`; contenido puntual vía
  `raw.githubusercontent.com`; artefacto publicado vía JSR.
- Commits fijados para que las citas sean reproducibles:
  - emisso-sii `170a7f6d786ce99dc6e7b93317119fdb20695c22`
  - ruraldte-engine `39f7e70aa5c914d96f2f439d4d6fc04f70b27728`
  - libredte-lib-core `5a7504b2b26e62bc95f74fd53e8f8aa2afa51348`
- Los conteos de tests son estáticos (`grep` sobre el árbol y los archivos), no
  ejecuciones. Ningún test de terceros se corrió.

## Resumen ejecutivo

| Repo | ¿Emite DTE hoy? | Licencia | Veredicto | Qué aporta al motor propio |
|---|---|---|---|---|
| **emisso-sii** | No: el camino DTE está en stubs | MIT | No sirve como motor; sólo como referencia de RCV/portal | Endpoints del portal RCV y login de sesión |
| **ruraldte-engine** | Sí, 12 tipos, con tests | Apache-2.0 | Mejor candidato para **adaptar piezas** | Cesión AEC, libros CV/guías, C14N propia, round-trip PDF417 |
| **LibreDTE** | Sí, 12 tipos, 12 años de recorrido | AGPL-3.0 + TdU | Referencia comparativa; **no copiar** | Modelo de documentos, RCV/RTC, libros |

La conclusión corta: **no conviene migrar el motor propio**. Conviene adaptar
piezas puntuales de ruraldte (permisiva, con obligaciones acotadas) y usar los
otros dos como referencia, cada uno por motivos distintos: emisso porque su
mitad de emisión no existe [3], LibreDTE porque su licencia contamina un backend
propietario [16][18].

## 1. Licencias y qué implican para un producto propietario/SaaS

| Repo | Licencia declarada | Tipo | Obligaciones al incorporar código | ¿Se puede copiar a YAHPOS? |
|---|---|---|---|---|
| emisso-sii | MIT ("Copyright (c) 2026 Emisso") | Permisiva | Conservar aviso de copyright y texto de licencia; sin garantía | Sí, sin fricción |
| ruraldte-engine | Apache-2.0 | Permisiva + patentes | Copia de la licencia, conservar `NOTICE`, marcar archivos modificados, no usar marcas | Sí, con esas tres condiciones |
| LibreDTE | AGPL-3.0 **más** términos de uso propios | Copyleft fuerte (red) | Liberar el programa completo bajo AGPL, publicar cambios y atribuir públicamente | **No** |

### emisso-sii — MIT

El `LICENSE` es MIT estándar con titular "Emisso" [1]. Permite usar, copiar,
modificar, fusionar, publicar, distribuir, sublicenciar y vender; la única
obligación es incluir el aviso de copyright y el permiso en copias sustanciales,
y no hay garantía [1]. Para un SaaS propietario no impone nada más: no exige
publicar cambios ni atribución en la interfaz. A diferencia de Apache-2.0, MIT no
trae cláusula expresa de patentes.

**Condición práctica:** si se adapta código, dejar el aviso MIT en el archivo o en
un `THIRD_PARTY_NOTICES` del repo. Nada más.

### ruraldte-engine — Apache-2.0

`LICENSE` es Apache-2.0 y el repo suma un `NOTICE` con la atribución a Comunidad
Rural SpA [8][9]. Las obligaciones relevantes son tres: entregar una copia de la
licencia, conservar el `NOTICE` y los avisos de atribución, e **indicar qué
archivos se modificaron**; Apache-2.0 §6 además deja fuera las marcas, y el
`NOTICE` lo explicita para "RuralDTE" y "Comunidad Rural" [9]. Trae concesión de
patentes con terminación si se litiga por patentes sobre el software.

**Trampa a evitar:** los XSD de `engine/xsd/*.xsd` y el `openapi.yaml` del canal
de boletas **no** están cubiertos por Apache-2.0. El `NOTICE` dice que son del
SII, redistribuidos sin modificación, y que su titularidad y condiciones las
determina el SII [9]. Si se copian módulos del motor, hay que excluir esos
archivos o bajarlos con `scripts/fetch-xsd.sh`, que existe justamente para eso.

### LibreDTE — AGPL-3.0 + términos de uso

`COPYING` es AGPL-3.0 [16], el `composer.json` declara `AGPL-3.0+` [19] y el
README agrega que la AGPL "solo aplica a quienes respetan" los términos y
condiciones del proyecto [17].

- **AGPL:** incorporar código al programa obliga a liberar **ese programa
  completo** bajo AGPL, incluida la obligación de red: quien usa el servicio por
  red debe poder obtener el código. Modificar el código obliga a publicar los
  cambios.
- **Términos de uso adicionales:** atribución pública obligatoria al proyecto y a
  su autor, y **no existe licencia comercial**; usar el proyecto implica aceptar
  los términos [17][18].
- **El límite que ellos mismos reconocen:** "Conectar tu software a LibreDTE Lib
  Core por su API, como un proceso separado, no te obliga a liberar tu
  software" [18]. Es decir, servicio aparte con frontera de proceso sí; importar
  clases o copiar archivos, no.

**Riesgo concreto para YAHPOS:** el backend es propietario y multi-tenant. Copiar
un solo archivo AGPL —o portar su lógica línea a línea a TypeScript, que también
es obra derivada— obligaría a publicar el backend completo. No es un riesgo
teórico: es la cláusula central de la licencia que ellos eligen.

## 2. Runtime, stack, versión y actividad

| | emisso-sii | ruraldte-engine | LibreDTE (lib-core) |
|---|---|---|---|
| Lenguaje/runtime | TypeScript, Node >=18 | TypeScript, Deno first (JSR declara Node + Deno) | PHP ^8.5 |
| Build | pnpm monorepo + tsup | Sin build, sin bundler | Composer / PSR-4 |
| Deps clave | axios, axios-retry, fast-xml-parser, node-forge, playwright-core, tough-cookie, zod | node-forge 1.3.1, @xmldom/xmldom 0.9.10 (2 en total) | mpdf, tc-lib-barcode, phpseclib y ~20 paquetes `derafu/*` en `dev-main` |
| Versión | `@emisso/sii` 0.1.1 (2026-03-17) | repo 0.6.2; JSR publicado 0.4.2 (2026-09-09) | v26.11.0 (2026-11-12) |
| Último commit | 2026-10-19 | 2026-10-21 | 2026-11-19 |
| Creado | 2026-03-11 | 2026-09-08 | 2014-12-08 |
| Estrellas / forks | 25 / 7 | 71 / 13 | 228 / 166 |
| Issues abiertas | 11 (5 son dependabot) | 0 | 0 al momento del corte |
| Releases | 0.1.1 y `registry-cl`; nada desde 2026-05-05 | Ninguno en GitHub; publica por JSR | v26.11.0, 24.1.2, 24.1.1… |

Notas de actividad:

- **emisso:** el repo no está archivado, pero el último release de `@emisso/sii`
  es de marzo y el último commit de octubre [1]. En octubre se propuso discontinuar
  el mantenimiento público del SDK (#36) y se revirtió al día siguiente (#37),
  aclarando que la decisión refería al SDK de Notta y no al engine compartido [1].
  El efecto práctico es un proyecto con releases congelados y seis issues
  sustantivas abiertas [1].
- **ruraldte:** proyecto joven (2,5 meses) pero el más activo de los tres en
  proporción [6]. Publica en JSR y **el artefacto instalable va dos versiones atrás
  del repo**: 0.4.2 contra 0.6.2 [14]. Quien haga `jsr add` recibe una API que
  ya fue retirada (la fachada `provider/`, eliminada en 0.5.0) y sin las
  correcciones de 0.6.x [23].
- **LibreDTE:** el más maduro por lejos (12 años, 228 estrellas, 166 forks) y
  con releases recientes [15]. El costo es el stack: PHP 8.5 y veinte paquetes
  `derafu/*` fijados a `dev-main` con `minimum-stability: dev` [19], lo que hace
  la reproducibilidad del build dependiente de la rama principal de terceros.

## 3. Tipos DTE soportados

| Tipo | Documento | Motor propio | emisso (enum) | emisso (implementado) | ruraldte | LibreDTE |
|---|---|---|---|---|---|---|
| 33 | Factura afecta | ✅ | ✅ | ❌ | ✅ | ✅ |
| 34 | Factura exenta | ✅ | ✅ | ❌ | ✅ | ✅ |
| 39 | Boleta afecta | ✅ | ✅ | ❌ | ✅ | ✅ |
| 41 | Boleta exenta | ✅ | ✅ | ❌ | ✅ | ✅ |
| 43 | Liquidación-factura | ❌ | ✅ | ❌ | ✅ | ✅ |
| 46 | Factura de compra | ❌ | ✅ | ❌ | ✅ | ✅ |
| 52 | Guía de despacho | ✅ | ✅ | ❌ | ✅ | ✅ |
| 56 | Nota de débito | ✅ | ✅ | ❌ | ✅ | ✅ |
| 61 | Nota de crédito | ✅ | ✅ | ❌ | ✅ | ✅ |
| 110 | Factura de exportación | ❌ | ✅ | ❌ | ✅ | ✅ |
| 111 | Nota de débito de exportación | ❌ | ❌ | ❌ | ✅ | ✅ |
| 112 | Nota de crédito de exportación | ❌ | ✅ | ❌ | ✅ | ✅ |

Fuentes de la matriz: enum y builder de emisso [3]; `factura-dte.ts` y
`boleta-dte.ts` de ruraldte [6]; enum `CodigoDocumento` de LibreDTE [20]; el
motor propio, `src/lib/sii/types.ts`.

- El enum de emisso declara **11** tipos, incluido 43, aunque su README y su FAQ
  hablan de "10" y omiten 43 [1][3]. Es una inconsistencia documental menor, pero
  síntoma del estado del proyecto.
- **Faltantes frente al motor propio** (33/34/39/41/52/56/61): ninguno de los
  tres deja un tipo propio sin cubrir *en el catálogo* [3][6][20]. En emisso la
  cobertura es sólo declarativa: el builder lanza `Not implemented` para todos [3].
- **Tipos que el motor propio no tiene y sí existen en otro repo:** 43, 46, 110,
  111, 112 [6][20]. Dos de ellos (43 liquidación-factura, 111 nota de débito de
  exportación) no aparecen en ningún issue ni roadmap del motor propio; si el
  negocio los necesita, ruraldte o LibreDTE muestran el camino.
- **Único tipo que emisso no declara:** 111 [3].
- El set de 12 tipos es el techo de los tres catálogos: fuera de él no hay
  builder de emisión en ninguno, y este spike no evaluó documentos electrónicos
  adicionales.

## 4. Funcionalidades

| Pieza | Motor propio | emisso | ruraldte | LibreDTE |
|---|---|---|---|---|
| CAF (parseo) | ✅ `caf.ts` + `caf-ingest` + `caf-store` | ❌ stub (`parseCaf` lanza) | ✅ `sii-folios.ts` (967 líneas, incluye solicitud por portal) | ✅ `CafManager`, `CafValidator`, `CafFaker` |
| TED | ✅ `ted.ts` | ❌ `applyTimbre` stub | ✅ `boleta-ted.ts` + TED dentro de `factura-dte.ts` | ✅ timbre en template de representación |
| Firma XMLDSig | ✅ `signer.ts` | ⚠️ sólo semilla de auth, **sin C14N** (comentario explícito en el código) | ✅ `xml-signature.ts` + `c14n.ts` propia sobre árbol DOM | ✅ vía `derafu/signature` |
| Envío DTEUpload | ✅ `envio.ts` (EnvioDTE y EnvioBOLETA) | ❌ `uploadDte` stub | ✅ `sii-legacy-upload.ts` + REST de boletas en `sii-client.ts` | ✅ sobres + SOAP, con WSDL versionados |
| Consulta de estado | ✅ `aceptacion.ts` (`QueryEstUp`/`QueryEstDte`) | ❌ stub | ✅ `getLegacyEnvioStatus`, `getBoletaStatus`, parsers tolerantes | ✅ workers de estado SII |
| Libros | ⚠️ sólo RCOF (`rcof.ts`) | ❌ | ✅ IECV compras/ventas, guías y RCOF sin firma | ✅ compras/ventas, boletas, guías y resumen diario |
| RCV | ❌ | ✅ `facadeService` del portal (scraping autenticado) | ❌ (tiene padrón y libros, no RCV) | ✅ `SiiRcv`: eventos, aceptación, verificabilidad de cesión |
| Cesión AEC | ❌ | ❌ | ✅ `aec.ts` (528 líneas) + `intercambio.ts` (Ley 19.983) | ✅ `OwnershipTransfer` + `SiiRtc` |
| PDF417 | ✅ `pdf417.ts` con bwip-js (`binarytext`) | ❌ `generateDtePdf` stub | ✅ zxing-wasm en byte mode, con test de round-trip | ✅ `tc-lib-barcode` en el template estándar |
| Tests | ✅ 6 archivos; 130 tests ejecutados, 2 fallos conocidos (ver `sii-spike-riesgos-integracion.md` §1.7) | ⚠️ 11 archivos, varios afirman el `throw` | ✅ 230 del motor + 99 del servicio PDF, offline | ✅ 98 archivos PHPUnit (unit/functional/integration) |
| Persistencia / multi-tenant | ✅ Supabase + RLS, folios atómicos por RPC | Parcial (API con Drizzle; cache de tokens) | ❌ estateless por diseño | ❌ es una librería |

Fuentes de la matriz: `packages/engine/src/*` de emisso [1][3][22]; módulos de
`engine/` de ruraldte para cesión y libros [10][11]; y componentes de LibreDTE
más `src/lib/sii/*` del motor propio.

Detalles que cambian decisiones:

- **emisso no es un motor de emisión.** `packages/engine/src/dte/index.ts` tiene
  cinco funciones y las cinco lanzan `Not implemented`: `buildDteXml`, `signDte`,
  `uploadDte`, `applyTimbre` y `generateDtePdf` [3]. Lo mismo pasa con
  `folios/` (CAF), `estado/` y `recepcion/` [1]. Lo implementado es auth (semilla
  por SOAP), carga de certificado, cliente HTTP, login de portal y RCV [1].
- **emisso firma la semilla sin C14N.** El propio código lo dice: "C14N is not
  applied — the SignedInfo is signed as-is. This works because the XML is
  constructed deterministically" [22]. Sirve para el XML de `getToken`, no como
  base de un firmador de DTE.
- **ruraldte separa los dos protocolos del SII:** facturas por `DTEUpload`
  legacy y boletas por REST con sobre `EnvioBOLETA` [7]. Nuestro `envio.ts` ya
  hace esa distinción; es la misma arquitectura.
- **ruraldte documenta el RCOF como trámite de certificación**, no de
  producción: "en producción la boleta ya se reporta en tiempo real (Res. Ex.
  SII N° 53/2022)" [24]. Nuestro `rcof.ts` lo firma y lo usa; vale contrastar
  cuándo se envía.
- **RCV sólo existe en dos:** scraping del portal en emisso (requiere clave
  tributaria y Playwright) [1] e integración `SiiRcv` en LibreDTE [15]. ruraldte
  no lo cubre [6].

## 5. Calidad: tests, documentación y madurez

### emisso-sii — scaffold con buena documentación de intención

- **Tests:** 11 archivos en `packages/engine/tests`, pero varios prueban que las
  funciones fallen: `dte.test.ts` afirma literalmente
  `await expect(buildDteXml(sampleDte)).rejects.toThrow("Not implemented")` [21].
  Un suite verde sobre stubs no dice nada sobre el protocolo.
- **Documentación:** excelente para lo que es: `ROADMAP.md`, `docs/research/*`
  (APIs del SII, scraping, cumplimiento), `llms.txt`, `AGENTS.md`. El propio
  roadmap admite el estado: "Scaffolded TypeScript SDK … Nothing is implemented
  yet — all functions throw 'Not implemented'" [2].
- **Issues que confirman el diagnóstico:** #35 "implement buildDteXml,
  applyTimbre and signDte for types 33 and 39" (abierta 2026-07-23) [4] y #33
  "authenticate() nunca funciona contra el SII real: operaciones SOAP
  inexistentes, parsing de respuesta incorrecto e import de node-forge roto en
  ESM" (abierta 2026-07-14) [5]. Es decir: incluso el camino implementado tenía
  fallas reportadas contra el SII real.
- **Madurez:** baja para emisión, media para lectura de RCV. Nació en marzo de
  2026 y no tiene releases desde mayo [1].

### ruraldte-engine — el más sólido en ingeniería, y el más joven

- **Tests:** 230 del motor + 99 del servicio PDF, todos offline según su README
  [7]. El árbol tiene 27 archivos `*.test.ts` y cubre casi todos los módulos; la
  excepción visible es `envio-dte.ts`, que no tiene test propio (sí lo tienen
  `envio-boleta`, `sii-client` y `sii-legacy-upload`) [6].
- **Calidad verificable en el código:** validación contra los XSD v2.5 del SII,
  test de conformidad XSD, `c14n.ts` propio sobre árbol DOM (no regex) [12],
  comparación byte a byte contra un `<DD>` de proveedor certificado, y un
  round-trip que decodifica el PDF417 y lo compara con el TED de origen [7].
- **Disciplina de repo:** cabeceras SPDX en todo archivo con un guardián en CI,
  `THIRD_PARTY_NOTICES.md` con la licencia de cada dependencia [13], `NOTICE`
  separando lo que es del SII [9], `TRADEMARKS.md` y DCO en vez de CLA [7].
- **Documentación:** README largo y honesto (incluye "lo que este motor NO
  hace"), `docs/COMO_CONTROLA_EL_SII.md` y `docs/DTE_CERT_APRENDIZAJES.md` [6][7].
- **Madurez:** 2,5 meses de vida y 0 issues abiertas [6]. El README afirma
  emisión en producción desde junio de 2026 con un contribuyente real; es una
  afirmación del autor, no verificable desde el repo [7]. El riesgo real no es
  la calidad sino la **continuidad** de un proyecto unipersonal.

### LibreDTE — maduro y completo, con costo de stack y de licencia

- **Tests:** 98 archivos PHPUnit con suites unit, functional e integration, más
  fixtures de libros y emisión masiva [15]. El repo tiene 507 archivos en `src/` [15].
- **Documentación:** sitio propio (`core.libredte.cl`), términos legales,
  PHPDocumentor configurado, WSDL del SII versionados y los XSD de todos los
  sobres (DTE, EnvioDTE, EnvioBOLETA, libros, AEC, cesiones, recibos) [15][18].
- **Cobertura funcional:** la más amplia de las tres — 12 tipos, 4 libros, RCV,
  RTC/AEC, intercambio con acuses, y representación gráfica con timbre PDF417 [15][20].
- **Riesgos:** PHP 8.5 (muy nuevo) y dependencias `derafu/*` en `dev-main`
  [19] hacen que el build no sea reproducible en el tiempo. Y la licencia [16][18],
  que es el factor decisivo.

## 6. Piezas reutilizables y condiciones legales

| Pieza | Repo | Licencia | Cómo incorporarla | Condición legal |
|---|---|---|---|---|
| Cesión electrónica AEC (`engine/aec.ts` + `intercambio.ts`) | ruraldte | Apache-2.0 | Portar a TS del proyecto, adaptada a nuestro modelo de documentos | Conservar `NOTICE`, marcar el archivo como modificado |
| Libro CV/IECV y libro de guías (`libro-iecv.ts`, `libro-guia.ts`) | ruraldte | Apache-2.0 | Portar los builders y comparar contra los XSD | Ídem |
| C14N inclusiva y XMLDSig (`c14n.ts`, `xml-signature.ts`) | ruraldte | Apache-2.0 | Usar como **oráculo de contraste** de `signer.ts`, no como reemplazo a ciegas | Ídem; si se copia, aviso de modificación |
| RCOF sin firma (`consumo-folios.ts`) | ruraldte | Apache-2.0 | Contrastar con `rcof.ts` (el nuestro firma; el de ellos separa builder y firma) | Ídem |
| Padrón de contribuyentes y folios (`sii-padron.ts`, `sii-folios.ts`) | ruraldte | Apache-2.0 | Referencia o adaptación si se automatiza la solicitud de CAF | Ídem |
| XSD y `openapi.yaml` del SII | ruraldte | **No Apache** (del SII) | No vendorizar: bajar con `scripts/fetch-xsd.sh` | Titularidad y condiciones del SII [9] |
| RCV del portal (`rcv/index.ts`, `rcv/csv-parser.ts`, `portal/index.ts`) | emisso | MIT | Adaptar si se implementa RCV; depende de Playwright + clave tributaria | Conservar aviso MIT |
| Esquemas Zod de documentos | emisso | MIT | Bajo valor: nuestros tipos son más ricos (guías, referencias, exenciones) | Conservar aviso MIT |
| Modelo de documentos, libros, RCV/RTC | LibreDTE | AGPL-3.0 + TdU | **Sólo lectura como referencia**; no copiar ni portar | Copiar obliga a liberar el backend completo |

Regla operativa que se desprende de la tabla: **código Apache de ruraldte se
puede adaptar con atribución; código AGPL de LibreDTE no se toca.** En términos
generales las ideas y los algoritmos no son objeto de copyright, pero la
expresión concreta —el código— sí, y "portar" archivo por archivo a otro
lenguaje es obra derivada.

## 7. Riesgos de integración

1. **Deno vs Node.** Los `.ts` de ruraldte usan especificadores `npm:`/`jsr:` y
   APIs `Deno.*` en varios módulos (`c14n.ts`, `factura-dte.ts`, `sii-folios.ts`,
   `xml-signature.ts`). Consumirlo desde Next.js exige transpilar o usar el build
   de JSR; no es un `import` directo.
2. **Artefacto JSR desactualizado.** 0.4.2 publicado contra 0.6.2 en el repo
   [14]. Entre medio: retiro de la fachada `provider/` (0.5.0), firma RSA-SHA1
   nativa (~19,6 ms → ~1,7 ms por firma, 0.6.0) y correcciones de parseo de
   estados del SII (0.6.1). Integrar por JSR hoy deja el motor sin esas mejoras.
3. **emisso no emite.** Adoptarlo como motor implicaría escribir el 100% del
   camino DTE: builder, TED, firma C14N, envío, estado y PDF.
4. **AGPL.** Cualquier copia de LibreDTE contamina el backend propietario.
5. **XSD del SII.** No vienen bajo Apache; si se redistribuyen, se hace sin
   licencia clara. Mantener el patrón de bajarlos desde el SII.
6. **PDF417: bwip-js vs zxing.** Nuestro `pdf417.ts` usa bwip-js con
   `binarytext: true`. ruraldte documenta que el *byte shift* de bwip-js rompe
   acentos aislados y por eso usa zxing-wasm con un test que decodifica el
   timbre y lo compara con el TED. **No tenemos test de round-trip del PDF417**:
   es el hueco más barato de cerrar y el más caro de descubrir en producción
   (el SII lee el código de barras, no el XML). Ya tenemos `@zxing/browser` en
   dependencias.
7. **ruraldte es estateless por diseño.** No asigna folios atómicamente, no
   persiste, no maneja multi-tenant ni reintentos. No reemplaza nuestra capa de
   DB/RLS: reemplazaría, en todo caso, la generación de XML.

## 8. Recomendación

1. **Mantener el motor propio.** Cubre los 7 tipos del catálogo propio, con
   folios atómicos, persistencia, RLS, auditoría, PDF y RCOF. Ninguno de los tres
   repos ofrece eso; ruraldte lo declara explícitamente fuera de alcance.
2. **Adoptar de ruraldte, con atribución Apache:** cesión AEC e intercambio
   (Ley 19.983), y los libros CV y de guías. Son las dos piezas grandes que el
   motor propio no tiene y que el negocio va a necesitar.
3. **Adoptar la práctica, no el código:** agregar un test de round-trip del
   PDF417 (decodificar el timbre y comparar con el TED firmado) y un test de
   conformidad XSD de los XML generados, como hace ruraldte.
4. **emisso queda como referencia de RCV/portal** (MIT, adaptación permitida).
   No se integra como motor ni se usa su firmador: firma sin C14N y su auth
   tiene un issue abierto contra el SII real.
5. **LibreDTE queda como referencia de lectura.** Su valor es mostrar cómo se
   modelan RCV/RTC y los libros; su licencia impide cualquier otra cosa.
6. **Gaps priorizados:** P1 test round-trip PDF417 + cesión AEC; P2 libros
   CV/guías; P3 RCV; P4 tipos 43/46/110/111/112 (sólo si aparece un cliente que
   los requiera).

## 9. Qué no se verificó

- No se ejecutaron tests, builds ni emisiones de ninguno de los tres repos.
- "Emite en producción desde junio de 2026" es afirmación del README de
  ruraldte, no un hecho verificable desde el repositorio.
- LibreDTE se revisó por enum de documentos, `composer.json`, árbol de archivos y
  template de representación; no se auditó archivo por archivo sus 507 fuentes.
- No se evaluó el canal REST de boletas contra el SII (prohibido por la
  restricción de la tarjeta: nada de ejecutar contra el SII).
- Los conteos de tests y líneas son estáticos y pueden variar con el próximo
  commit; los SHAs de la sección de método fijan la foto.

## Sources

[1] https://github.com/emisso-ai/emisso-sii — emisso-ai/emisso-sii (GitHub)
[2] https://github.com/emisso-ai/emisso-sii/blob/main/ROADMAP.md — emisso-sii ROADMAP
[3] https://github.com/emisso-ai/emisso-sii/blob/main/packages/engine/src/dte/index.ts — emisso engine dte/index.ts
[4] https://github.com/emisso-ai/emisso-sii/issues/35 — emisso issue #35 implementar buildDteXml
[5] https://github.com/emisso-ai/emisso-sii/issues/33 — emisso issue #33 authenticate no funciona
[6] https://github.com/happier-milo/ruraldte-engine — happier-milo/ruraldte-engine (GitHub)
[7] https://github.com/happier-milo/ruraldte-engine/blob/main/README.md — ruraldte README
[8] https://github.com/happier-milo/ruraldte-engine/blob/main/LICENSE — ruraldte LICENSE Apache-2.0
[9] https://github.com/happier-milo/ruraldte-engine/blob/main/NOTICE — ruraldte NOTICE (XSD del SII)
[10] https://github.com/happier-milo/ruraldte-engine/blob/main/engine/aec.ts — ruraldte engine/aec.ts (cesion)
[11] https://github.com/happier-milo/ruraldte-engine/blob/main/engine/libro-iecv.ts — ruraldte engine/libro-iecv.ts
[12] https://github.com/happier-milo/ruraldte-engine/blob/main/engine/xml-signature.ts — ruraldte engine/xml-signature.ts
[13] https://github.com/happier-milo/ruraldte-engine/blob/main/THIRD_PARTY_NOTICES.md — ruraldte THIRD_PARTY_NOTICES
[14] https://jsr.io/@ruraldte/engine — @ruraldte/engine en JSR (0.4.2)
[15] https://github.com/LibreDTE/libredte-lib-core — LibreDTE/libredte-lib-core (GitHub)
[16] https://github.com/LibreDTE/libredte-lib-core/blob/master/COPYING — LibreDTE COPYING AGPL-3.0
[17] https://github.com/LibreDTE/libredte-lib-core/blob/master/README.md — LibreDTE README (TdU)
[18] https://core.libredte.cl/legal — LibreDTE terminos de uso
[19] https://github.com/LibreDTE/libredte-lib-core/blob/master/composer.json — LibreDTE composer.json
[20] https://github.com/LibreDTE/libredte-lib-core/blob/master/src/Package/Billing/Component/Document/Enum/CodigoDocumento.php — LibreDTE CodigoDocumento (12 tipos)
[21] https://github.com/emisso-ai/emisso-sii/blob/main/packages/engine/tests/dte.test.ts — emisso dte.test.ts (assert Not implemented)
[22] https://github.com/emisso-ai/emisso-sii/blob/main/packages/engine/src/auth/xml-dsig.ts — emisso xml-dsig.ts (sin C14N)
[23] https://github.com/happier-milo/ruraldte-engine/blob/main/CHANGELOG.md — ruraldte CHANGELOG
[24] https://github.com/happier-milo/ruraldte-engine/blob/main/engine/consumo-folios.ts — ruraldte consumo-folios.ts (RCOF)
