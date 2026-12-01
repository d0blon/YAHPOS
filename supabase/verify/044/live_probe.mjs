#!/usr/bin/env node
/**
 * live_probe.mjs — sonda EN VIVO del estado de Storage derivado del
 * comportamiento observable con anon key y service_role key (no hay acceso SQL
 * a `pg_policies` desde esta sesión: ver README_APPLY_044.md §1).
 *
 * Uso:
 *   node --env-file=.env.local supabase/verify/044/live_probe.mjs --phase before
 *   node --env-file=.env.local supabase/verify/044/live_probe.mjs --phase after
 *   node --env-file=.env.local supabase/verify/044/live_probe.mjs --phase after --write-probe
 *
 * --phase before : estado pre-044. Si hay objetos en store-logos, el agujero de
 *                  `public_read_store_logos` es observable con anon (200).
 * --phase after  : estado post-044. Espera anon con 0 filas y sin 200 al leer.
 * --write-probe  : sube UN objeto temporal (service_role) a store-logos, mide a
 *                  anon contra ese objeto real y lo BORRA al final, verificando
 *                  que el bucket vuelve a su conteo inicial. Requiere
 *                  autorización del dueño (escribe en producción).
 *
 * Nunca imprime claves. Sale con código 1 si el estado no coincide con --phase.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const sr = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !anon || !sr) {
  console.error('Faltan NEXT_PUBLIC_SUPABASE_URL / ANON_KEY / SERVICE_ROLE_KEY (usar --env-file=.env.local)')
  process.exit(2)
}

const argv = process.argv.slice(2)
const phaseIdx = argv.indexOf('--phase')
const phase = phaseIdx > -1 ? argv[phaseIdx + 1] : 'before'
const writeProbe = argv.includes('--write-probe')
if (!['before', 'after'].includes(phase)) {
  console.error('--phase debe ser before|after')
  process.exit(2)
}

const BUCKETS = [
  ['store-logos', true, null, null],
  ['site-assets', true, null, null],
  ['sii-xml-archive', false, null, null],
  ['invoice-files', false, 5242880, ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']],
  ['sii_files', false, null, null],
]

const results = []
const evidence = { phase, started_at: new Date().toISOString(), checks: results, buckets: [], objects: {}, anon: {}, probe: null }
function check(name, ok, detail) {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  → ${detail}`)
}
async function call(method, path, key, body) {
  const res = await fetch(`${url}${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* html de cloudflare u otro */ }
  return { status: res.status, json, text }
}
const short = (s, n = 70) => (s.length > n ? `${s.slice(0, n)}…` : s)
const encPath = (p) => p.split('/').map(encodeURIComponent).join('/')

console.log(`\n=== sonda de Storage en vivo · fase=${phase}${writeProbe ? ' + write-probe' : ''} · ${url} ===\n`)

// ── 1. buckets (service_role) ───────────────────────────────────────────────
console.log('-- 1. buckets vía service_role (GET /storage/v1/bucket) --')
const bucketsRes = await call('GET', '/storage/v1/bucket', sr)
const live = Array.isArray(bucketsRes.json) ? bucketsRes.json : []
console.log(['bucket', 'public', 'file_size_limit', 'allowed_mime_types'].join(' | '))
for (const b of [...live].sort((a, b) => a.id.localeCompare(b.id))) {
  console.log([b.id, String(b.public), String(b.file_size_limit), JSON.stringify(b.allowed_mime_types)].join(' | '))
}
evidence.buckets = live
for (const [id, pub, limit, mime] of BUCKETS) {
  const b = live.find((x) => x.id === id)
  const okPub = !!b && b.public === pub
  const okLimit = !!b && (b.file_size_limit === null ? limit === null : Number(b.file_size_limit) === limit)
  const okMime = !!b && (b.allowed_mime_types === null ? mime === null : JSON.stringify(b.allowed_mime_types) === JSON.stringify(mime))
  check(`bucket ${id} con public=${pub}, limit=${limit}, mime=${mime ? 'allowlist' : 'null'}`, okPub && okLimit && okMime,
    b ? `public=${b.public} limit=${b.file_size_limit} mime=${JSON.stringify(b.allowed_mime_types)}` : 'NO EXISTE')
}

