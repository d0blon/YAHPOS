# MVP — Editor 2D de planos de sala de ventas: contrato técnico

> **Estado: PROPUESTA.** Este documento **no** crea tablas, **no** instala dependencias, **no** toca código de
> producción y **no** se aplica en ningún entorno. El dueño ratifica las decisiones de §9; las de §10 son decisiones
> técnicas del arquitecto que las tarjetas hijas deben respetar sin reinterpretar.

| Campo | Valor |
|---|---|
| Tarjeta | `t_512b3341` — Especificar contrato JSONB y decisiones del editor 2D |
| Documento base | `docs/operacion/futuro/floor-plan-2d-review.md` (186 líneas, 2026-12-01) |
| Fecha | 2026-12-01 |
| Base de código verificada | HEAD `1e82edb` (rama `sii/t_280f75c0`); árbol de trabajo con cambios de otras tarjetas |
| Alcance | Especificación y contrato. **No implementa.** |
| Audiencia | Dueño, backend, frontend, QA |
| Consumidores | `t_479f0a46` (migración+RLS), `t_af81bd1e` (geometría), `t_3f04967a` (editor), `t_a936873e` (persistencia), `t_52e75b29` (QA) |

**Regla de lectura.** "Medido" = verificado en este repo, con cita `archivo:línea`. "Verificado" = consultado en el
registro npm el 2026-12-01. "Propuesto" = decisión de este documento que todavía no existe en código. Nada de lo aquí
escrito se aplicó en ningún entorno.

**Cómo consumirlo.** Lo normativo es §2–§6 y §10. Si una tarjeta necesita un dato que no está acá, **se detiene y lo
reporta**; no se inventa una columna, un campo del layout ni una política RLS. Lo de §9 está pendiente de firma del
dueño y tiene un default propuesto para que solo tenga que confirmar.

---

## 0. Resumen ejecutivo

1. Se especifica un **contrato de layout JSONB en centímetros enteros** (`version: 1`) con `room` + `fixtures`
   tipados, sin píxeles en ninguna capa persistida. El píxel existe solo en el render (§2.5, §6.5).
2. Se fija el modelo `store_floor_plans` con `store_id` + `branch_id` **obligatorios**, FK compuesta a la sucursal,
   un índice único parcial que garantiza **un solo plano publicado por sucursal**, versión optimista y auditoría (§3).
3. La RLS reutiliza los helpers que ya existen: `public.get_store_id()` (`025:10-18`) y
   `public.has_store_role(text[])` (`043:78-92`). No se inventa un helper nuevo (§4).
4. Lectura: todo el staff de la tienda activa. Escritura: **`owner`/`admin`** (decisión del dueño D-02, 2026-12-01;
   `manager`, `cashier` y `warehouse` solo leen). Es una matriz **más estricta** que `MANAGEMENT_ROLES` de
   `src/lib/api-utils.ts:10`: la feature declara su propia constante `FLOOR_PLAN_WRITE_ROLES` (§4.5, §4.8).
5. La API es la única puerta de escritura: `withAuth({ roles })` + `parseBody()` + zod en servidor
   (`src/lib/api-utils.ts:41-68`, `src/lib/validations/http.ts:20-35`). El cliente Supabase directo del navegador no
   escribe layouts (§5).
6. El editor es `react-konva` + `zustand`, cargado con `next/dynamic` y `ssr: false` desde un componente cliente
   (`'use client'`), porque Next 16 no permite `ssr: false` en Server Components (§6).
7. Se resuelven **8 contradicciones** entre el doc de revisión, las tarjetas hijas y el repo real (§11). La más
   importante: **rotar 90° no intercambia `ancho_cm`/`alto_cm`**; el intercambio ocurre al calcular el AABB.
8. Tests: **Jest**, no Vitest. `package.json:13` define `"test": "jest"`, no hay `vitest` en dependencias y
   `jest.config.ts` ya cubre `src/**/*.test.ts(x)` (§6.9, §11 C-05).
9. Nada se aplica: el DDL/RLS/RPC de este documento se probó en un PostgreSQL 18 embebido (24/24) y el contrato con
   el zod del repo (10/10). La migración real `057_store_floor_plans.sql` y su rollback ya existen en
   `supabase/migrations` y `supabase/rollbacks`, con lab propio 93/93 (`supabase/verify/057/run_local.mjs`); **no se
   aplicaron** a ningún entorno. Deploy y migraciones en vivo requieren autorización explícita del dueño (§3.9, §14).
10. Las 6 decisiones abiertas fueron **respondidas por el dueño el 2026-12-01**; el acta está en §9 y las respuestas ya
    están aplicadas en el contrato, el DDL y el código de esta rama.

---

## 1. Alcance

### 1.1 Lo que entra en el MVP

| # | Capacidad | Criterio de aceptación |
|---|---|---|
| 1 | Plano por sucursal | `branch_id NOT NULL`; un plano pertenece a exactamente una sucursal de la tienda |
| 2 | Layout en cm | Todo número persistido es entero en cm; cero px en DB y en el estado |
| 3 | Grilla + snap | Grilla de 10 cm, snap half-up al soltar; mínimo 10 cm por dimensión |
| 4 | Mover / rotar 90° / redimensionar | 8 handles, rotación 0/90/180/270, esquina opuesta fija en resize |
| 5 | Colisión y límites | El editor marca en rojo; no se puede publicar un plano con solapes o fixtures fuera del local |
| 6 | Guardar / cargar | Round-trip exacto del JSON; 409 visible si otra pestaña guardó antes |
| 7 | Publicar | Un solo plano publicado por sucursal, cambio atómico |
| 8 | Exportar PNG | `stage.toDataURL({ pixelRatio: 2 })`, sin grilla ni selección |
| 9 | Ver sin editar | Roles sin permiso ven el plano en modo lectura |
| 10 | Exportar PDF (Fase B, D-05) | 1 página A4 horizontal, o A3 horizontal si en A4 queda peor que 1:100; sin grilla ni selección; nombre `plano-{slugSucursal}-{YYYYMMDD}.pdf`; metadatos con sucursal, plano y fecha; **disponible también en solo lectura** (§6.6bis) |

### 1.2 Fuera de alcance explícito

- **3D** y cualquier render no cenital.
- **Planograma frontal** (productos por bandeja), aunque `metadata` deje espacio para Fase C.
- **Auditoría por cámara / IA / YOLO**. Es un módulo separado, con otra fuente de datos.
- **Colaboración en vivo** (websockets, cursores, locking multi-usuario).
- **Undo/redo, multiselección, duplicar, bloquear desde UI**: Fase B del doc base (`floor-plan-2d-review.md:142-148`).
- **Muros, puertas, columnas y salas no rectangulares**: el MVP modela un rectángulo (`room`) y 6 tipos de fixture.
- **Importar imagen/PDF de fondo** y **calibración**: Fase B (§9 D-04).
- **Exportar SVG**: Fase B/C. El **PDF** sí entra en el MVP (D-05, §6.6bis).
- **Plantillas por rubro**: Fase B (§9 D-06).
- **Vincular fixture a categoría/productos, mapa de calor, ventas por góndola**: Fase C.
- **Historial de revisiones inmutable**: futuro; en MVP hay contador de versión, no snapshots (§3.10).

---

## 2. Contrato del layout JSONB (canónico)

### 2.1 Unidades y sistema de coordenadas

- **Unidad única: centímetros enteros.** No se persisten floats, no se persisten píxeles.
- Origen `(0, 0)` = esquina **superior izquierda** del local. `x` crece hacia la derecha, `y` crece hacia abajo.
- `room.ancho_cm` es el eje X; `room.alto_cm` es el eje Y.
- `x_cm`, `y_cm` son la esquina superior izquierda del **AABB del fixture ya rotado** (la caja visual que el usuario
  ve y arrastra). Esta es una decisión explícita que **corrige** el doc base (§11 C-02).
- `ancho_cm`, `alto_cm` son las dimensiones del fixture **en su marco local, sin rotación**.
- La rotación es sobre el **centro del AABB** y solo puede ser 0/90/180/270.

```
Local (room)
(0,0) ─────────────────────────────► x   ancho_cm
  │   ┌──────────────────┐
  │   │ fixture (AABB)   │  alto_cm
  │   └──────────────────┘
  ▼
  y
```

### 2.2 Forma canónica

```json
{
  "version": 1,
  "room": { "ancho_cm": 1200, "alto_cm": 800 },
  "fixtures": [
    {
      "id": "6f1c2a9e-3b7d-4c5a-9e21-8d4f0b6a1c33",
      "tipo": "gondola",
      "x_cm": 120,
      "y_cm": 140,
      "ancho_cm": 400,
      "alto_cm": 90,
      "rotacion_deg": 0,
      "z_index": 0,
      "metadata": { "codigo": "G-01", "etiqueta": "Góndola central 1" }
    }
  ]
}
```

Reglas de forma:

- Objeto raíz **cerrado**: solo `version`, `room`, `fixtures`. Cualquier otra clave se rechaza (`.strict()`).
- `version` es un **literal 1** y describe el esquema del layout, no la revisión del plano (§3.6).
- `fixtures` es un array; puede estar vacío; máximo 300 elementos.
- `id` es UUID v4 y **único dentro del layout** (se valida en zod).
- `z_index` es entero `0..9999`; desempata el orden de render, no la colisión.
- `metadata` es un objeto libre, con claves reservadas documentadas en §2.8, y máximo 2048 bytes serializados.

### 2.3 Ejemplo real con 3 fixtures (válido)

Local de 12 × 8 m (1200 × 800 cm), minimarket:

```json
{
  "version": 1,
  "room": { "ancho_cm": 1200, "alto_cm": 800 },
  "fixtures": [
    {
      "id": "6f1c2a9e-3b7d-4c5a-9e21-8d4f0b6a1c33",
      "tipo": "gondola",
      "x_cm": 120,
      "y_cm": 140,
      "ancho_cm": 400,
      "alto_cm": 90,
      "rotacion_deg": 0,
      "z_index": 0,
      "metadata": { "codigo": "G-01", "etiqueta": "Góndola central 1" }
    },
    {
      "id": "b2e8d4f1-7a3c-4e9b-8c15-2f6a9d0e4b77",
      "tipo": "refrigerador",
      "x_cm": 980,
      "y_cm": 120,
      "ancho_cm": 90,
      "alto_cm": 220,
      "rotacion_deg": 0,
      "z_index": 1,
      "metadata": { "codigo": "R-01", "etiqueta": "Visicooler bebidas" }
    },
    {
      "id": "c9a4e6b2-1f8d-4b3a-a7c6-5e0d2b9f8a11",
      "tipo": "caja",
      "x_cm": 120,
      "y_cm": 660,
      "ancho_cm": 100,
      "alto_cm": 180,
      "rotacion_deg": 90,
      "z_index": 2,
      "metadata": { "codigo": "C-01", "etiqueta": "Caja 1" }
    }
  ]
}
```

