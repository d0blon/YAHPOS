# Editor 2D de planos de sala de ventas — revisión de la propuesta

**Estado:** futuro / investigación
**Fecha:** 2026-12-01
**Fuente:** conversación del dueño con otra IA sobre “góndolas interactivas” y planos 2D.

## 1. Qué se quiere construir

Un **editor visual 2D top-down** para dibujar la sala de ventas de una tienda:

- Vista estrictamente cenital (sin 3D).
- Grilla con snap.
- Arrastrar y soltar góndolas, muebles, máquinas de frío, cajas y muros.
- Rotar en 90°, redimensionar, mover, duplicar y bloquear.
- Pasillos como espacio libre, con medidor de distancia.
- Guardar/cargar por tienda y sucursal.
- Exportar imagen/JSON.

**No es** un planograma frontal de productos por bandeja, ni un visor 3D, ni un sistema de auditoría por cámara con IA. Esos son módulos posteriores y distintos.

## 2. Verificación de los repositorios mencionados

| Repo | Existe | Licencia | Stars | Último commit | Veredicto |
|---|---|---|---|---|---|
| `hesamuel/planogram` | Sí | Sin licencia | 3 | 2026-12 | No usable: sin licencia y es knapsack en Python, no editor. |
| `Yaseenyk/Shelfsight-AI` | **No** | — | — | — | Descartar; el repo no existe. |
| `Alijanloo/Retail-Shelf-Monitoring` | Sí | MIT | 17 | 2026-11 | Solo referencia para auditoría con cámara/YOLO; no es React ni editor 2D. |
| `cvdlab/react-planner` | Sí | MIT | 1.493 | 2019 | Obsoleto; React antiguo. No usar como base. |
| `fedepaj/arcada-planner` | Sí | MIT | 12 | 2026-03 | Referencia útil (React 18 + Konva 9 + Zustand 5). Proyecto pequeño; no copiar entero. |
| `MurtazaKafka/gaudi` | Sí | Sin licencia | 0 | 2026-11 | No usable: sin licencia. |
| `pascalorg/editor` | Sí | MIT | 25.930 | 2026-12 | Editor 3D arquitectónico AECO; sobredimensionado y fuera de alcance. |
| `rcasto123/Floorcraft` | Sí | MIT | 2 | 2026-05 | Referencia visual/técnica (React 19 + Konva 10 + Zustand 5). Muy pequeño; no es dependencia. |
| `ahmethakanbesel/floor-maker` | Sí | Sin licencia | 3 | 2026-11 | No usable: sin licencia. |
| `ShelfFoundry` (org) | Sí | MPL-2.0 / AGPL-3.0 / CC0 | 0 | — | Especificaciones y herramientas, no editor. `Burrow` es AGPL: evitar. |
| JointJS Planogram Demo | Sí | Comercial | — | — | Solo referencia visual; licencia comercial. |

**Conclusión:** no hay un repo “plug-and-play” con licencia compatible y calidad suficiente. Lo correcto es construir un módulo propio y liviano, usando esos proyectos solo como referencia.

## 3. Stack recomendado

- **Next.js 16 App Router + React 19.2.4 + TypeScript estricto.**
- **`react-konva` 19.2.x + `konva` 10** para el canvas.
  - Ojo: `react-konva@19.3.x` exige React `^19.3.0`; el proyecto tiene `19.2.4`. Fijar `react-konva@19.2.x`.
- **`zustand` 5** para estado del plano e historial undo/redo.
- **Tailwind + `lucide-react`** para toolbar, sidebar e inspector.
- **`next/dynamic` con `ssr: false`** para el componente del canvas.
- **`react-grid-layout`**: solo para un prototipo rápido de celdas; no sirve para producción porque no maneja rotación libre ni dimensiones exactas en metros.

## 4. Modelo de datos propuesto

Guardar **unidades reales (cm)**, no píxeles. El zoom y la escala son solo de render.

```sql
create table public.store_floor_plans (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  name text not null,
  width_cm integer not null check (width_cm > 0),
  depth_cm integer not null check (depth_cm > 0),
  grid_cm integer not null default 25,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  version integer not null default 1,
  layout jsonb not null default '{"fixtures":[]}'::jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, branch_id, name)
);

alter table public.store_floor_plans enable row level security;
alter table public.store_floor_plans force row level security;

create policy tenant_read on public.store_floor_plans
  for select using (store_id = auth.get_store_id());

create policy tenant_write on public.store_floor_plans
  for all using (
    store_id = auth.get_store_id()
    and auth.has_role(array['owner','admin','supervisor'])
  );
```

Tipos TypeScript:

```ts
export type FixtureType =
  | 'gondola_central'
  | 'gondola_mural'
  | 'congeladora_isla'
  | 'visicooler'
  | 'fruver'
  | 'meson'
  | 'checkout'
  | 'wall'
  | 'door'
  | 'column';

export interface FloorPlanFixture {
  id: string;
  type: FixtureType;
  code: string;
  label: string;
  x_cm: number;
  y_cm: number;
  width_cm: number;
  depth_cm: number;
  rotation: 0 | 90 | 180 | 270;
  categoryId?: string;
  locked?: boolean;
  meta?: Record<string, unknown>;
}
```

