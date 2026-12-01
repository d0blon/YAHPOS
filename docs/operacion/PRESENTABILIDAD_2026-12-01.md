# Presentabilidad documental — README, `.env.example` e índice de docs

- **Tarea:** `t_0e4aa70f` (board `yahpos`, perfil `docs`)
- **Fecha:** 2026-12-01
- **Rama:** `backend/t_c409b21f` (árbol compartido con WIP de otras tareas)
- **Alcance:** documentación y plantilla de entorno. **No se tocó** `src/`, migraciones, CI ni
  contratos de variables. **No se hizo deploy.**
- **Commit:** ninguno (regla del dueño: no commitear sin autorización).

> **Actualización 2026-12-01 (`t_2bedfe58`, perfil `backend`):** los hallazgos 1 y 2 de §3 se
> resolvieron en código (`src/lib/env.ts`, `scripts/lib/env-schema.mjs` y tests). Este informe se
> conserva como registro de la revisión documental; las secciones afectadas quedan anotadas abajo.

---

## 1. Qué cambió

| Archivo | Antes | Ahora | Por qué |
|---|---|---|---|
| `README.md` | 220 líneas: qué es, stack, arquitectura, inicio rápido, variables, convención. Sin requisitos, sin scripts, sin tests, sin estructura de carpetas, sin deploy. Tabla de "Documentación" rota (encabezado sin filas). | 399 líneas: se agregaron **Requisitos**, tabla completa de **Scripts** (todas las entradas de `package.json`), **Correr los tests y gates de CI**, **Estructura del repositorio** y **Deploy** (orden de 5 pasos + comandos reales). Se corrigió la tabla rota, se actualizó el stack (React 19, Google OAuth, Upstash, Jest 30) y se agregaron al bloque de entorno las recomendadas de producción, incluida `NEXT_PUBLIC_ALLOW_INDEX`. | Que cualquiera pueda clonar, arrancar, testear y desplegar sin adivinar. |
| `.env.example` | 219 líneas. Faltaban 4 variables que el código lee (`NEXT_PUBLIC_ALLOW_INDEX`, `AI_ENABLED`, `SII_HTTP_TIMEOUT_MS`, `SKIP_ENV_VALIDATION`) y `NEXT_PUBLIC_ROOT_ORIGIN` no advertía que `localhost` es solo local. El placeholder de OpenAI venía de una redacción previa. | 254 líneas. Se documentaron las 4 variables, se agregó la advertencia de producción en `NEXT_PUBLIC_ROOT_ORIGIN`, se aclaró que `SII_TIMEOUT_MS` y `SII_HTTP_TIMEOUT_MS` son variables **distintas**, se documentó `AI_ENABLED` como interruptor real, y se explicó en el encabezado qué forma debe tener un placeholder nuevo (patrones + denylist). Se conservó `SII_ENCRYPTION_KEY=change-me-32-char-aes-key-123456` (32 chars, detectada como placeholder). | Que la plantilla sea el contrato completo y que copiarla en producción no pase el gate por accidente. |
| `docs/README.md` | 241 líneas. No indexaba `diseno/`, `integraciones/`, `propuestas/`, `seguridad/`, `operacion/futuro/`, `operacion/r2/`, las auditorías del 2026-12-01 ni ~20 documentos de `arquitectura/`, `planes/`, `guias/` y `operacion/`. | 338 líneas. Índice completo: **todas** las `.md` del árbol aparecen (verificado por script). Se agregaron las 4 carpetas que faltaban, los dos subdirectorios de `operacion/` y dos reglas nuevas ("todo documento nuevo entra en este índice", "propuesta ≠ decisión"). | Que la documentación se pueda navegar sin `find`. |
| `docs/env.md` | El ejemplo de `SII_ENCRYPTION_KEY` era el hex secuencial (hoy en denylist) y el bloque de CI estaba desactualizado (valores que ya no existen en `ci.yml`). Faltaban las mismas 4 variables. | Se corrigió el ejemplo a `change-me…`, el bloque CI ahora replica los valores reales de `.github/workflows/ci.yml`, se agregaron las 4 variables al inventario (§2) y se documentó la deuda en §5. | El inventario es la referencia: no puede citar valores prohibidos ni un CI que no existe. |
| `docs/operacion/DEPLOY.md` | Traía un WIP previo de otro worker (169 líneas). Además: conteo de migraciones viejo (48 / 001→049), CD "(este cambio)", y §4.2 sin las variables de Google, `ALLOW_INDEX`, `AI_ENABLED`, `SII_HTTP_TIMEOUT_MS` ni `SKIP_ENV_VALIDATION`. | Se corrigió a **50 archivos, 001→051** (re-medido), se agregaron las filas faltantes a §4.2, un párrafo específico sobre `NEXT_PUBLIC_ALLOW_INDEX` (la única variable que cambia el resultado de negocio y que entonces ninguna capa validaba; hoy el contrato ya la cubre con AVISO) y una nota de re-medición en §9 para no falsear la corrida histórica. | El runbook de deploy es la fuente única: si omite una variable que rompe el lanzamiento, no sirve. |

**Delta real de esta tarea:** `git diff` contra HEAD en los 5 archivos da **+607/−98**. De eso,
≈ +166/−21 ya estaban en el árbol antes de empezar (WIP de otras tareas: +17 en `README.md`, +1 en
`docs/README.md`, +147 en `DEPLOY.md` y el cambio de una línea en `.env.example`). Aporte propio:
**≈ +441/−77**, más este informe (81 líneas, sin trackear).

---

## 2. Verificación ejecutada (evidencia real)