AABB resultante (lo que el validador y el render deben calcular):

| Fixture | AABB `W×H` (cm) | Esquina `(x, y)` | Borde derecho | Borde inferior | Dentro de 1200×800 |
|---|---|---|---|---|---|
| G-01 góndola | 400 × 90 | (120, 140) | 520 | 230 | sí |
| R-01 refrigerador | 90 × 220 | (980, 120) | 1070 | 340 | sí |
| C-01 caja (rot 90°) | **180 × 100** | (120, 660) | 300 | 760 | sí |

La caja demuestra la regla: con `rotacion_deg: 90` y `ancho_cm: 100`, `alto_cm: 180`, el AABB mide 180 de ancho ×
100 de alto. **No** se guarda 180×100: eso sería hornear la rotación y duplicarla en el render (§11 C-03).

Plano vacío válido (es el `DEFAULT` de la columna, §3.5):

```json
{ "version": 1, "room": { "ancho_cm": 1000, "alto_cm": 1000 }, "fixtures": [] }
```

### 2.4 Campos

| Campo | Tipo | Obligatorio | Rango / regla | Default |
|---|---|---|---|---|
| `version` | literal numérico | sí | exactamente `1` | — |
| `room.ancho_cm` | entero | sí | 100–10 000 cm | 1000 |
| `room.alto_cm` | entero | sí | 100–10 000 cm | 1000 |
| `fixtures[].id` | UUID string | sí | v4, único en el layout | generado al crear |
| `fixtures[].tipo` | enum | sí | `gondola\|refrigerador\|caja\|estante\|isla\|otro` | — |
| `fixtures[].x_cm` | entero | sí | 0–10 000; `x + W` ≤ `room.ancho_cm` | 0 |
| `fixtures[].y_cm` | entero | sí | 0–10 000; `y + H` ≤ `room.alto_cm` | 0 |
| `fixtures[].ancho_cm` | entero | sí | 10–10 000 cm | según tipo (§2.7) |
| `fixtures[].alto_cm` | entero | sí | 10–10 000 cm | según tipo (§2.7) |
| `fixtures[].rotacion_deg` | entero | sí | `0\|90\|180\|270` | 0 |
| `fixtures[].z_index` | entero | sí | 0–9999 | `max(z_index)+1` |
| `fixtures[].metadata` | objeto JSON | sí en el layout guardado; si falta al entrar, zod aplica `{}` | ≤ 2048 bytes; claves reservadas §2.8 | `{}` |

Los "default" de esta tabla son los valores que aplica el **editor** al crear un plano o un fixture; el contrato zod
solo aplica default a `metadata` (`{}`). Un payload con `room` ausente, o con un fixture sin `ancho_cm`, se rechaza:
no se completa solo. Los 1000 cm de `room` vienen del `DEFAULT` de la fila (§3.1) y del editor al crear un plano nuevo,
no de zod.

### 2.5 Reglas numéricas: mínimos, grilla y redondeo

| Regla | Valor | Dónde se aplica |
|---|---|---|
| Mínimo de fixture | **10 cm** por dimensión | zod (400) y editor (no deja soltar) |
| Mínimo de local | 100 cm por dimensión | zod (400) |
| Máximo de local | 10 000 cm por dimensión | zod (400) |
| Grilla por defecto | **10 cm** | snap de arrastre y resize |
| Redondeo al persistir | entero, `Math.round` (0.5 → 1) | toda escritura |
| Tolerancia de colisión | 1 cm | `collides()` |
| Tocar borde con borde | **no** es colisión | `collides()` |

Definiciones ejecutables:

```ts
export const GRID_CM = 10          // grilla fija del MVP; no se persiste
export const MIN_FIXTURE_CM = 10
export const MIN_ROOM_CM = 100
export const MAX_ROOM_CM = 10_000
export const MAX_FIXTURES = 300
export const MAX_METADATA_BYTES = 2_048

export const snapToGrid = (cm: number, grid = GRID_CM) => Math.round(cm / grid) * grid
export const roundCm = (cm: number) => Math.round(cm)
```

- El snap se aplica **al soltar** (arrastre y resize). Mientras se arrastra se muestra la posición cruda.
- `rotate90` **no** aplica snap: conserva el centro y redondea a cm entero. Si después se arrastra, el snap vuelve a
  10 cm. Esto evita que rotar cerca de una pared empuje el fixture 5 cm sin que el usuario lo pida.
- Los valores del contrato siempre son múltiplos de 1 cm; el snap de 10 cm es una ayuda de edición, no una restricción
  de almacenamiento. Un fixture puede quedar en `x_cm: 125` si el usuario lo necesita.

### 2.6 Rotación y AABB (la regla que evita el bug clásico)

```
W = rotacion_deg ∈ {90, 270} ? alto_cm : ancho_cm
H = rotacion_deg ∈ {90, 270} ? ancho_cm : alto_cm
```

- Rotar **no** cambia `ancho_cm` ni `alto_cm`. Cambia `rotacion_deg` y recalcula `x_cm`/`y_cm` para que el **centro
  del AABB no se mueva**:

```
cx = x + W/2 ; cy = y + H/2
x' = round(cx - H/2)      // el nuevo ancho efectivo es H
y' = round(cy - W/2)      // el nuevo alto efectivo es W
rot' = (rot + 90) % 360
```

- Secuencia 0 → 90 → 180 → 270 → 0: el AABB vuelve exactamente al estado inicial porque cada paso conserva el centro
  y las dimensiones locales. Es el test obligatorio de `t_af81bd1e`.
- La colisión usa el AABB efectivo, nunca `ancho_cm`/`alto_cm` crudos.
- El resize opera sobre los 8 handles del AABB: se modifica el borde que se arrastra, se mantiene fija la esquina
  opuesta, se respeta el mínimo de 10 cm y se vuelve a derivar el par local: para 0/180, `ancho_cm += ΔW`; para
  90/270, `alto_cm += ΔW` (y simétrico en el otro eje).
- `x_cm`/`y_cm` nunca pueden quedar negativos ni hacer que el AABB salga del local; `clampToRoom()` es la última
  barrera y el servidor la revalida (422).

### 2.7 Catálogo de tipos

| `tipo` | Default `ancho × alto` (cm) | Color de render | Uso |
|---|---|---|---|
| `gondola` | 200 × 90 | ámbar | Góndola central o mural de productos secos |
| `refrigerador` | 90 × 220 | celeste | Visicooler / congeladora vertical |
| `caja` | 180 × 100 | violeta | Mesón de caja |
| `estante` | 100 × 40 | ámbar claro | Estantería baja / punta de góndola |
| `isla` | 150 × 150 | turquesa | Congeladora isla / exhibidor central |
| `otro` | 100 × 100 | gris | Comodín; `metadata.etiqueta` es obligatoria en la UI |

Los colores son los del doc base (`floor-plan-2d-review.md:130`) y se implementan con tokens de `globals.css`
(Tailwind v4, §6.7), no con hex sueltos en componentes.

### 2.8 `metadata`: claves reservadas

`metadata` existe para no bloquear Fase C, pero el MVP solo lee estas claves:

| Clave | Tipo | Límite | Uso |
|---|---|---|---|
| `codigo` | string | 40 | Identificador visible (G-01, R-01) |
| `etiqueta` | string | 60 | Nombre mostrado en el canvas |
| `bloqueado` | boolean | — | Solo UI; no impide guardar |
| `categoria_id` | UUID string | — | Reservado Fase C; no se valida contra `categories` |
| `bandejas` | entero | 0–50 | Reservado planograma frontal; no se usa en MVP |

Cualquier otra clave se acepta y se preserva (round-trip sin pérdida). El tamaño total de `metadata` por fixture no
puede superar 2048 bytes; el exceso se rechaza con 400 y no se recorta en silencio.

### 2.9 Esquema zod (contrato validable)

Vive en `src/lib/floorplan/types.ts` (dueño: `t_af81bd1e`) y es la **única** definición del contrato. El servidor y el
cliente importan el mismo esquema; no hay copia en `validations/`.

```ts
import { z } from 'zod'

export const FIXTURE_TYPES = ['gondola', 'refrigerador', 'caja', 'estante', 'isla', 'otro'] as const
export type FixtureType = (typeof FIXTURE_TYPES)[number]

export const ROTATIONS = [0, 90, 180, 270] as const
export type Rotation = (typeof ROTATIONS)[number]

export const GRID_CM = 10
export const MIN_FIXTURE_CM = 10
export const MIN_ROOM_CM = 100
export const MAX_ROOM_CM = 10_000
export const MAX_FIXTURES = 300
export const MAX_METADATA_BYTES = 2_048

const cm = (min: number, max = MAX_ROOM_CM) =>
  z.number().int('Debe ser un entero en centímetros').min(min).max(max)

export const rotationSchema = z.union([
  z.literal(0),
  z.literal(90),
  z.literal(180),
  z.literal(270),
])

export const roomSchema = z.object({
  ancho_cm: cm(MIN_ROOM_CM),
  alto_cm: cm(MIN_ROOM_CM),
}).strict()

export const fixtureSchema = z.object({
  id: z.string().uuid(),
  tipo: z.enum(FIXTURE_TYPES),
  x_cm: cm(0),
  y_cm: cm(0),
  ancho_cm: cm(MIN_FIXTURE_CM),
  alto_cm: cm(MIN_FIXTURE_CM),
  rotacion_deg: rotationSchema,
  z_index: z.number().int().min(0).max(9_999),
  metadata: z.record(z.string(), z.unknown()).default({}),
}).strict()

export type Fixture = z.infer<typeof fixtureSchema>

export function effectiveSize(f: Pick<Fixture, 'ancho_cm' | 'alto_cm' | 'rotacion_deg'>) {
  const swap = f.rotacion_deg === 90 || f.rotacion_deg === 270
  return { w: swap ? f.alto_cm : f.ancho_cm, h: swap ? f.ancho_cm : f.alto_cm }
}

export function aabb(f: Fixture) {
  const { w, h } = effectiveSize(f)
  return { x: f.x_cm, y: f.y_cm, w, h }
}

export const layoutSchema = z.object({
  version: z.literal(1),
  room: roomSchema,
  fixtures: z.array(fixtureSchema).max(MAX_FIXTURES),
}).strict().superRefine((layout, ctx) => {
  const ids = new Set<string>()
  layout.fixtures.forEach((f, i) => {
    if (ids.has(f.id)) {
      ctx.addIssue({ code: 'custom', path: ['fixtures', i, 'id'], message: 'id duplicado en el layout' })
    }
    ids.add(f.id)

    if (JSON.stringify(f.metadata).length > MAX_METADATA_BYTES) {
      ctx.addIssue({
        code: 'custom',
        path: ['fixtures', i, 'metadata'],
        message: `metadata supera ${MAX_METADATA_BYTES} bytes`,
      })
    }
  })
})

export type Layout = z.infer<typeof layoutSchema>
```

