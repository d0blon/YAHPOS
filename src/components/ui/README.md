# YAHPOS! UI — reglas de uso

Primitivas compartidas por **admin**, **POS** y **shop**. Una sola fuente de tokens:
`src/app/globals.css`. No existe `tailwind.config.ts` (Tailwind v4 lo ignoraba; ver `AUDIT.md`).

## Importar siempre desde el barrel

```tsx
// ✅
import { Button, Card, CardContent, Input, Modal, Table, toast } from "@/components/ui";

// ❌ imports relativos frágiles / deep imports
import { Button } from "../../components/ui/button";
```

El barrel (`index.ts`) es el contrato estable: mover o dividir archivos no rompe consumidores.

## Tokens

Nunca escribas colores crudos (`bg-emerald-500`, `text-gray-500`, `#4b0082`). Usa la intención:

| Necesidad | Clases |
| --- | --- |
| Superficies | `bg-background`, `bg-card`, `bg-muted`, `bg-surface-100…250` |
| Texto | `text-foreground`, `text-muted-foreground` |
| Marca (tenant) | `bg-brand-primary`, `bg-brand-accent`, `text-brand-700` |
| Estados | `success`, `warning`, `info`, `destructive` — cada uno con `-foreground` y variante `-subtle` |
| Radios | `rounded-control` (controles), `rounded-surface` (cards), `rounded-panel` (modales), `rounded-pill` |
| Elevación | `shadow-e1` … `shadow-e4` |
| Tipografía | `font-sans`, `font-heading`, `text-display`, `text-title`, `text-label` |
| Movimiento | `ease-out-quart`, `ease-spring`; duraciones: `duration-150/200/300` |
| Táctil (POS) | `h-touch` / `min-h-touch` (44 px), `h-touch-lg` (56 px) |
| Layout | `max-w-shell`, `max-w-pos`, breakpoints `xs:`, `3xl:` |

### Contrato de colores semánticos

Cada intención define dos pares, ambos ≥ 4.5:1 (WCAG AA):

- `bg-{intent}` + `text-{intent}-foreground` → relleno sólido (botones, badges).
- `bg-{intent}-subtle` + `text-{intent}-subtle-foreground` → relleno tenue (filas, avisos).

Para texto sobre el fondo de página usa `text-{intent}-subtle-foreground`, **no** el sólido.
Verificación obligatoria al tocar `globals.css`:

```bash
npx jest src/components/ui/__tests__/contrast-tokens.test.ts
# (también corre en `npm test`; falla si algún par baja de 4.5:1)
```

## Primitivas

| Componente | Cuándo | Nota |
| --- | --- | --- |
| `Button` | toda acción | variantes de intención; `size="touch"` en POS; `isLoading` ya deshabilita y marca `aria-busy` |
| `Input` / `Textarea` / `Select` | campos | `error` setea `aria-invalid` + `aria-describedby`; `size="touch"` en POS |
| `Field`, `FieldLabel`, `FieldHint`, `FieldError` | composición de formularios | label visible siempre (nunca solo placeholder) |
| `Card` + `CardHeader/Title/Description/Content/Footer` | contenedores | `variant`: `flat` / `elevated` / `interactive` / `glass` |
| `Badge` | estados y etiquetas | `variant` sólida o `-subtle`; `size="sm"` para tablas |
| `Table*` + `TableEmpty` | grillas de datos | `Table` ya aporta scroll horizontal; números con `text-right tabular-nums` |
| `Modal` | diálogos | overlay, focus trap, Escape, scroll lock. No reimplementar `fixed inset-0` |
| `Dialog*` | layouts no estándar | solo si `Modal` no alcanza |
| `toast` + `AppToaster` | notificaciones | importar `toast` de aquí, no de `"sonner"`; `AppToaster` se monta una vez en `layout.tsx` |
| `Skeleton` | carga | replicar el tamaño final para evitar layout shift |

## Reglas duras

1. Un componente nuevo entra en `components/ui` + barrel; si es específico de una superficie,
   compón las primitivas pero no dupliques estilos.
2. Prohibido `fixed inset-0` manual, `bg-white dark:bg-gray-900`, `text-gray-400/500` y
   variantes de color crudas: usan tokens que fallan en dark mode.
3. Targets táctiles ≥ 44 px en POS (`size="touch"`), ≥ 56 px para acciones de cobro.
4. Todo control interactivo necesita nombre accesible (label o `aria-label`) y foco visible.
5. Respetar `prefers-reduced-motion` (ya global); no desactivar animaciones con `duration-0`.

## GSAP y transiciones CSS: nunca sobre el mismo nodo

Un nodo animado por GSAP **no** puede declarar en su transición CSS las mismas propiedades que
GSAP escribe (`opacity`, `transform`, `visibility`). Con la transición activa el navegador
devuelve valores intermedios, `.from()` deduce mal el estado final y el tween termina
escribiendo su propio estado inicial: el nodo queda invisible (`opacity: 0`) con
`progress = 1`. Ocurrió dos veces: `.glass-card` (t_9ce6ae08) y `.premium-card` /
`.floating-header` (t_76cd48a5). `transition: all` incluye `transform` y `opacity`, así que
**`transition-all` sobre un nodo con `useGSAP` es siempre un bug**, aunque hoy "se vea".

```css
/* ✅ sólo lo que cambia por CSS (:hover, [data-state], scroll) */
.card { transition: border-color .3s ease, background-color .3s ease, box-shadow .3s ease; }

/* ❌ */
.card { transition: all .5s; }
```

Reglas operativas:

1. Listá propiedades explícitas; en Tailwind usá `transition-colors`, `transition-transform`,
   `transition-opacity` o `transition-[padding,box-shadow]`. Nunca `transition-all`.
2. Si el nodo necesita **hover con `transform`** y **reveal con GSAP**, separá los nodos: el
   wrapper lo anima GSAP (sin transición CSS) y el hijo hace el hover.
   Ejemplo: `Footer.tsx` → `.footer-feature` (GSAP: `y`/`opacity`) > `.premium-card` (hover).
3. Para reveals de entrada preferí `fromTo` con valores explícitos (`{ y: 0, opacity: 1 }`)
   en vez de `.from()`: no depende del estilo computado.
4. Las clases de movimiento del design system (`.premium-card`, `.glass-card`,
   `.floating-header`, `.flat-card`) transicionan sólo color/sombra/borde/`transform` del
   hover. No les agregues `opacity` ni las uses como target de GSAP.

Ver `AUDIT.md` para el inventario de duplicados y la lista de reemplazo por superficie.