| Comprobación | Comando | Resultado |
|---|---|---|
| La plantilla conserva los bloqueos a propósito | `node scripts/check-env.mjs --target production --file .env.example` | **FAIL** exit 1, y `SII_ENCRYPTION_KEY` aparece como `PLACE` ("valor de ejemplo/placeholder"). Es el comportamiento buscado: un deploy que copie el ejemplo no pasa. |
| El gate local sigue funcionando | `node scripts/check-env.mjs --target local --file .env.example` | **FAIL** exit 1: solo `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` como placeholders bloqueantes. Sin errores de parseo ni variables desconocidas. |
| Ninguna variable del gate quedó fuera de la plantilla | `for v in $(schema); do grep -qE "^#? ?$v=" .env.example; [ $? -ne 0 ] && echo AUSENTE; done` | **0 ausentes** (35 variables del esquema). |
| Las 4 variables nuevas existen de verdad en el código | `grep -rn "process.env.X" src` | `NEXT_PUBLIC_ALLOW_INDEX` → `src/app/layout.tsx:33`; `AI_ENABLED` → `src/lib/ai/openai.ts:33`; `SII_HTTP_TIMEOUT_MS` → `src/lib/sii/envio.ts:135`; `SKIP_ENV_VALIDATION` → `src/lib/env.ts:687` |
| El índice no omite ningún documento | `for f in $(find docs -name '*.md'); do grep -qF $(basename $f) docs/README.md; [ $? -ne 0 ] && echo MISSING; done` | **0 faltantes** |
| Ningún link relativo roto en los 5 archivos | chequeo de los enlaces markdown resueltos contra el filesystem | **0 roto** |
| Todo comando citado existe en `package.json` | `grep -o "npm run X" README.md` vs `scripts` | **0 inexistente**; y las **25** entradas de `package.json` quedaron documentadas |
| Conteo de migraciones | `ls supabase/migrations` | **50 archivos, 001→051**, hueco `016` confirmado (ausente) → el dato viejo de `DEPLOY.md` era falso |
| Markdown sano | conteo de cercas ``` por archivo | par en los 4 (24 / 4 / 6 / 18) |

No verificado: el render real en GitHub (no hay preview), ni `npm run build`/Jest (esta tarea no
tocó código y el árbol está compartido con WIP ajeno).

---

## 3. Hallazgos que exceden documentación (derivados)

1. **`NEXT_PUBLIC_ALLOW_INDEX` no estaba en el contrato.** Ausente ⇒ todo el sitio se servía con
   `noindex,follow` (`src/app/layout.tsx:33`). Ni `ENV_SPEC` ni el gate la conocían, así que un
   deploy de producción pasaba verde y el sitio quedaba invisible para Google. Documentada en
   `.env.example`, `docs/env.md` §2/§5 y `DEPLOY.md` §4.2. **Resuelto en `t_2bedfe58`** (backend):
   está en `ENV_SPEC` y en el gate como *optional*, con `warnWhenAbsent: ['production']` — el gate
   imprime `AVISO` si falta y **no bloquea**; un valor distinto de `true`/`false` sí bloquea.
2. **`AI_ENABLED` y `SII_HTTP_TIMEOUT_MS` tampoco estaban en el contrato.** La primera desactiva
   por completo las llamadas a OpenAI (default: apagado); la segunda es un timeout paralelo a
   `SII_TIMEOUT_MS`, con nombre distinto y sin fallback entre ambos. Documentadas; **resueltas en
   `t_2bedfe58`**: ambas son *optional* en los tres entornos; `SII_HTTP_TIMEOUT_MS` tiene formato
   entero y bloquea si no es numérico, `AI_ENABLED` queda libre (sin formato ni aviso). Unificarlas
   en una sola variable sigue pendiente de decisión del dueño: no se renombró nada.
3. **Deriva CI ↔ docs ya corregida:** los dummies de `.github/workflows/ci.yml` se habían
   actualizado (incluido `ci-stub-sii-key-…` denylisteado) y `docs/env.md` seguía mostrando los
   viejos, con el hex secuencial como ejemplo.

Ninguno de estos cambios se aplicó: esta tarjeta no toca código.

---

## 4. Lo que **no** se tocó

- `src/**`, `supabase/migrations/**`, `.github/workflows/**`, `scripts/lib/env-schema.mjs`.
- `AGENTS.md`, `BITACORA.md`, `TASK_HANDOFF.md`, `REGISTRO_BUGS.md`, `reportes/**`.
- El contrato de variables (nombres, requisitos, formatos): solo se agregaron valores de ejemplo y
  comentarios.
- El texto del socio en `REGISTRO_BUGS.md`.

---

## 5. Pendientes sugeridos (para el dueño / otras tarjetas)

1. ~~Backend: incorporar `NEXT_PUBLIC_ALLOW_INDEX`, `AI_ENABLED` y `SII_HTTP_TIMEOUT_MS` a
   `ENV_SPEC` y al gate (una sola tarjeta).~~ **Hecho en `t_2bedfe58`** (misma fecha): las tres
   están en el contrato, con tests en `src/__tests__/unit/env.test.ts` y
   `scripts/lib/__tests__/env-schema.test.mjs`, más el guard de paridad `env-parity.test.mjs`.
2. Infra: definir `NEXT_PUBLIC_ALLOW_INDEX=true` en Production/Build **el día del lanzamiento** y
   confirmar con `curl -s https://<dominio> | grep robots`.
3. Docs (cuando se autorice): actualizar `BITACORA.md` con la entrada de esta tarea.