Lo que zod **no** valida por diseño (y se valida aparte, §5.5):

- Que el AABB quede dentro del local (`checkGeometry` → 422).
- Que no haya solapes (`findCollisions` → solo obligatorio al publicar → 422).

Separar esas dos cosas es deliberado: un borrador a medio editar puede solaparse y debe poder guardarse; lo que no
puede es publicarse.

### 2.10 Versionado del esquema

- `version: 1` es el **contrato**. Un lector que no conozca una versión futura debe **rechazar** (422/400), nunca
  interpretar a ciegas.
- Cambios incompatibles (renombrar campos, cambiar semántica de `x_cm`) suben a `version: 2` y requieren migración de
  datos + doble lector durante una ventana. Cambios compatibles (nueva clave opcional en `metadata`) **no** suben la
  versión.
- La DB guarda `layout.version` como backstop (`layout->>'version' = '1'`, §3.5); el código no confía en el backstop.

### 2.11 Qué **no** se guarda en el layout

| Dato | Dónde vive | Por qué no en `layout` |
|---|---|---|
| `store_id`, `branch_id`, `name`, `status` | columnas de la tabla | Se consultan y filtran sin deserializar el JSON |
| `version` de revisión | columna `version` | Control de concurrencia y orden |
| zoom, pan, grilla, selección, `dirty` | estado zustand | Es estado de sesión, no del plano |
| píxeles, escala, tamaño del canvas | render | Depende del dispositivo; persistirlo rompe el round-trip |
| productos por bandeja | Fase C | Otro modelo (planograma), otra tabla |

Duplicar `room.ancho_cm` en una columna `width_cm` crearía dos fuentes de verdad y drift silencioso; por eso **no se
crean** `width_cm`, `depth_cm` ni `grid_cm` (§11 C-06).

---

## 3. Modelo de datos: `store_floor_plans`

### 3.1 DDL propuesto (para la migración, **no aplicar todavía**)

```sql
-- 053_store_floor_plans.sql (número tentativo; ver §3.9 y ADR-003)
begin;

-- 0. Preflight fail-closed (patrón de 043:42-54)
do $pre$
begin
  if to_regclass('public.stores') is null or to_regclass('public.branches') is null then
    raise exception '053 PREFLIGHT: faltan public.stores/public.branches (ver P0-6)';
  end if;
  if to_regprocedure('public.get_store_id()') is null
     or to_regprocedure('public.has_store_role(text[])') is null then
    raise exception '053 PREFLIGHT: faltan helpers de 025/043';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    raise exception '053 PREFLIGHT: falta el rol authenticated (entorno Supabase)';
  end if;
end
$pre$;

-- 1. FK compuesta: una sucursal solo puede tener planos de su propia tienda
do $branch_uk$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.branches'::regclass
       and conname = 'branches_id_store_id_key'
  ) then
    alter table public.branches
      add constraint branches_id_store_id_key unique (id, store_id);
  end if;
end
$branch_uk$;

-- 2. Tabla
create table if not exists public.store_floor_plans (
  id            uuid primary key default gen_random_uuid(),
  store_id      uuid not null references public.stores(id) on delete cascade,
  branch_id     uuid not null,
  name          text not null default 'Plano principal',
  layout        jsonb not null default
    '{"version":1,"room":{"ancho_cm":1000,"alto_cm":1000},"fixtures":[]}'::jsonb,
  status        text not null default 'draft',
  version       integer not null default 1,
  created_by    uuid references auth.users(id) on delete set null,
  updated_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  published_at  timestamptz,
  published_by  uuid references auth.users(id) on delete set null,

  constraint store_floor_plans_branch_fk
    foreign key (branch_id, store_id)
    references public.branches (id, store_id) on delete cascade,

  constraint store_floor_plans_name_len
    check (char_length(name) between 1 and 80),

  constraint store_floor_plans_status_chk
    check (status in ('draft', 'published')),

  constraint store_floor_plans_version_chk
    check (version > 0),

  constraint store_floor_plans_publish_consistency
    check ((status = 'published') = (published_at is not null)),

  constraint store_floor_plans_layout_shape
    check (
      jsonb_typeof(layout) = 'object'
      and layout ? 'version'
      and layout ? 'room'
      and layout ? 'fixtures'
      and (layout->>'version') = '1'
      and jsonb_typeof(layout->'room') = 'object'
      and jsonb_typeof(layout->'fixtures') = 'array'
      and case
            when jsonb_typeof(layout->'fixtures') = 'array'
              then jsonb_array_length(layout->'fixtures') <= 300
            else true
          end
      and octet_length(layout::text) <= 1048576
    ),

  constraint store_floor_plans_name_unique unique (store_id, branch_id, name)
);

create index if not exists store_floor_plans_branch_idx
  on public.store_floor_plans (store_id, branch_id, updated_at desc);

-- 3. Un solo publicado por sucursal
create unique index if not exists store_floor_plans_one_published_per_branch
  on public.store_floor_plans (store_id, branch_id)
  where status = 'published';

-- 4. updated_at + version automáticos
create or replace function public.touch_store_floor_plan()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $fn$
begin
  new.updated_at := now();
  new.version    := old.version + 1;
  return new;
end
$fn$;

drop trigger if exists trg_touch_store_floor_plan on public.store_floor_plans;
create trigger trg_touch_store_floor_plan
  before update on public.store_floor_plans
  for each row execute function public.touch_store_floor_plan();

commit;
```

> **Nota de numeración.** `053` es tentativo. ADR-003 (`docs/arquitectura/DECISIONES.md:55-76`) exige **un dueño por
> número**: backend toma el siguiente libre al momento de escribir la migración y lo declara en el header. No se crea
> otra migración en paralelo con el mismo número.

### 3.2 Columnas

| Columna | Tipo | Nulo | Default | Notas |
|---|---|---|---|---|
| `id` | `uuid` | no | `gen_random_uuid()` | PK |
| `store_id` | `uuid` | no | — | FK `stores(id)` `ON DELETE CASCADE` |
| `branch_id` | `uuid` | no | — | FK compuesta con `store_id` (§3.3) |
| `name` | `text` | no | `'Plano principal'` | 1–80 chars; único por sucursal |
| `layout` | `jsonb` | no | plano 10×10 m vacío | Contrato §2 |
| `status` | `text` | no | `'draft'` | `draft\|published` |
| `version` | `integer` | no | `1` | Revisión optimista; la incrementa el trigger |
| `created_by` | `uuid` | sí | — | FK `auth.users(id)` `ON DELETE SET NULL` |
| `updated_by` | `uuid` | sí | — | Ídem; lo escribe la API |
| `created_at` | `timestamptz` | no | `now()` | — |
| `updated_at` | `timestamptz` | no | `now()` | Trigger en cada UPDATE |
| `published_at` | `timestamptz` | sí | — | No nulo ⇔ `status='published'` |
| `published_by` | `uuid` | sí | — | Quién publicó |

### 3.3 Integridad de la sucursal (FK compuesta)

`branch_id` solo no basta: un cliente podría mandar la sucursal de **otra** tienda y la RLS de la tabla no lo detecta
(la RLS filtra por `store_id`, no por la relación con `branches`). La solución es una FK compuesta
`(branch_id, store_id) → branches(id, store_id)`.

Eso exige un `UNIQUE (id, store_id)` en `public.branches`; como `id` ya es PK, agregarlo **no puede rechazar datos
existentes**. Costo: un índice extra en una tabla pequeña. Alternativa descartada: trigger de validación (más código,
más lento, fácil de olvidar en un `COPY`). Esta decisión toca una tabla existente, así que backend debe declararla en
el header de la migración y en su nota de aplicación.

### 3.4 Índices

| Índice | Tipo | Para qué |
|---|---|---|
| `store_floor_plans_pkey` | PK | `id` |
| `store_floor_plans_branch_idx` | btree `(store_id, branch_id, updated_at desc)` | Listar planos de una sucursal |
| `store_floor_plans_one_published_per_branch` | **único parcial** `(store_id, branch_id) where status='published'` | Garantiza un solo oficial |
| `store_floor_plans_name_unique` | único `(store_id, branch_id, name)` | Evita duplicados accidentales |

El índice parcial es la garantía dura; la RPC de publicación (§3.7) lo respeta, pero aunque alguien escriba por SQL
directo, la DB no permite dos publicados.

### 3.5 Defaults y CHECK: una corrección al contrato de la tarjeta

La tarjeta `t_479f0a46` propone `DEFAULT '{"version":1,"fixtures":[]}'`. Ese JSON **no cumple** el contrato de §2
(falta `room`): un `INSERT` sin layout dejaría una fila que el propio validador rechaza. Por eso el `DEFAULT` es un
plano válido de 10×10 m:

```json
{"version":1,"room":{"ancho_cm":1000,"alto_cm":1000},"fixtures":[]}
```

El editor lo trata como "plano nuevo sin dibujar" y pide las medidas reales en el primer guardado. Esto **no** cambia
columnas ni tipos: solo el valor inicial, y se documenta en §11 C-04.

