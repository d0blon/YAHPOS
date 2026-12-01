# Auditoría de UI — estado previo y handoff

Fecha: 2026-11-23. Medición con `grep` sobre `src/app/{admin,(pos),(shop)}` y
`src/components/{admin,pos,shop}`. Los conteos son una foto y derivan con el trabajo en curso.

## 1. Hallazgos de la auditoría

| Síntoma | Evidencia | Impacto |
| --- | --- | --- |
| Primitivas casi no usadas | ~137 `<button>` crudos vs 37 imports de `Button`; 25 `<input>` crudos vs 22 de `Input` | cada superficie reimplementa hover/focus/disabled |
| Overlays duplicados | 32 bloques `fixed inset-0` con 20 combinaciones distintas de backdrop (`bg-black/40…80`, `bg-gray-*`, `bg-surface-*`) | sin focus trap ni scroll lock en la mayoría |
| Escala de radios caótica | `rounded-xl` 328, `rounded-full` 309, `rounded-2xl` 265, `rounded-lg` 124, `rounded-3xl` 117, `rounded-md` 24 | sin jerarquía visual entre control / card / modal |
| Estados sin token | `bg-emerald-*` 119 vs `bg-green-*` 55 (mismo significado), `bg-red-*` 124 vs `bg-rose-*` 59 | dos verdes y dos rojos para lo mismo |
| Sin primitiva de tabla | 12 archivos con `<table>` a mano | cabeceras, zebra y densidad inconsistentes |
| Toasts dispersos | 47 archivos importan `sonner` directo | imposible cambiar proveedor o estilo |
| Config Tailwind muerta | `tailwind.config.ts` existía sin `@config` en `globals.css` (Tailwind v4 no lo carga) | ver abajo |

### Bugs reales encontrados (y corregidos)

1. **`animate-in` no compilaba.** 62 usos en 33 archivos dependían de `tailwindcss-animate`, que
   sólo estaba registrado en el `tailwind.config.ts` muerto. Las entradas de modales nunca
   animaron. Ahora se carga con `@plugin "tailwindcss-animate"` en `globals.css`.
2. **`font-heading` no compilaba.** 34 usos de la clase, pero `--font-heading` sólo existía como
   variable CSS suelta, fuera de `@theme`. Ahora genera utilidad.
3. **`destructive` no pasaba AA.** `hsl(0,84%,60%)` con texto blanco = **3.78:1**. Corregido a
   `hsl(0,84%,45%)` = **5.42:1**.
4. **`Button isLoading` no deshabilitaba.** `disabled={isLoading || props.disabled}` se pisaba con
   el spread posterior de `props`; el doble click en cobros era posible. Corregido.
5. **Tokens en dos lugares contradictorios.** `tailwind.config.ts` definía colores/radios/sombras
   que Tailwind v4 ignoraba; `globals.css` definía otros. Se eliminó el config.
6. **Falta de `aria-invalid`.** `Input` recibía `error` y pintaba texto rojo, pero no exponía el
   error a lectores de pantalla.

## 2. Tokens (una sola fuente)

`src/app/globals.css` → bloque `@theme`, más `:root` / `.dark` para los valores HSL.

Añadido: fuentes (`--font-sans/heading/mono`), escala de texto (`text-display/title/label`),
radios semánticos (`control/surface/panel/pill`), elevación (`shadow-e1…e4`), densidad táctil
(`--spacing-touch: 44px`, `--spacing-touch-lg: 56px`), contenedores (`max-w-shell/pos`),
breakpoints (`xs`, `3xl`), easings (`ease-out-quart`, `ease-spring`) y los pares semánticos
`success` / `warning` / `info` / `destructive` en versión sólida y `-subtle`.

**Contraste:** la suite `src/components/ui/__tests__/contrast-tokens.test.ts` recorre 40 pares
(20 por tema) y falla si alguno baja de 4.5:1. Estado actual: 40/40 PASS.

## 3. Primitivas

Nuevas: `select`, `table`, `modal`, `toast` (+`AppToaster`), `skeleton`, `field`, `index.ts` (barrel).
Reescritas sobre tokens: `button`, `input`, `textarea`, `badge`, `card`, `dialog`.
Compatibilidad: se conservaron todas las variantes y props existentes (`glass`, `asChild`,
`isLoading`, variantes `glass-*`), y `Card.glass` sigue funcionando como alias de `variant="glass"`.