Reglas:
- `x_cm`/`y_cm` son la esquina superior izquierda **sin rotar**; el render aplica rotación sobre el centro.
- Para colisiones, si `rotation` es 90/270, intercambiar `width_cm`/`depth_cm` al calcular el AABB.
- Snap en cm: `round(v / grid_cm) * grid_cm`.
- Validar en servidor: `store_id` de la sesión, `branch_id` pertenece a la tienda, dimensiones dentro del local, sin solapamientos.

## 5. UX propuesta

- **Toolbar superior:** nombre del plano, selector de sucursal, zoom, undo/redo, grilla, regla, guardar, publicar, exportar.
- **Sidebar izquierdo:** catálogo visual con buscador y tarjetas por tipo: góndola central, mural, congeladora isla, visicooler, fruver, mesón, caja, muro, puerta.
- **Canvas central:** perímetro del local, grilla de puntos, muros, fixtures, etiquetas, tiradores de selección, regla de pasillos.
- **Inspector derecho:** nombre, código, categoría, ancho, largo, rotación, bandejas, bloqueo, eliminar.
- **Barra inferior:** coordenadas, escala, advertencia de colisión, estado de autosave.
- **Modo móvil/tablet:** visualización + edición simple; no meter toda la potencia de escritorio.

Catálogo con colores diferenciados (similar a la referencia que generó la otra IA): ámbar para góndolas secas, celeste para congeladoras, turquesa para visicoolers, verde para fruver, violeta para cajas.

## 6. Roadmap recomendado

### Fase A — MVP (1–2 semanas)
- Modelo `store_floor_plans` + RLS.
- Canvas con grilla, zoom/pan, arrastrar desde sidebar, mover, rotar 90°, redimensionar.
- Snap y colisión básica.
- Guardar/cargar JSON por sucursal.
- Exportar PNG.
- Tests de geometría y RLS.

### Fase B — Editor completo (2–3 semanas)
- Muros, puertas, columnas.
- Multiselección, duplicar, bloquear, undo/redo.
- Regla de pasillos y medidas en metros.
- Duplicar un plano entre sucursales del mismo dueño (opcional, no plantillas por rubro).
- Responsive tablet.
- Historial de versiones y publicación.

### Fase C — Integración con el negocio (posterior)
- Vincular fixture a categoría/productos.
- Ver ventas, stock y quiebres por góndola.
- Mapa de calor de ventas.
- Planograma frontal por góndola (productos en bandejas).
- Auditoría con cámara/IA (YOLO) como módulo separado.

## 7. Riesgos

1. **Licencias:** varios repos no tienen licencia o son AGPL. No copiar código sin licencia compatible.
2. **Versión de React:** `react-konva` 19.3.x no es compatible con React 19.2.4; fijar 19.2.x.
3. **Coordenadas y zoom:** el error clásico es convertir mal el puntero al hacer zoom/pan. Usar `stage.getRelativePointerPosition()` y tests.
4. **Rotación y colisiones:** rotar 90° invierte ancho/largo; el AABB debe recalcularse.
5. **Seguridad multi-tenant:** no confiar en el `store_id` del cliente; validar en servidor y RLS.
6. **Scope creep:** no mezclar plano de sala, planograma de productos, 3D y auditoría IA en el mismo MVP.
7. **Rendimiento:** no renderizar cada producto en el plano general; los fixtures son bloques.
8. **Móvil:** editar planos en celular es incómodo; priorizar tablet/desktop y dejar móvil como visor.

## 8. Estimación realista

- MVP con IA y un dev senior: **5–8 días**.
- MVP probado, con RLS, migración y tests: **1.5–2 semanas**.
- Editor completo multi-sucursal: **3–4 semanas**.
- La estimación de “1–2 días” de la otra IA es optimista; solo cubre el canvas feliz, no persistencia, permisos, tests ni UX.

## 9. Recomendación

Construir un módulo propio y pequeño con **react-konva + Zustand**, guardando el layout en `store_floor_plans` con RLS. Usar `Floorcraft` y `arcada-planner` solo como referencia visual/código MIT, nunca como dependencia. Empezar por el MVP de una sucursal y no abrir la puerta a 3D, planograma frontal o IA hasta tener el editor estable.

## 10. Decisiones del dueño (2026-12-01)

1. **Alcance:** por tienda y por sucursal. `store` = negocio/dueño; `branch` = local físico. Cada sucursal tiene su propio plano.
2. **Permisos:** owner y admin pueden editar. Los trabajadores solo ven el plano; las alertas de stock bajo son un módulo aparte, no parte del editor.
3. **Publicación:** el dueño no entendió la pregunta; se recomienda **borrador + publicado**. Mientras edita, guarda borrador (solo owner/admin); al terminar, publica y los trabajadores ven esa versión. Si no se implementa, cualquier guardado parcial queda visible y confunde al personal.
4. **Vista:** 2D top-down, sin 3D. Grilla con drag-and-drop de muebles, góndolas, congeladoras, máquinas de frío y cajas. “Vista en tercera persona” se interpreta como plano cenital, no 3D.
5. **Exportación:** el dueño no entendió la pregunta. Se recomienda **PNG** (imagen para compartir) y **PDF** (imprimir); JSON solo como respaldo interno.
6. **Plantillas:** no. Cada dueño/admin recrea su negocio desde un plano en blanco. Se puede ofrecer “duplicar plano” entre sucursales del mismo dueño, pero no plantillas por rubro.