Los CHECK de la DB son un **backstop**, no la validación principal:

- `jsonb_typeof`, presencia de claves y `version='1'`: baratos y deterministas.
- `jsonb_array_length`: protegido con `case` para no reventar si `fixtures` no fuera array.
- `octet_length(layout::text) <= 1 MiB`: corta payloads absurdos que zod ya rechazaría por otras vías.
- **No** se valida en SQL la geometría (rotación, solapes, dentro del local): eso vive en zod + `checkGeometry`, porque
  en SQL sería lento, duplicado y difícil de testear.

### 3.6 Versionado optimista (revisión, no esquema)

Dos "versiones" distintas que **no** deben confundirse:

| Concepto | Dónde | Qué significa |
|---|---|---|
| `layout.version` | JSON | Versión del **esquema** del layout (hoy `1`) |
| `store_floor_plans.version` | columna | Revisión de la **fila**; la incrementa el trigger en cada UPDATE |

Flujo de guardado:

1. El cliente carga `{ plan, version }`.
2. `PATCH` manda `expected_version = version`.
3. El servidor actualiza con `where id = ? and version = ?`.
4. Si afecta 0 filas: `select` de control → si la fila no existe/no es visible = 404; si existe con otra versión = 409.
5. La respuesta trae la versión nueva; el cliente la adopta.

Sin esto, dos pestañas abiertas se pisan en silencio. No hay colaboración en vivo: el 409 es la solución del MVP, y la
UI ofrece "recargar el plano".

### 3.7 Publicación atómica (RPC)

Publicar exige **desmarcar el anterior y marcar el nuevo en la misma transacción**; con dos statements HTTP separados
el índice único falla a mitad de camino. Por eso va en una función `SECURITY INVOKER` (la RLS se aplica igual):

```sql
create or replace function public.publish_store_floor_plan(
  p_plan_id uuid,
  p_expected_version integer default null
)
returns public.store_floor_plans
language plpgsql
security invoker
set search_path = public, pg_temp
as $fn$
declare
  v_plan public.store_floor_plans;
begin
  if not public.has_store_role(array['owner', 'admin']) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  -- 1. Desmarcar el publicado anterior de la misma sucursal
  update public.store_floor_plans
     set status = 'draft', published_at = null, published_by = null
   where store_id = (select public.get_store_id())
     and branch_id = (select branch_id from public.store_floor_plans where id = p_plan_id)
     and status = 'published'
     and id <> p_plan_id;

  -- 2. Marcar el nuevo (y verificar versión esperada en la misma condición)
  update public.store_floor_plans
     set status = 'published', published_at = now(), published_by = auth.uid()
   where id = p_plan_id
     and (p_expected_version is null or version = p_expected_version)
  returning * into v_plan;

  if v_plan.id is null then
    raise exception 'PLAN_NOT_FOUND_OR_CONFLICT' using errcode = 'P0002';
  end if;

  return v_plan;
end
$fn$;

revoke all on function public.publish_store_floor_plan(uuid, integer) from public, anon;
grant execute on function public.publish_store_floor_plan(uuid, integer) to authenticated, service_role;
```

Detalles:

- `SECURITY INVOKER` es obligatorio: con `DEFINER` la función bypassaría RLS y cualquier miembro podría publicar en
  otra tienda.
- La función **no** valida geometría: la API valida con zod + `checkGeometry` antes de llamarla. Si se quiere defensa
  en profundidad, se agrega un `select ... where` con la comprobación de solapes; en MVP se prefiere una sola
  implementación (TS) y un test que cubra la ruta completa.
- Si dos publicaciones concurrentes se cruzan, una puede ganar y la otra fallar con `23505` (unique partial); la API
  lo mapea a 409. Es correcto: no hay dos oficiales.
- La función devuelve la fila completa; la API responde con `version` nueva.

### 3.8 Auditoría

| Campo | Quién lo escribe |
|---|---|
| `created_by` / `created_at` | API al crear (`auth.uid()` + `now()`) |
| `updated_by` | API en cada PATCH (`auth.uid()`) |
| `updated_at` | Trigger `touch_store_floor_plan` |
| `published_by` / `published_at` | RPC de publicación |

No se adjunta `audit_sensitive_changes` (`035:35-...`) a esta tabla en el MVP: guarda `old_values`/`new_values` en
JSONB y duplicaría cada layout completo en el log. Si se necesita trazabilidad fina, va en la tabla de revisiones de
Fase B (§3.10), no en el audit log de seguridad.

### 3.9 Migración, idempotencia y rollback

- Archivo: `supabase/migrations/053_store_floor_plans.sql` (número a confirmar, §3.1) y
  `supabase/rollbacks/053_store_floor_plans.down.sql`.
- **Una sola transacción**, idempotente (`if not exists`, `drop ... if exists`, `create or replace`). Re-aplicar el up
  completo no debe fallar: por eso las policies llevan `drop policy if exists` antes del `create`.
- **Post-condición de estructura** (además de la de RLS de §4.4): verificar en `pg_constraint` las **7** constraints
  (`store_floor_plans_branch_fk`, `_name_len`, `_status_chk`, `_version_chk`, `_publish_consistency`, `_layout_shape`,
  `_name_unique`) y los índices resultantes (`_pkey`, `_branch_idx`, `_one_published_per_branch` y el implícito de
  `_name_unique`), más el trigger `trg_touch_store_floor_plan`. Si falta uno, abortar: `create table if not exists`
  **no** repara una tabla que ya existía con otra forma, y una migración "idempotente" no debe dejar el esquema a
  medias.
- **Preflight fail-closed** como `043:42-54`: si faltan `stores`, `branches`, `get_store_id()` o `has_store_role()`,
  aborta con mensaje explícito. Esto importa porque `stores`/`branches` **no tienen `CREATE TABLE` en migraciones**
  (P0-6, `docs/operacion/multitenancy-analysis.md:168`): una base limpia no se puede levantar solo con este repo.
- **NO se aplica** a staging ni producción sin autorización escrita del dueño. La nota de la tarjeta debe decirlo.
- Rollback: dropea trigger, función, tabla, índices y la constraint `branches_id_store_id_key`; es idempotente y no
  toca datos de otras tablas. Orden inverso al up.

### 3.10 Historial de revisiones (futuro, no MVP)

`version` permite detectar conflictos, no reconstruir el pasado. Si el dueño pide "ver quién cambió qué y volver
atrás", se agrega `store_floor_plan_revisions (plan_id, version, layout, created_by, created_at)` con una fila por
guardado, escritura por trigger y retención definida. **No** se incluye ahora: duplica el tamaño de un JSONB grande y
no está en el alcance de la tarjeta raíz.

---

## 4. RLS y autorización

### 4.1 Helpers que ya existen (no inventar)

| Helper | Definición | Qué resuelve | Cita |
|---|---|---|---|
| `public.get_store_id()` | `select store_id from profiles where id = auth.uid()` | Tienda **activa** de la sesión | `supabase/migrations/025_fix_get_store_id_live_lookup.sql:10-18` |
| `public.has_store_role(text[])` | `profiles.role = any(...)` con bypass de plataforma | Rol del usuario en la tienda activa | `supabase/migrations/043_rls_role_scoped_policies.sql:78-92` |
| `public.current_store_role()` | rol del usuario en la tienda activa | Alternativa de lectura | `043:62-73` |
| `public.is_store_member(uuid, text[])` | membresía activa en `user_stores` | Membresías multi-tienda | `043:97-112` |

**Por qué `get_store_id` + `has_store_role` y no `is_store_member`:** el repo tiene dos nociones de pertenencia. Las
tablas de tenant (incluida `branches`, que es la entidad padre de `branch_id`) usan la tienda **activa** de la sesión
(`043:589-602`); `is_store_member` se usa donde la fila protegida *es* la membresía (`user_stores`, `043:172-191`).
Mezclar ambas en una tabla nueva abriría una lectura cross-store que el resto del panel no tiene. Se mantiene el
invariante "una sesión = una tienda activa" y se cita el patrón existente.

### 4.2 Políticas propuestas

| Comando | Rol | `USING` / `WITH CHECK` |
|---|---|---|
| `SELECT` | `authenticated` | `store_id = get_store_id()` **y** `has_store_role([owner, admin, manager, cashier, warehouse, developer])` |
| `INSERT` | `authenticated` | `store_id = get_store_id()` **y** `has_store_role([owner, admin])` |
| `UPDATE` | `authenticated` | ídem INSERT en `USING` y `WITH CHECK` |
| `DELETE` | `authenticated` | ídem INSERT |
| `ALL` | `anon` | sin política (deny) |

La lectura es **más estricta** que la de `branches` a propósito: un `customer` de la tienda no tiene por qué ver el
plano de la sala. La escritura sigue la decisión D-02 del dueño (`owner`/`admin`), **más estricta** que
`MANAGEMENT_ROLES` (`src/lib/api-utils.ts:10`), que además incluye `manager`. La implementación usa **una sola policy
`FOR ALL`** para escritura (el mismo patrón que `branches` en `043:595-602`), que cubre las filas
INSERT/UPDATE/DELETE de la tabla; no se crean tres policies separadas para no arriesgar un `OR` que reabra la
escritura.

### 4.3 DDL RLS

```sql
alter table public.store_floor_plans enable row level security;
alter table public.store_floor_plans force row level security;

drop policy if exists rls_store_floor_plans_select_staff on public.store_floor_plans;
drop policy if exists rls_store_floor_plans_write_management on public.store_floor_plans;

create policy rls_store_floor_plans_select_staff
  on public.store_floor_plans
  for select to authenticated
  using (
    store_id = (select public.get_store_id())
    and public.has_store_role(array['owner', 'admin', 'manager', 'cashier', 'warehouse', 'developer'])
  );

create policy rls_store_floor_plans_write_management
  on public.store_floor_plans
  for all to authenticated
  using (
    store_id = (select public.get_store_id())
    and public.has_store_role(array['owner', 'admin'])
  )
  with check (
    store_id = (select public.get_store_id())
    and public.has_store_role(array['owner', 'admin'])
  );
```

Notas:

- `(select public.get_store_id())` envuelto en subselect es el patrón de `043` para que el planner lo evalúe una vez
  por consulta y no por fila (`043:16`, H-10).
