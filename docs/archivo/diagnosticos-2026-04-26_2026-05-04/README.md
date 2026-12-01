# Diagnósticos históricos (2026-04-26 a 2026-05-04)

Volcados de herramientas que estaban sueltos en la raíz del repo. Se movieron acá el
**2026-12-01** (tarea `t_88ed5c97`) para dejar la raíz presentable; no se borró ninguno.

| Archivo | Fecha | Qué es | Git |
|---|---|---|---|
| `eslint_output.json` | 2026-04-26 | Volcado JSON de ESLint (UTF-16LE) | Trackeado en HEAD |
| `eslint_output.txt` | 2026-04-26 | Volcado de texto de ESLint (UTF-16LE) | Trackeado en HEAD |
| `products_debug.json` | 2026-04-28 | Dump de productos usado para depurar el catálogo | Ignorado (`products_debug.json`) |
| `build_output.txt` | 2026-05-02 | Salida de `npm run build` / `next build` | Ignorado (`build_output.txt`) |
| `file_list.txt` | 2026-05-02 | Listado de archivos de `src/` generado con PowerShell | Ignorado (`file_list.txt`) |
| `lint_results.txt` | 2026-05-04 | Primera pasada de lint | Ignorado (`lint_results*.txt`) |
| `lint_results_v2.txt` | 2026-05-04 | Segunda pasada de lint | Ignorado (`lint_results*.txt`) |
| `lint_results_v3.txt` | 2026-05-04 | Tercera pasada de lint | Ignorado (`lint_results*.txt`) |

## Advertencia

Son **históricos**: el código cambió desde abril/mayo de 2026. No usarlos como fuente vigente ni
como evidencia de que los errores siguen existiendo. Para el estado actual, correr
`npm run lint`, `npm run typecheck` o `npm run build`. Algunos volcados contienen rutas locales
(`C:\Users\...`) y fragmentos de código; no son material para publicar.