// ── 2. objetos reales (service_role, sólo lectura; 1 nivel de drill-down) ───
console.log('\n-- 2. objetos reales por bucket (service_role) --')
for (const [id] of BUCKETS) {
  const r = await call('POST', `/storage/v1/object/list/${id}`, sr, { prefix: '', limit: 100, offset: 0 })
  const root = Array.isArray(r.json) ? r.json : []
  const folders = root.filter((o) => o.id === null || !String(o.name).includes('.')).map((o) => o.name)
  let files = root.filter((o) => !folders.includes(o.name)).map((o) => o.name)
  if (folders.length) {
    const r2 = await call('POST', `/storage/v1/object/list/${id}`, sr, { prefix: `${folders[0]}/`, limit: 100, offset: 0 })
    const deepFolders = (Array.isArray(r2.json) ? r2.json : []).filter((o) => o.id === null || !String(o.name).includes('.')).map((o) => o.name)
    const deepFiles = (Array.isArray(r2.json) ? r2.json : []).filter((o) => o.id !== null && String(o.name).includes('.')).map((o) => o.name)
    files = [...files, ...deepFiles.map((f) => `${folders[0]}/${f}`), ...folders.map((f) => `${f}/`)]
    if (deepFolders.length && evidence.objects[id] === undefined) {
      const r3 = await call('POST', `/storage/v1/object/list/${id}`, sr, { prefix: `${folders[0]}/${deepFolders[0]}/`, limit: 100, offset: 0 })
      const f3 = (Array.isArray(r3.json) ? r3.json : []).filter((o) => o.id !== null).map((o) => `${folders[0]}/${deepFolders[0]}/${o.name}`)
      files = [...files, ...f3]
    }
  }
  evidence.objects[id] = files
  console.log(`  ${id.padEnd(16)} HTTP ${r.status}  entradas=${root.length}  archivos_detectados=${files.length}${files[0] ? `  ej=${short(files[0])}` : ''}`)
}

// ── 3. comportamiento de anon (listado + lectura) ───────────────────────────
console.log('\n-- 3. comportamiento de anon (listado y lectura) --')
for (const [id] of BUCKETS) {
  const r = await call('POST', `/storage/v1/object/list/${id}`, anon, { prefix: '', limit: 100, offset: 0 })
  const n = Array.isArray(r.json) ? r.json.length : -1
  evidence.anon[id] = { status: r.status, filas_raiz: n }
  console.log(`  anon LIST  ${id.padEnd(16)} HTTP ${r.status}  filas_raiz=${n}`)
  if (id === 'store-logos') {
    if (phase === 'before') {
      // Pre-044 con el bucket vacío el agujero es latente: sólo se exige "no error".
      check('ANTES: anon LISTA store-logos sin error (agujero latente si hay objetos)',
        r.status === 200, `HTTP ${r.status} filas=${n}`)
    } else {
      check('DESPUÉS: anon LISTA store-logos -> 0 filas, sin error', r.status === 200 && n === 0, `HTTP ${r.status} filas=${n}`)
    }
  } else if (phase === 'after') {
    check(`DESPUÉS: anon LISTA ${id} -> 0 filas`, r.status === 200 && n === 0, `HTTP ${r.status} filas=${n}`)
  }
}

const realLogo = evidence.objects['store-logos']?.find((n) => n.includes('/') && !n.endsWith('/')) ?? null
if (realLogo) {
  const r = await call('GET', `/storage/v1/object/authenticated/store-logos/${encPath(realLogo)}`, anon)
  evidence.anon.lectura_store_logos = { objeto: realLogo, status: r.status }
  if (phase === 'before') {
    check('ANTES: anon LEE un objeto real de store-logos (200)', r.status === 200, `HTTP ${r.status} (${short(realLogo)})`)
  } else {
    check('DESPUÉS: anon NO lee store-logos por /object/authenticated', r.status !== 200, `HTTP ${r.status} (${short(realLogo)})`)
  }
  const pub = await call('GET', `/storage/v1/object/public/store-logos/${encPath(realLogo)}`, anon)
  check('la URL pública del bucket public=true sigue sirviendo el logo (contrato de la app)', pub.status === 200, `HTTP ${pub.status}`)
} else {
  console.log('  (store-logos sin archivos: se omite la lectura directa)')
}