- Las policies `PERMISSIVE` se combinan con `OR`. Si en el futuro se agrega otra policy, revisar que no reabra la
  escritura; la post-condición de §4.4 lo detecta.
- `FORCE ROW LEVEL SECURITY` también aplica al dueño de la tabla; `service_role` sigue bypasseando por atributo.

### 4.4 Grants y post-condición

```sql
revoke all on table public.store_floor_plans from anon;
grant select, insert, update, delete on table public.store_floor_plans to authenticated;
grant all on table public.store_floor_plans to service_role;
```

La post-condición fail-closed (patrón `043:823-870`) debe verificar, al final de la migración:

1. `relrowsecurity` **y** `relforcerowsecurity` en `pg_class` para `store_floor_plans`.
2. Que no exista ninguna policy con `anon` en `pg_policies`.
3. Que existan exactamente las 2 policies previstas (nombres `rls_store_floor_plans_*`).
4. Que `authenticated` tenga DML y `anon` no.

### 4.5 Matriz de acceso

| Rol | Leer | Crear/editar/borrar | Publicar |
|---|---|---|---|
| `owner` | sí | sí | sí |
| `admin` | sí | sí | sí |
| `manager` | sí | no | no |
| `cashier` | sí | no | no |
| `warehouse` | sí | no | no |
| `customer` | no | no | no |
| `developer` / `superadmin` | sí (plataforma) | sí | sí |
| `anon` | no | no | no |
| `service_role` | sí | sí | sí |

### 4.6 Bypass de plataforma (documentado, no accidental)

`has_store_role` devuelve `true` para `developer`/`superadmin` sin importar la tienda (`043:90`). Es el comportamiento
vigente de todas las tablas y **se mantiene**: un developer puede entrar a cualquier plano. No es un bug de esta
feature; si el dueño quiere restringirlo, es un cambio global (ADR-009, `DECISIONS:172-188`), no local.

### 4.7 Pruebas SQL obligatorias

El repo **no tiene** `supabase/config.toml` ni CLI local configurada; el patrón real es el laboratorio de
`supabase/verify/<NNN>/` (`00_baseline.sql` + `10_seed.sql` + `run_local.mjs` con `embedded-postgres` + `pg`, ver
`supabase/verify/052/run_local.mjs:1-30`). La tarjeta de backend debe seguir ese patrón, no inventar pgTAP.

Casos mínimos (los 4 de la tarjeta + 4 de contrato):

| # | Caso | Resultado esperado |
|---|---|---|
| 1 | Miembro `owner` de tienda A lee y escribe | SELECT 200, INSERT/UPDATE/DELETE OK |
| 2 | Usuario de tienda B | SELECT 0 filas; INSERT falla `42501` |
| 3 | `anon` | `42501` (sin grant) o 0 filas (sin policy) |
| 4 | Segundo `published` en la misma sucursal | `23505` por el índice parcial |
| 5 | `branch_id` de tienda B con `store_id` de A | `23503` por la FK compuesta |
| 6 | `cashier` intenta INSERT | `42501` |
| 6b | `manager` intenta INSERT o publicar | `42501` (D-02: encargado de turno solo lee) |
| 7 | UPDATE válido | `version` +1 y `updated_at` > anterior |
| 8 | `publish_store_floor_plan` | el publicado anterior queda `draft`; el nuevo `published`; ≤1 oficial |

El baseline debe stubear `stores`, `branches`, `profiles` y `user_stores` con las columnas que usan los helpers
(`profiles.id/store_id/role`, `user_stores.user_id/store_id/role/is_active`, `branches.id/store_id`). No se conecta a
ningún entorno vivo. Dos gotchas medidos en el laboratorio de este documento (ver §14):

- El stub de `auth` debe incluir `grant usage on schema auth to anon, authenticated, service_role` y
  `grant execute on function auth.uid() to ...`. Sin `USAGE`, la RPC `SECURITY INVOKER` falla con `42501` porque
  `auth.uid()` se evalúa como el rol invocador (Supabase ya lo concede en producción; el lab debe replicarlo).
- Para probar RLS hay que `set role authenticated` **y** setear `request.jwt.claim.sub`; como `postgres` es superusuario,
  si no se cambia de rol la RLS no se evalúa y todos los tests "pasan" en falso.

### 4.8 Autorización de servidor (defensa en profundidad)

ADR-004 (`docs/arquitectura/DECISIONES.md:82-98`) establece que `withAuth({ roles })` es la única matriz de
autorización intra-tenant. Esta feature **no** la sustituye: cada ruta no-GET declara sus roles.

| Ruta | Roles (`withAuth`) |
|---|---|
| `GET /api/floor-plans` y `GET /api/floor-plans/[id]` | `['owner','admin','manager','cashier','warehouse','developer']` (const local `FLOOR_PLAN_READ_ROLES`) |
| `POST`, `PATCH`, `DELETE` | `FLOOR_PLAN_WRITE_ROLES` = `['owner','admin','developer']` (D-02 + bypass de soporte) |
| `POST .../publish` | `FLOOR_PLAN_WRITE_ROLES` + RPC (staff: owner/admin) |

La RLS es la segunda barrera, no la primera: aunque la API tuviera un bug de scoping, la DB no devuelve filas de otra
tienda. Y al revés: aunque la RLS estuviera laxa, la API no expone escritura a `cashier`.

---

## 5. Contrato de API

Convención del repo: route handlers en `src/app/api/**/route.ts`, `withAuth` + `parseBody`/`parseQuery`
(`src/lib/api-utils.ts:41-68`, `src/lib/validations/http.ts:20-35`), errores con `apiError`/`internalError`.

### 5.1 Endpoints

| Método | Ruta | Body / query | Respuesta |
|---|---|---|---|
| `GET` | `/api/floor-plans?branch_id=<uuid>` | query obligatorio | `{ plans: PlanSummary[] }` sin `layout` |
| `POST` | `/api/floor-plans` | `{ branch_id, name?, layout? }` | `201 { plan }` |
| `GET` | `/api/floor-plans/[id]` | — | `{ plan, can_edit }` |
| `PATCH` | `/api/floor-plans/[id]` | `{ layout, name?, expected_version }` | `{ plan }` |
| `DELETE` | `/api/floor-plans/[id]` | — | `204` |
| `POST` | `/api/floor-plans/[id]/publish` | `{ expected_version }` | `{ plan }` |

`PlanSummary` = `{ id, store_id, branch_id, name, status, version, updated_at, updated_by, published_at }`.
`plan` = fila completa incluida `layout`.

### 5.2 Payloads

```ts
// POST /api/floor-plans
export const createFloorPlanSchema = z.object({
  branch_id: z.string().uuid(),
  name: z.string().trim().min(1).max(80).default('Plano principal'),
  layout: layoutSchema.optional(), // si falta, se usa el DEFAULT de la DB
}).strict()

// PATCH /api/floor-plans/[id]
export const saveFloorPlanSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  layout: layoutSchema,
  expected_version: z.number().int().positive(),
}).strict()

// POST /api/floor-plans/[id]/publish
export const publishFloorPlanSchema = z.object({
  expected_version: z.number().int().positive(),
}).strict()
```

Los tres viven en `src/lib/validations/floorplan.ts` (dueño: `t_a936873e`) e importan `layoutSchema` de
`src/lib/floorplan/types.ts`; no lo redefinen.

### 5.3 Errores

| HTTP | Código | Cuándo |
|---|---|---|
| 400 | `VALIDATION_ERROR` | JSON inválido o shape/rango/`metadata` según zod |
| 401 | `UNAUTHORIZED` | Sin sesión (`withAuth`) |
| 403 | `FORBIDDEN` | Rol sin permiso para la operación |
| 404 | `NOT_FOUND` | Plan o sucursal inexistente **o no visible** para la tienda de la sesión |
| 409 | `VERSION_CONFLICT` | `expected_version` no coincide |
| 409 | `DUPLICATE_NAME` | `23505` sobre `(store_id, branch_id, name)` |
| 413 | `PAYLOAD_TOO_LARGE` | `content-length` > 1 MiB |
| 422 | `GEOMETRY_INVALID` | Fixture fuera del local (siempre) o solape (solo al publicar) |

`422` devuelve `{ error, details: [{ fixture_id, code, message }] }` para que el editor resalte el fixture. `400` usa
el formato de `parseBody` (`src/lib/validations/http.ts:7-17`), con `path` y `message`.

Mapeo de la RPC de publicación: `P0002` (fila no visible o versión que no coincide) → la API hace un `GET` previo bajo
RLS: si el plan no existe/no es visible → **404**; si existe pero `expected_version` difiere → **409**. Si la RPC
igual devuelve `P0002` después del pre-chequeo (carrera), se responde **409** con "recargar el plano". `42501` de la
RPC (rol sin permiso) → **403**. `23505` del índice parcial (carrera de dos publicaciones) → **409**.

### 5.4 Concurrencia y consistencia

- `PATCH` y `publish` son **los únicos** que incrementan `version` (vía trigger). `GET` y `POST` no.
- `expected_version` es obligatorio: no hay "last write wins".
- Reintento: el cliente no reintenta solo; muestra "otra sesión guardó cambios" y ofrece recargar.
- `DELETE` no requiere `expected_version` (borrar es idempotente); si el plan no existe → 404.

### 5.5 Validación de servidor (checklist obligatorio)

Antes de escribir, la ruta debe:

1. `withAuth({ roles })`.
2. `parseBody`/`parseQuery` con el schema zod.
3. Verificar que `branch_id` pertenece a `auth.storeId` consultando `branches` con `.eq('id', branch_id).eq('store_id', auth.storeId).single()`; si no → 404.
4. `checkGeometry(layout)` → 422 si hay fixtures fuera del local.
5. En `publish`, además `findCollisions(layout)` → 422 si hay solapes.
6. Escribir con el cliente **de la sesión** (RLS activa); nunca `service_role` en el navegador ni en estas rutas.
7. En `PATCH`, `.eq('version', expected_version)`; distinguir 404 de 409 con un `select` posterior.
8. Devolver `version` nueva y `updated_at`.

---

## 6. Estructura Next.js y componentes

### 6.1 Rutas