## 4. Pilotos migrados (validan el patrón)

| Archivo | Superficie | Qué valida |
| --- | --- | --- |
| `src/components/admin/SectionCard.tsx` | admin | `Card` + tokens de texto; header reutilizable |
| `src/components/pos/WeightInputModal.tsx` | POS | `Modal` (focus trap/Escape) + `Button size="touch-lg"`; lógica de balanza intacta |
| `src/components/shop/NewsletterForm.tsx` | shop | `Field`/`Input`/`Button` + `toast` del barrel |

## 5. Handoff — qué reemplazar por superficie

### Admin
- `src/components/admin/SectionCard.tsx` ✅ migrado. El resto de páginas de `src/app/admin/*`
  deben usar `SectionCard`/`Card` en vez de `div` con `flat-card` o `rounded-xl border` propios.
- 41 `<button>` crudos (28 en páginas, 13 en componentes) → `Button`.
- 16 `<input>` crudos → `Input` dentro de `Field`.
- `src/components/admin/ProductModal.tsx`, `ForceClosureModal.tsx`,
  `DesignWishlistModal.tsx`, `PendingAdjustmentsTab.tsx` y
  `src/app/admin/facturacion/**` tienen overlays propios → `Modal`.
- 12 archivos con `<table>` (`clientes`, `productos`, `reportes`, `facturacion`,
  `sii/InvoiceHistoryTable`, …) → `Table*` + `TableEmpty`.
- `text-gray-400/500` para subtítulos → `text-muted-foreground` (falla AA/legibilidad en dark).

### POS
- `src/components/pos/WeightInputModal.tsx` ✅ migrado (referencia de patrón).
- 65 `<button>` crudos, targets de 32–40 px → `Button size="touch"`/`"touch-lg"` (44/56 px).
- Overlays propios en `PaymentModal`, `CashOpeningModal`, `DailyClosureModal`,
  `CashMovementModal`, `CustomerModal`, `ManagerPinModal`, `SalesHistoryModal`,
  `PosSettingsModal`, `MovementReceiptModal`, `PosReceiptModal` → `Modal`.
- Colores de estado del ticket (`emerald`/`red`/`orange`) → `Badge`/`text-*` semánticos.
- `PosReceiptModal` y el ticket usan `<table>` propio → `Table`.

### Shop
- `src/components/shop/NewsletterForm.tsx` ✅ migrado (referencia de patrón).
- `src/app/(shop)/page.tsx` → `ZonaNewsletter` es un duplicado sin migrar del piloto: inputs y
  botón crudos, y `text-gray-900` sobre `bg-brand-primary/5` deja el título **ilegible en dark**
  (verificado en screenshot). Reemplazar el bloque por `<NewsletterForm />`.
- 31 `<button>` crudos y 5 `<input>` crudos → `Button` / `Input`.
- `ProductCard`, `ProductCardSuper`, `ProductDetails` hardcodean `bg-amber-500`, `bg-rose-500`,
  `bg-emerald-500` y `text-gray-*` → variantes de `Badge` y tokens de texto.
- `Header`, `Footer`, `BottomNav`, `TrustStrip`, `ShopBackdrop` → validar dark mode con tokens.

### Transversal
- 47 archivos importan `toast` desde `"sonner"` → importar desde `@/components/ui`.
- 62 clases `animate-in` ahora compilan; revisar duraciones en modales POS (deben ser ≤ 200 ms).
- `src/app/(shop)/page.tsx` usa `style={{ fontFamily: 'var(--font-heading)' }}` en 9 títulos →
  reemplazar por la clase `font-heading`.

## 6. Riesgos / pendientes conocidos

- `npx tsc --noEmit` sale 0 con el `tsconfig.json` canónico (el que excluye `__tests__`). Sobre un
  HEAD sin el WIP de las otras tarjetas hay 65 errores preexistentes (tests de `src/app/api/**`,
  `DocumentTabs`, `products/route.ts`, `sii/documentos/route.ts`); **ninguno** cae en archivos de
  este cambio. `npm run build` (con ese WIP) sale exit 0.
- `rounded-xl`/`rounded-2xl` siguen existiendo (escala nativa) para no romper 700+ usos; la regla
  nueva es usar `rounded-control|surface|panel` en código nuevo.
- El `--radius` global antiguo se eliminó: si algún CSS externo lo consumía, debe usar
  `--radius-surface`.