for (const id of ['invoice-files', 'sii-xml-archive', 'sii_files']) {
  const obj = evidence.objects[id]?.find((n) => !n.endsWith('/'))
  if (!obj) continue
  const r = await call('GET', `/storage/v1/object/authenticated/${id}/${encPath(obj)}`, anon)
  evidence.anon[`lectura_${id}`] = { objeto: obj, status: r.status }
  check(`anon NO lee ${id} por /object/authenticated`, r.status !== 200, `HTTP ${r.status} (${short(obj)})`)
}

// ── 4. write-probe opcional (único paso que escribe; borra al final) ────────
if (writeProbe) {
  console.log('\n-- 4. write-probe: objeto temporal en store-logos (se borra al final) --')
  const initial = (evidence.objects['store-logos'] ?? []).filter((n) => !n.endsWith('/')).length
  const probeName = `_probe_044/${Date.now()}-probe.txt`
  // El endpoint de subida espera el binario en el body: se usa fetch directo.
  const res = await fetch(`${url}/storage/v1/object/store-logos/${encPath(probeName)}`, {
    method: 'POST',
    headers: { apikey: sr, Authorization: `Bearer ${sr}`, 'Content-Type': 'text/plain', 'x-upsert': 'true' },
    body: 'probe-044',
  })
  const upStatus = res.status
  console.log(`  upload service_role: HTTP ${upStatus}`)
  if (upStatus < 300) {
    const anonList = await call('POST', '/storage/v1/object/list/store-logos', anon, { prefix: '_probe_044/', limit: 10, offset: 0 })
    const anonRead = await call('GET', `/storage/v1/object/authenticated/store-logos/${encPath(probeName)}`, anon)
    const rows = Array.isArray(anonList.json) ? anonList.json.length : -1
    evidence.probe = { objeto: probeName, upload: upStatus, anon_list: anonList.status, anon_list_filas: rows, anon_read: anonRead.status }
    if (phase === 'after') {
      check('DESPUÉS: anon LISTA el prefijo del probe -> 0 filas', anonList.status === 200 && rows === 0, `HTTP ${anonList.status} filas=${rows}`)
      check('DESPUÉS: anon NO lee el probe (agujero cerrado con objeto REAL)', anonRead.status !== 200, `HTTP ${anonRead.status}`)
    } else {
      check('ANTES: anon LISTA el probe (agujero real y observable)', anonList.status === 200 && rows > 0, `HTTP ${anonList.status} filas=${rows}`)
      check('ANTES: anon LEE el probe (200)', anonRead.status === 200, `HTTP ${anonRead.status}`)
    }
    const del = await call('DELETE', `/storage/v1/object/store-logos/${encPath(probeName)}`, sr)
    const after = await call('POST', '/storage/v1/object/list/store-logos', sr, { prefix: '_probe_044/', limit: 10, offset: 0 })
    const left = Array.isArray(after.json) ? after.json.length : -1
    check('limpieza: probe borrado y prefijo vacío', del.status < 300 && left === 0, `delete HTTP ${del.status}, restantes=${left}`)
    evidence.probe.limpieza = { delete: del.status, restantes: left, archivos_iniciales: initial }
  } else {
    check('upload del probe', false, `HTTP ${upStatus}: ${up.text.slice(0, 120)}`)
  }
}

const fails = results.filter((r) => !r.ok).length
evidence.finished_at = new Date().toISOString()
evidence.fail = fails
console.log(`\n=== RESULTADO fase ${phase}: ${results.length - fails} PASS / ${fails} FAIL ===`)
console.log(`\nJSON_EVIDENCE_BEGIN\n${JSON.stringify(evidence, null, 1)}\nJSON_EVIDENCE_END`)
process.exit(fails === 0 ? 0 : 1)