| Ruta | Archivo | Rol |
|---|---|---|
| `/admin/planos` | `src/app/admin/planos/page.tsx` | Lista de planos por sucursal + crear |
| `/admin/planos/[planId]` | `src/app/admin/planos/[planId]/page.tsx` | Editor |

**Por qué no `/admin/[storeId]/sucursales/[branchId]/plano`:** el panel no tiene segmento `storeId`; la tienda sale de
la sesión (`withAuth` en servidor, `SaaSProvider` en cliente) y meterla en la URL invita a confiar en un dato del
cliente. Además, las rutas admin existentes son planas (`/admin/sucursales`, `/admin/productos`). La sucursal se elige
con un selector y viaja como `branch_id` en la query/body, siempre revalidada contra la sesión (§5.5.3).

### 6.2 Árbol de archivos y dueño

| Archivo | Dueño | Contenido |
|---|---|---|
| `src/lib/floorplan/types.ts` | `t_af81bd1e` | zod, tipos, `effectiveSize`, `aabb` |
| `src/lib/floorplan/constants.ts` | `t_af81bd1e` | `GRID_CM`, mínimos, catálogo de defaults/colores |
| `src/lib/floorplan/geometry.ts` | `t_af81bd1e` | `snapToGrid`, `rotate90`, `resize`, `collides`, `clampToRoom`, `checkGeometry` |
| `src/lib/floorplan/geometry.test.ts` | `t_af81bd1e` | Jest, sin konva ni DOM |
| `src/lib/floorplan/index.ts` | `t_af81bd1e` | Barrel de consumo |
| `src/lib/floorplan/store.ts` | `t_3f04967a` | Zustand: room, fixtures, selección, zoom, pan, dirty |
| `src/lib/floorplan/persistence.ts` | `t_a936873e` | `loadPlan`/`savePlan`/`publishPlan` (fetch) |
| `src/lib/validations/floorplan.ts` | `t_a936873e` | Envelopes de request |
| `src/components/floorplan/FloorPlanEditor.tsx` | `t_3f04967a` | `'use client'` + `dynamic(ssr:false)` |
| `src/components/floorplan/EditorShell.tsx` | `t_3f04967a` | Layout toolbar/sidebar/canvas/inspector |
| `src/components/floorplan/FloorPlanCanvas.tsx` | `t_3f04967a` | Konva `Stage`/`Layer`, zoom/pan |
| `src/components/floorplan/GridLayer.tsx` | `t_3f04967a` | Grilla 10 cm, `listening={false}` |
| `src/components/floorplan/FixtureShape.tsx` | `t_3f04967a` | Rect + etiqueta + estado inválido |
| `src/components/floorplan/SelectionTransformer.tsx` | `t_3f04967a` | 8 handles, mínimo 10 cm |
| `src/components/floorplan/Toolbar.tsx` | `t_3f04967a` | Guardar, publicar, zoom, exportar |
| `src/components/floorplan/FixtureSidebar.tsx` | `t_3f04967a` | Catálogo arrastrable |
| `src/components/floorplan/Inspector.tsx` | `t_3f04967a` | Edición numérica del fixture |
| `src/components/floorplan/StatusBar.tsx` | `t_3f04967a` | Coordenadas, colisiones, dirty, guardado |
| `src/app/admin/planos/page.tsx` | `t_a936873e` | Lista + crear |
| `src/app/admin/planos/[planId]/page.tsx` | `t_3f04967a` | Host del editor |
| `src/app/api/floor-plans/route.ts` | `t_a936873e` | GET/POST |
| `src/app/api/floor-plans/[id]/route.ts` | `t_a936873e` | GET/PATCH/DELETE |
| `src/app/api/floor-plans/[id]/publish/route.ts` | `t_a936873e` | POST publicar |
| `supabase/migrations/053_store_floor_plans.sql` | `t_479f0a46` | Tabla + RLS + trigger + RPC |
| `supabase/rollbacks/053_...down.sql` | `t_479f0a46` | Rollback |
| `supabase/verify/053/**` | `t_479f0a46` | Baseline + casos RLS + `run_local.mjs` |

Regla del repo: **un archivo aparece en una sola subtarea**. `t_af81bd1e` no toca componentes; `t_3f04967a` no toca
`types.ts`/`geometry.ts`; `t_a936873e` no toca el editor ni la migración.

`src/components/admin/AdminSidebar.tsx` es un hotspot compartido: si `t_3f04967a` agrega la entrada `/admin/planos`,
debe tocar **solo** el mapa de roles (`AdminSidebar.tsx:36`) y el array de navegación (`:72`), y avisar en la tarjeta.
Es opcional para la aceptación; si el archivo está en otra rama, se coordina antes.

### 6.3 Componentes (responsabilidad y límites)

| Componente | Recibe | Hace | No hace |
|---|---|---|---|
| `FloorPlanEditor` | `planId`, `canEdit` | Carga, `dynamic(ssr:false)`, estados loading/empty/error | Konva directo |
| `EditorShell` | store, callbacks | Distribución y atajos (R, Supr, +/-) | Lógica geométrica |
| `Toolbar` | nombre, zoom, dirty, callbacks | Acciones | Fetch |
| `FixtureSidebar` | catálogo | `dragstart` con `tipo` + click para insertar al centro | Crear fixtures con px |
| `FloorPlanCanvas` | fixtures, selección, zoom/pan | Stage, capas, eventos | Validar negocio |
| `GridLayer` | room, escala | Líneas cada 10 cm | Interceptar clicks |
| `FixtureShape` | fixture, seleccionado, inválido | Rect rotado, etiqueta, borde rojo | Mover (lo hace el canvas) |
| `SelectionTransformer` | nodo seleccionado | Handles, mínimo, rotación 90° | Persistir |
| `Inspector` | fixture seleccionado | Inputs numéricos en cm, tipo, metadata | Guardar en DB |
| `StatusBar` | cursor, colisiones, dirty | Indicadores | — |

### 6.4 Estado (zustand)

```ts
type EditorState = {
  room: Room
  fixtures: Fixture[]
  selectedId: string | null
  zoom: number            // px por cm (solo render)
  pan: { x: number; y: number }
  dirty: boolean
  saving: 'idle' | 'saving' | 'saved' | 'error'
  // acciones
  addFixture(tipo: FixtureType, atCm: { x: number; y: number }): void
  moveFixture(id: string, xCm: number, yCm: number): void
  rotate(id: string, dir: 'cw' | 'ccw'): void
  resize(id: string, handle: Handle, deltaCm: number): void
  remove(id: string): void
  select(id: string | null): void
  setZoom(zoom: number): void
  setPan(pan: { x: number; y: number }): void
}
```

- **Solo cm en el estado.** La escala (`zoom`) se usa al pintar y al convertir eventos; nunca se guarda en `fixtures`.
- `dirty = true` en cualquier mutación; se limpia tras guardar con la versión devuelta.
- Si `canEdit === false`, las acciones de mutación son no-op y la UI oculta toolbar/inspector.

### 6.5 Render cm → px

```
pixels = cm * scale
scale  = zoom (px/cm), arranca en un valor que haga entrar el local en el contenedor
```

