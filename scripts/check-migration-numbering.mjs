#!/usr/bin/env node
/**
 * check-migration-numbering.mjs — valida la secuencia de `supabase/migrations`.
 *
 * Mismo criterio de orden que `scripts/db-migrate.mjs`:
 *   sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
 *   version = prefijo numérico del archivo
 *
 * Comprueba:
 *   1. Todo archivo tiene prefijo numérico (el runner aborta si no).
 *   2. No hay dos archivos con la misma versión. El runner NO lo detecta: una
 *      versión ya aplicada hace que `db:migrate` saltee EN SILENCIO las dos, así
 *      que un duplicado es una migración que nunca corre. Esto es bloqueante.
 *   3. La secuencia es estrictamente creciente (0 archivos fuera de orden).
 *   4. Cada migración tiene su rollback `supabase/rollbacks/<archivo>.down.sql`.
 *      Los huecos históricos (016) se reportan como informativos, no bloquean.
 *
 * Uso: node scripts/check-migration-numbering.mjs [--json]
 * Exit: 0 si no hay duplicados ni desorden (los rollbacks faltantes son aviso);
 *       1 si hay duplicados, archivos sin prefijo o secuencia no creciente.
 */
import { readdirSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'

const MIGRATIONS_DIR = resolve('supabase/migrations')
const ROLLBACKS_DIR = resolve('supabase/rollbacks')

if (!existsSync(MIGRATIONS_DIR)) {
  console.error(`no existe ${MIGRATIONS_DIR}`)
  process.exit(2)
}

const files = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))

const versionOf = (file) => {
  const m = file.match(/^(\d+)/)
  return m ? m[1] : null
}

const entries = files.map((file) => ({ file, version: versionOf(file) }))
const sinPrefijo = entries.filter((e) => !e.version).map((e) => e.file)

// Duplicados: misma versión numérica en más de un archivo.
const porVersion = new Map()
for (const e of entries) {
  if (!e.version) continue
  const key = String(Number(e.version))
  if (!porVersion.has(key)) porVersion.set(key, [])
  porVersion.get(key).push(e.file)
}
const duplicados = [...porVersion.entries()].filter(([, fs]) => fs.length > 1)

// Orden: la lista ya viene ordenada con el criterio del runner; verificar que la
// versión numérica sea estrictamente creciente en ese orden.
const fueraDeOrden = []
for (let i = 1; i < entries.length; i++) {
  const prev = Number(entries[i - 1].version)
  const cur = Number(entries[i].version)
  if (!(cur > prev)) fueraDeOrden.push(`${entries[i - 1].file} -> ${entries[i].file}`)
}

// Huecos (informativos).
const numeric = entries.map((e) => Number(e.version)).filter((n) => Number.isFinite(n))
const gaps = []
for (let i = 1; i < numeric.length; i++) {
  for (let n = numeric[i - 1] + 1; n < numeric[i]; n++) gaps.push(String(n).padStart(3, '0'))
}

// Rollbacks: <migración>.down.sql con el mismo nombre base.
const sinRollback = files.filter(
  (f) => !existsSync(join(ROLLBACKS_DIR, f.replace(/\.sql$/, '.down.sql')))
)

const ok = sinPrefijo.length === 0 && duplicados.length === 0 && fueraDeOrden.length === 0

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({
    total: files.length,
    primera: files[0],
    ultima: files[files.length - 1],
    duplicados: duplicados.map(([v, fs]) => ({ version: v, archivos: fs })),
    fuera_de_orden: fueraDeOrden,
    sin_prefijo: sinPrefijo,
    huecos: gaps,
    sin_rollback: sinRollback,
    ok,
  }, null, 2))
} else {
  console.log(`migraciones: ${files.length} (${files[0]} .. ${files[files.length - 1]})`)
  console.log(`duplicados:  ${duplicados.length}`)
  for (const [v, fs] of duplicados) console.log(`  ! version ${v}: ${fs.join(' | ')}`)
  console.log(`fuera de orden: ${fueraDeOrden.length}`)
  for (const par of fueraDeOrden) console.log(`  ! ${par}`)
  console.log(`sin prefijo numérico: ${sinPrefijo.length}${sinPrefijo.length ? ' -> ' + sinPrefijo.join(', ') : ''}`)
  console.log(`huecos (informativos): ${gaps.length}${gaps.length ? ' -> ' + gaps.join(', ') : ''}`)
  console.log(`sin rollback: ${sinRollback.length}`)
  for (const f of sinRollback) console.log(`  - ${f}`)
  console.log(ok ? '\nOK: secuencia estrictamente creciente y sin duplicados' : '\nFALLA: revisar duplicados / orden / prefijos')
}

process.exit(ok ? 0 : 1)
