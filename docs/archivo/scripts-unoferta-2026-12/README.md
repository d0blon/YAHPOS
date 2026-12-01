# Scripts de un solo uso (archivados)

Estos dos scripts vivían en `scratch/` (directorio git-ignored), pero quedaron
**trackeados en git** por haber sido agregados antes de que existiera la regla
de ignorar esa carpeta. La auditoría de código muerto
(`docs/auditorias/DEAD_CODE_2026-12-01.md` §10) los marcó como ruido: no los usa
nadie, no los compila `tsc` (su `include` es `src/**` + `*.ts` de la raíz) y
aparecían en cualquier barrido del repo.

Se archivaron acá el 2026-12-01 (tarjeta `t_49b6a7d7`, infra) y se sacaron del
control de versiones en `scratch/` con `git rm`. El contenido se conserva
verbatim salvo el saneamiento descrito abajo. `scratch/` sigue git-ignored para
lo que sea efímero. Las copias se guardan con extensión `.txt` para que
`tsc`/`eslint` no las compilen ni las linten (son código archivado, no vivo).

## `get_user.ts.txt`

21 LOC. Imprime un `id` de `profiles` usando la service role key desde
`process.env` (no tiene credenciales embebidas). Sirvió para obtener un
`VALID_USER_ID` de prueba. Se puede correr con las variables de entorno
cargadas, pero no es parte de la app.

## `seed_real.js.txt`

144 LOC. Inserta un catálogo de productos de ejemplo en Supabase. Tenía la URL
del proyecto y una **publishable/anon key** hardcodeadas (claves públicas por
diseño, pero la regla del repo es no hardcodear). En esta copia archivada se
reemplazaron por `process.env.NEXT_PUBLIC_SUPABASE_URL` y
`process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY`; el resto del script quedó igual.
No se ejecutó de nuevo al archivar.

## Por qué no se dejaron con un README en `scratch/`

Porque `scratch/` es efímero y git-ignored: tener archivos trackeados dentro de
una carpeta ignorada hace que `git status` y los barridos de auditoría se
comporten distinto según quién clonó el repo. Si alguno de estos scripts vuelve
a ser útil, conviene moverlo a `scripts/` con tests y variables de entorno.

## Nota

Los logs de auditoría/CI que se generan localmente (`scratch/*.json`,
`scratch/*.md`) siguen sin versionarse; eso no cambia.