- `Stage` dentro de un contenedor con `ResizeObserver`; el tamaño del canvas no se persiste.
- Zoom con wheel centrado en el puntero; pan con botón medio o barra espaciadora. Usar
  `stage.getRelativePointerPosition()` (riesgo #3 del doc base, `floor-plan-2d-review.md:161`).
- Al soltar, convertir px→cm, `roundCm`, `snapToGrid`, `clampToRoom`; si el resultado colisiona o sale, se revierte
  al último estado válido y se marca el error.
- Capas: grilla (`listening={false}`), fixtures, selección. No re-renderizar toda la capa por mover un fixture
  (`React.memo` por `FixtureShape`).

### 6.6 Export PNG

- `stage.toDataURL({ pixelRatio: 2 })` con grilla y selección ocultas (se alternan y se restauran en `finally`).
- Nombre `plano-{slugSucursal}-{YYYYMMDD}.png`; descarga con `<a download>`.
- No sube el PNG a Storage en el MVP: es una descarga local.
- CSP: `img-src` ya incluye `blob:` y `data:` (`src/proxy.ts:28`), así que preview/export no requieren tocar la zona
  roja.

### 6.6bis Export PDF (Fase B, D-05)

Acta completa y mediciones: `docs/operacion/futuro/decision-export-pdf-plano.md`. Lo normativo:

- **Mismo contenido que el PNG**, distinto medio: fondo + fixtures + cabecera/pie. Grilla, selección y handles
  **fuera**. El generador es una **función pura** sobre el layout en cm (`renderFloorPlanPdf({ plan, sucursal, fecha })`
  → `Blob`): no lee el `Stage`, el store ni la cámara, así que no hay que replicar el ajuste temporal de cámara del
  PNG y la exportación es válida en solo lectura.
- **Unidades**: el layout sigue en cm. Única conversión **`CM_TO_PT` = 1 cm = 28,3465 pt**, helper exportado y
  testeable. La escala del impreso es `scalePtPerCm` contra el área útil, con tope de ampliación 2,5 pt/cm (≈1:11); se
  rotula `1:round(CM_TO_PT / scalePtPerCm)`.
- **Hoja**: A4 horizontal (841,89 × 595,28 pt) por defecto; **A3 horizontal** (1.190,55 × 841,89 pt) cuando en A4 la
  escala quedaría bajo **`PDF_MIN_SCALE_PT_PER_CM` = 0,2 pt/cm (≈1:142)**. Márgenes 36 pt, cabecera 40 pt, pie 30 pt.
  **A3 es el techo**: no se recorta, no se pagina y no se sube a A2 en el MVP.
- **Librería**: `jsPDF ^4.2.1` (MIT, dependencia ya declarada por el PDF del DTE). Payload medido: 251.586 B gzip /
  209.953 B brotli; umbral de reversión a `pdf-lib` (206.632 B gzip): 300 kB gzip en el chunk integrado.
- **Nombre**: `plano-{slugSucursal}-{YYYYMMDD}.pdf`, con el mismo helper que el PNG (`planExportFileName`); `slug` sin
  acentos y fecha en hora local.
- **Metadatos**: `title` `{Sucursal} · {Plano}`, `subject` `Plano 2D de {Sucursal} · {fecha}`, `author` `YAHPOS`,
  `creator` `YAHPOS · editor de planos 2D`, `keywords` `plano,{sucursal},{plano},{YYYYMMDD}`.
- **Gating**: el botón **no** depende de `canEdit` (exportar es lectura y el PNG ya se comporta así); se deshabilita
  sólo mientras genera o si el plano no cargó.

### 6.7 Estilos

- Tailwind v4: el tema vive en `src/app/globals.css` (`@import "tailwindcss"` y `@theme`, `globals.css:25,32`); **no**
  se crea `tailwind.config.ts`.
- Colores de fixtures como tokens en `@theme` o constantes de `constants.ts` consumidas por clases; no hex sueltos en
  JSX.
- shadcn/ui ya está en el proyecto (`src/components/ui/{button,input,dialog,badge,label}`); reutilizar, no crear un
  segundo kit.

### 6.8 Dependencias y versiones (verificado en npm el 2026-12-01)

| Paquete | Versión a fijar | Verificación |
|---|---|---|
| `react` | `19.2.4` (ya instalado, `package.json:67`) | — |
| `react-dom` | `19.2.4` (`package.json:68`) | — |
| `react-konva` | **`19.2.7` exacta** (sin `^`) | `npm view react-konva@19.2.7 peerDependencies` → `react: ^19.2.0`, `react-dom: ^19.2.0`, `konva: ^10.0.0` |
| `konva` | **`10.12.0` exacta** | última 10.x publicada; el peer de `react-konva@19.2.7` acepta `^10` |
| `zustand` | `^5.0.12` (ya instalado, `package.json:76`) | — |

`react-konva@19.3.2` exige `react: ^19.3.0` (verificado), incompatible con 19.2.4: **no subir**. Fijar versión exacta
evita que un `npm install` futuro lo arrastre. Antes de instalar, repetir
`npm view react-konva@19.2.7 peerDependencies` y `npm ls react` para confirmar que no hay duplicado.

### 6.9 Tests

- **Jest** (`package.json:13`, `jest.config.ts`): `testMatch` = `src/**/__tests__/**/*.ts?(x)` y
  `src/**/*.test.ts?(x)`; `testEnvironment: jsdom`.
- `geometry.test.ts` no importa konva ni React: solo funciones puras. Casos mínimos de la tarjeta `t_af81bd1e`, más:
  - rotación 0→90→180→270→0 conserva AABB y centro (±1 cm por redondeo);
  - `effectiveSize` para 0/90/180/270;
  - resize desde los 8 handles con esquina opuesta fija;
  - colisión borde-exacto (no) vs 1 cm de solape (sí);
  - `clampToRoom` en las 4 paredes con fixture rotado;
  - `layoutSchema` rechaza `version: 2`, tipo inválido, `id` duplicado, `metadata` > 2048 bytes y dimensión < 10.
- Los tests de API usan el patrón existente de `src/app/api/**/__tests__` con mocks de `withAuth`/Supabase; el round-trip
  guardar→recargar es de `t_a936873e`. El smoke visual es de QA (`t_52e75b29`).

---

## 7. Licencias y código de terceros

Del doc base (`floor-plan-2d-review.md:21-37`), re-verificado:

| Repo | Licencia | Uso permitido |
|---|---|---|
| `cvdlab/react-planner` | MIT | Referencia; obsoleto (React antiguo). No como base |
| `fedepaj/arcada-planner` | MIT | Referencia visual/técnica (React 18 + Konva 9 + Zustand 5) |
| `rcasto123/Floorcraft` | MIT | Referencia visual/técnica (React 19 + Konva 10 + Zustand 5) |
| `pascalorg/editor` | MIT | Sobredimensionado; no usar |
| `hesamuel/planogram`, `MurtazaKafka/gaudi`, `ahmethakanbesel/floor-maker` | **Sin licencia** | **Prohibido copiar** |
| `ShelfFoundry/Burrow` | AGPL | **Prohibido** (copyleft incompatible con el producto) |
| JointJS Planogram Demo | Comercial | Solo referencia visual |

Regla: **no se copia código**. Si se adapta un fragmento MIT, se deja el aviso de copyright y la fuente en el header
del archivo, y se registra en el PR. Las dependencias del MVP (`react-konva`, `konva`, `zustand`) son MIT y se instalan
como paquetes, no se copian.

---

## 8. Riesgos

| # | Riesgo | Mitigación |
|---|---|---|
| R-01 | RLS y API se desincronizan (roles distintos) | La matriz de §4.5 es la única fuente; test SQL #6 y test de ruta con `cashier` |
| R-02 | Subida accidental de `react-konva` a 19.3.x | Versión exacta en `package.json` + `npm ls` en el gate de QA |
| R-03 | Conversión px↔cm mal hecha con zoom/pan | `getRelativePointerPosition()` + tests de geometría + round-trip exacto |
| R-04 | Dos publicados por carrera | Índice parcial + RPC atómica + mapeo de `23505` a 409 |
| R-05 | JSONB crece sin control | 300 fixtures, 2 KiB metadata, 1 MiB por fila, 1 MiB de body |
| R-06 | Evolución del esquema rompe planos viejos | `version` literal, rechazo de versiones desconocidas, migración v2 explícita |
| R-07 | La FK compuesta exige tocar `branches` | Constraint `UNIQUE (id, store_id)` idempotente; declarada en la migración |
| R-08 | `developer` puede editar cualquier tienda | Comportamiento global de `has_store_role` (`043:90`); se documenta, no se cambia localmente |
| R-09 | No hay Supabase local (`config.toml` ausente) | Lab `supabase/verify/053` con `embedded-postgres`, patrón de `052` |
| R-10 | Scope creep a 3D/planograma/IA | §1.2 explícito + checklist de aceptación §13 |

---

## 9. Decisiones del dueño (ratificadas 2026-12-01)

El dueño respondió las 6 decisiones en la tarjeta raíz `t_9a2f034d` el 2026-12-01. Esta tabla es el acta y sustituye
los defaults que este documento proponía; el código de la rama `merge/floorplan-mvp` ya las implementa.

| ID | Decisión | Respuesta del dueño | Estado en el MVP |
|---|---|---|---|
| D-01 | ¿Plano por sucursal o solo por tienda? | **Por tienda y sucursal**: `store` = negocio/dueño, `branch` = local físico; el plano se dibuja por sucursal | IMPLEMENTADO (`branch_id NOT NULL`, FK compuesta y único parcial por sucursal) |
| D-02 | ¿Quién edita? | **`owner` y `admin` editan; los trabajadores solo ven.** Sin rol intermedio con escritura | IMPLEMENTADO en RLS 057, RPC `publish_store_floor_plan` y `FLOOR_PLAN_WRITE_ROLES` = `['owner','admin']`; `manager`, `cashier` y `warehouse` leen y reciben 403/42501 al escribir o publicar |
| D-03 | ¿Draft/publicado? | **Sí: borrador + publicado** | IMPLEMENTADO: `status`, índice único parcial, RPC atómica y botón Publicar en el editor |
| D-04 | ¿Importar imagen/PDF de fondo? | **No en el MVP** | NO IMPLEMENTADO por diseño (Fase B) |
| D-05 | ¿Qué exportación? | **PNG + PDF recomendado**; JSON es formato interno | PNG IMPLEMENTADO (2×, sin grilla ni selección); **PDF: contrato fijado en §6.6bis y en `decision-export-pdf-plano.md` (ADR-016), en implementación (Fase B)**; JSON ya existe como contrato interno |
| D-06 | ¿Plantillas por rubro? | **No**; cada dueño recrea su local. A futuro, opcional: duplicar un plano entre sucursales del mismo dueño | NO IMPLEMENTADO por diseño; el catálogo de 6 tipos con tamaños default sí existe |

Consecuencias registradas en ADR-014 (centímetros + AABB, estado ACEPTADA), ADR-015 (matriz de edición
`owner`/`admin`) y ADR-016 (export PDF) de `docs/arquitectura/DECISIONES.md`. El alcance excluye 3D, planograma frontal, auditoría por
cámara/IA y colaboración en tiempo real, tal como pidió el dueño.

---

## 10. Decisiones técnicas adoptadas (no requieren firma)

| ID | Decisión | Motivo |
|---|---|---|
| T-01 | Claves del layout **en español** (`ancho_cm`, `alto_cm`, `tipo`, `rotacion_deg`) | Es la forma que fija la tarjeta raíz; el doc base usaba inglés y queda superado (§11 C-01) |
| T-02 | cm enteros, grilla 10, `Math.round` | Una sola unidad; evita drift float y round-trips distintos cliente/servidor |
| T-03 | `x_cm`/`y_cm` = esquina del **AABB rotado**; rotar no cambia dimensiones locales | Hace que lo que el usuario ve y arrastra sea lo que se guarda; el doc base guardaba la esquina sin rotar y obligaba a convertir en cada hit-test (§11 C-02) |
| T-04 | Sin columnas `width_cm`/`depth_cm`/`grid_cm` | Una sola fuente de dimensión (`layout.room`); duplicarlas genera drift (§11 C-06) |
| T-05 | `DEFAULT` del layout = plano válido 10×10 m | Un default que el validador rechaza es una trampa (§11 C-04) |
| T-06 | `branch_id NOT NULL` + FK compuesta `(branch_id, store_id)` | Cierra el cruce de sucursal entre tiendas; RLS sola no lo detecta |
| T-07 | RLS con `get_store_id()` + `has_store_role()` | Son los helpers del repo para tablas de tenant; `is_store_member` es para membresías (§4.1) |
| T-08 | Publicación por RPC `SECURITY INVOKER` | Atomicidad de "desmarcar + marcar" sin bypass de RLS |
| T-09 | Tests **Jest** | Es el runner del repo; Vitest no está instalado (§11 C-05) |
| T-10 | Rutas `/admin/planos` y `/admin/planos/[planId]` | Convención plana del panel; la tienda sale de la sesión, no de la URL |
| T-11 | `react-konva@19.2.7` + `konva@10.12.0` exactos | Verificado contra React 19.2.4; 19.3.x exige React 19.3 |
| T-12 | Sin autosave en MVP | Un autosave con 409 y edición offline multiplica estados; guardado manual + aviso `beforeunload` |
| T-13 | `metadata` con claves reservadas y tope 2 KiB | Permite Fase C sin abrir un campo infinito |
| T-14 | Borrar un plano publicado está permitido (con confirmación) | Evita un endpoint extra de "despublicar"; el índice libera la sucursal y otro plano puede publicarse |

---

## 11. Contradicciones resueltas

| ID | Dónde | Contradicción | Resolución |
|---|---|---|---|
| C-01 | `floor-plan-2d-review.md:87-112` vs tarjeta raíz | Tipos/keys en inglés (`type`, `width_cm`, `depth_cm`, `rotation`) vs contrato en español | **Gana la tarjeta raíz**: contrato en español (§2.2). Los tipos del doc base quedan superados |
| C-02 | `floor-plan-2d-review.md:116` vs §2.1 | El doc base dice `x_cm`/`y_cm` = esquina sin rotar; este doc dice AABB rotado | **Gana AABB rotado**: el valor persistido coincide con lo que se ve/arrastra; el doc base obliga a convertir en cada operación |
| C-03 | `t_af81bd1e` (body) vs §2.6 | La tarjeta dice que `rotate90` "intercambia ancho/alto"; con Konva eso duplica la rotación y el fixture no cambia de huella | **No se intercambian**: se incrementa `rotacion_deg` y se mueve `x/y` para conservar el centro; el AABB se deriva. Los tests de la tarjeta siguen siendo válidos salvo esa aserción |
| C-04 | `t_479f0a46` (body) vs §2.2 | `DEFAULT '{"version":1,"fixtures":[]}'` no cumple el contrato (falta `room`) | **Default válido** de 10×10 m (§3.5); no cambia columnas |
| C-05 | `t_af81bd1e` y `t_52e75b29` (dicen "vitest") vs repo | `package.json:13` = `jest`; no hay `vitest` en dependencias | **Jest** (§6.9); QA debe correr `npm test`, no `npx vitest` |
| C-06 | `floor-plan-2d-review.md:54-69` vs §3 | DDL del doc base: `branch_id` nullable, `status` con `archived`, `width_cm`/`depth_cm`/`grid_cm`, único por nombre | **Gana la tarjeta raíz**: `branch_id NOT NULL`, `status` draft/published, dimensiones solo en `layout`, sin `grid_cm` (§3.2) |
| C-07 | `floor-plan-2d-review.md:61` (grid 25) vs tarjeta raíz (10) | Grilla por defecto 25 vs 10 cm | **10 cm** (§2.5); el doc base no era normativo en ese punto |
| C-08 | `floor-plan-2d-review.md:174` (estimación 5–8 días) vs alcance real | La estimación no incluye RLS, migración, tests ni export | Se mantiene como referencia, no como compromiso; el plan por tarjeta está en §12 |

---

## 12. Plan de implementación por tarjeta

| Tarjeta | Perfil | Entregable | Depende de |
|---|---|---|---|
| `t_512b3341` | arquitecto | Este documento + ADR-014 (PROPUESTA) en `docs/arquitectura/DECISIONES.md` | — |
| `t_479f0a46` | backend | `053` up/down, RLS, trigger, RPC, `supabase/verify/053/**` con 8 casos | Este doc §3–§4 |
| `t_af81bd1e` | frontend | `types.ts`, `constants.ts`, `geometry.ts`, tests Jest | §2, §11 C-03/C-05 |
| `t_3f04967a` | frontend | Editor Konva + zustand + export PNG + stubs de persistencia | `t_af81bd1e` + §6 |
| `t_a936873e` | frontend | API routes, `persistence.ts`, lista/crear, round-trip | `t_479f0a46` + `t_3f04967a` + §5 |
| `t_52e75b29` | qa | Checklist con evidencia, bugs, veredicto | las 4 anteriores |

Regla de merge: cada tarjeta en su rama (`backend/…`, `frontend/…`), gates verdes (`tsc`, `lint`, `jest`, `build`), sin
deploy ni migraciones en vivo. La migración se revisa en frío y se aplica solo con autorización del dueño.

---

## 13. Checklist de aceptación del MVP

**Contrato**

- [ ] `layoutSchema.parse(ejemplo §2.3)` pasa; `version: 2`, tipo inválido, dimensión < 10, `id` duplicado y metadata
      > 2 KiB fallan con mensaje.
- [ ] Un fixture rotado 90° reporta AABB 180×100 en el ejemplo y el render lo dibuja igual.
- [ ] El round-trip guardar→recargar devuelve el mismo JSON byte a byte (sin reordenar claves ni agregar defaults).

**Datos y RLS**

- [ ] `store_floor_plans` tiene PK, FKs, FK compuesta, índice parcial y trigger.
- [ ] Un solo `published` por sucursal (test #4).
- [ ] Miembro de la tienda lee/escribe; otra tienda no ve ni escribe; `anon` bloqueado; `cashier` no escribe.
- [ ] `version` sube en cada UPDATE y el 409 es visible en el editor.

**Editor**

- [ ] Arrastrar, mover con snap, rotar 90° (4 veces vuelve al inicio), redimensionar 8 handles, zoom/pan.
- [ ] Colisión borde-exacto no marca; 1 cm de solape marca y no deja publicar.
- [ ] Export PNG abre y no incluye grilla ni selección.
- [ ] `next/dynamic` con `ssr: false`; build de Next pasa.
- [ ] `react-konva` en 19.2.x exacta; ninguna medida en px en el estado.

**Proceso**

- [ ] Sin deploy, sin migración en vivo, sin `service_role` en el navegador.
- [ ] Sin código copiado de repos sin licencia/AGPL (§7).
- [ ] §9 firmada o defaults confirmados por escrito.

---

## 14. Verificación de este documento (2026-12-01)

No es una promesa: el contrato y el DDL se ejecutaron en un laboratorio desechable, fuera del repo y sin tocar ningún
entorno.

### 14.1 Contrato JSON contra el zod real del repo

- Script: `validate-floorplan-spec.cjs` (scratch del arquitecto; no se versiona).
- Cargó `zod` desde `node_modules` del repo → **4.6.7** (la misma versión que usará el código).
- Extrajo los bloques JSON del propio `.md` y los parseó con una réplica fiel del esquema §2.9.
- Resultado: **10/10 PASS**
  - ejemplo de 3 fixtures y plano vacío: parsean;
  - AABB calculado: 400×90, 90×220 y 180×100 (rot 90°); los 3 dentro del local; 0 solapes;
  - rechaza: `version: 2`, `tipo: "muro"`, `ancho_cm: 9`, `id` duplicado y campo extra en `room` (`width_cm`).

### 14.2 DDL + RLS + RPC sobre PostgreSQL 18 embebido

- Script: `lab-floorplan-spec.mjs`; usó `embedded-postgres@18.7.0-beta.19` + `pg` del repo (mismo patrón que
  `supabase/verify/052/run_local.mjs`).
- Baseline con stubs de `stores`, `branches`, `profiles`, `user_stores`, `auth.users`/`auth.uid()` y los helpers
  `get_store_id()`/`has_store_role()` copiados de 025/043.
- Aplicó **tal cual** los bloques SQL de §3.1, §4.3, §4.4 y §3.7, extraídos del `.md` (no copias manuales).
- Resultado: **24/24 PASS**, entre ellos:
  - re-aplicación completa del up (DDL+RLS+grants+RPC) sin error: idempotencia real;
  - `DEFAULT` de layout válido y `version=1`/`draft` al crear;
  - CHECK rechaza layout sin `room` y `published` sin `published_at` (`23514`);
  - `owner` lee/escribe; `cashier` lee pero no escribe (`42501`); otra tienda no ve (`0 filas`) ni escribe (`42501`);
  - `anon` bloqueado (`42501`);
  - FK compuesta rechaza una sucursal de otra tienda (`23503`);
  - segundo `published` falla por el índice parcial (`23505`);
  - trigger sube `version` exactamente en +1;
  - RPC publica, desmarca el anterior y deja **un solo** `published`;
  - RPC con `expected_version` incorrecta no publica (`P0002`); `cashier` no publica (`42501`).

### 14.3 Lo que **no** está verificado (y no se debe asumir)

| Pendiente | Por qué |
|---|---|
| Rollback `.down.sql` | No existe hasta que lo escriba `t_479f0a46`; el lab no lo prueba |
| API routes y `withAuth`/`parseBody` | No implementadas; §5 es contrato, no código |
| Editor Konva, zoom/pan, export PNG | No implementados; §6 es contrato, no código |
| Aplicación sobre el esquema real | `stores`/`branches` no tienen `CREATE TABLE` en migraciones (P0-6); el lab los stubea |
| RLS con JWT real de Supabase | El lab usa `request.jwt.claim.sub`; la forma exacta del claim se valida en staging antes del deploy |

Los scripts de laboratorio quedaron en el scratch del arquitecto. Backend debe versionar los suyos en
`supabase/verify/053/` con `NOTAS_EJECUCION.md`, como exige el patrón de `052`.

---

## Anexo — ADR-014 propuesto (para `docs/arquitectura/DECISIONES.md`)

```md
## ADR-014 — El plano 2D guarda centímetros y una sola fuente de dimensión

**Fecha:** 2026-12-01 · **Estado:** PROPUESTA (la ratifica el dueño) · **Origen:** `t_512b3341`

**Contexto.** El doc `docs/operacion/futuro/floor-plan-2d-review.md` proponía guardar el layout con `width_cm`/
`depth_cm` en columnas y `x/y` como esquina sin rotar, además de una grilla de 25 cm. Eso obliga a convertir
coordenadas en cada hit-test y deja dos fuentes de dimensión (columnas + JSON) que pueden divergir.

**Decisión.** El contrato canónico es `layout JSONB` en centímetros enteros con `room.ancho_cm`/`room.alto_cm` como
única fuente de dimensión; `x_cm`/`y_cm` son la esquina del AABB ya rotado; `ancho_cm`/`alto_cm` son locales y no se
intercambian al rotar (el AABB se deriva); la grilla del MVP es 10 cm. `store_floor_plans` usa `branch_id NOT NULL` y
FK compuesta `(branch_id, store_id)`, un índice único parcial para un solo plano publicado por sucursal y RLS con
`get_store_id()` + `has_store_role()`.

**Consecuencias.** Los tipos en inglés del doc base quedan superados. Cualquier consumidor que necesite la esquina sin
rotar la calcula desde el centro. Duplicar dimensiones en columnas queda prohibido por diseño.
```
