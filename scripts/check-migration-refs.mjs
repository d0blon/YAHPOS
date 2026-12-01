#!/usr/bin/env node
/**
 * Gate de numeración de migraciones al mergear: cada rama se compara contra una base.
 *
 * `check-migration-numbering.mjs` valida un único árbol (duplicados, orden, huecos,
 * rollbacks). Lo que no puede ver es lo que rompe `db:migrate` al mergear dos ramas:
 * archivos distintos con el mismo prefijo numérico. `scripts/db-migrate.mjs` filtra
 * `!applied.has(version)` y no detecta duplicados, así que la segunda migración con el
 * mismo número **nunca corre, en silencio**.
 *
 * Modelo de comparación (leer antes de confiar en el "OK"): cada ref se compara **contra
 * la base**, no contra las demás refs. Detecta (a) números duplicados dentro de una ref y
 * (b) una ref que reusa un número que la base ya ocupa. **No** detecta que dos ramas al día
 * agreguen cada una un `053_*.sql` distinto: ese par pasa las dos y colisiona recién al
 * mergear; revisarlo a mano cuando dos PRs tocan numeración nueva.
 *
 * Uso:
 *   node scripts/check-migration-refs.mjs [--base main] [--json]
 *
 * Requiere las ramas en el clon local (`for-each-ref refs/heads refs/remotes`): es un gate
 * **pre-merge manual**, no un step de CI, porque el checkout de Actions trae una sola ref.
 *
 * Salida:
 *   - duplicados de número DENTRO de una ref  -> error (exit 1)
 *   - colisión de número con la base en una ref AL DÍA (contiene la base) -> error (exit 1)
 *   - colisión en una ref ATRASADA -> aviso (exit 0): es una pila histórica que no
 *     se debe mergear; se lista para que nadie la confunda con la canónica.
 *
 * Sólo lee `git ls-tree` / `git merge-base`: no toca el working tree ni el índice.
 */
import { execFileSync } from 'node:child_process'

const args = process.argv.slice(2)
const getArg = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const BASE = getArg('base', 'main')
const JSON_OUT = args.includes('--json')
const MIG = 'supabase/migrations/'

const git = (argv) =>
  execFileSync('git', argv, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })

function listMigrations(ref) {
  try {
    return git(['ls-tree', '--name-only', ref, MIG])
      .split(/\r?\n/)
      .filter(Boolean)
      .map((p) => p.slice(MIG.length).replace(/^.*\//, ''))
      .filter((f) => f.endsWith('.sql'))
      .sort()
  } catch {
    return null
  }
}

function isAncestor(a, b) {
  try {
    git(['merge-base', '--is-ancestor', a, b])
    return true
  } catch {
    return false
  }
}

const baseMigs = listMigrations(BASE)
if (baseMigs === null) {
  console.error(`[migration-refs] no existe la ref base "${BASE}"`)
  process.exit(2)
}

const refNames = git(['for-each-ref', '--format=%(refname:short)', 'refs/heads', 'refs/remotes'])
  .split(/\r?\n/)
  .filter(Boolean)
  .filter((r) => r !== 'origin/HEAD' && !r.endsWith('/HEAD') && r !== BASE)

const errors = []
const warnings = []
const refs = []

for (const ref of refNames) {
  const migs = listMigrations(ref)
  if (migs === null) continue // ref rota

  const seen = new Map()
  const dupes = []
  for (const f of migs) {
    const m = /^(\d{3,})_/.exec(f)
    if (!m) continue
    if (seen.has(m[1])) dupes.push(`${m[1]} (${seen.get(m[1])} / ${f})`)
    else seen.set(m[1], f)
  }
  if (dupes.length) errors.push(`${ref}: número duplicado dentro de la ref -> ${dupes.join(', ')}`)

  const upToDate = isAncestor(BASE, ref)
  const baseByNumber = new Map()
  for (const f of baseMigs) {
    const m = /^(\d{3,})_/.exec(f)
    if (m) baseByNumber.set(m[1], f)
  }
  const collisions = []
  for (const [num, file] of seen) {
    const canonical = baseByNumber.get(num)
    if (canonical && canonical !== file) collisions.push({ num, canonical, other: file })
  }
  for (const c of collisions) {
    const line = `${ref}: ${c.num} -> "${c.other}" (la base tiene "${c.canonical}")`
    if (upToDate) errors.push(`${line} [AL DÍA con ${BASE}: mergearla rompería la numeración]`)
    else warnings.push(`${line} [atrasada respecto de ${BASE}]`)
  }
  refs.push({ ref, count: migs.length, upToDate, collisions: collisions.length, dupes: dupes.length })
}

if (JSON_OUT) {
  console.log(JSON.stringify({ base: BASE, baseCount: baseMigs.length, refs, errors, warnings }, null, 2))
} else {
  const upToDateRefs = refs.filter((r) => r.upToDate)
  console.log(`[migration-refs] base=${BASE} (${baseMigs.length} migraciones) · refs analizadas=${refs.length}`)
  console.log(`[migration-refs] al día con la base: ${upToDateRefs.length}`)
  if (warnings.length) {
    console.log(`\nAvisos (${warnings.length}) — pilas históricas, NO mergear:`)
    for (const w of warnings) console.log(`  ! ${w}`)
  }
  if (errors.length) {
    console.log(`\nErrores (${errors.length}):`)
    for (const e of errors) console.log(`  x ${e}`)
  }
  console.log(errors.length ? '\nFALLA' : '\nOK: sin colisiones peligrosas ni duplicados internos')
}

process.exit(errors.length ? 1 : 0)
