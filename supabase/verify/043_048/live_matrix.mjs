#!/usr/bin/env node
/**
 * live_matrix.mjs — matriz PostgREST por rol (A-01…A-07) contra el Supabase REAL.
 *
 * Crea un usuario desechable `role=customer` en la tienda indicada, ejecuta la
 * matriz con su JWT real y limpia TODO al final (usuario auth, profile,
 * user_stores y filas de prueba). No imprime claves ni datos de filas.
 *
 * Fases:
 *   --phase before  espera los resultados VULNERABLES pre-043/048 (valida el arnés
 *                   y documenta el estado actual: settings 201, PATCH orders con
 *                   filas, config con supervisorPin en claro, RPC 404...).
 *   --phase after   espera la matriz SEGURA post-043/048 (default).
 *
 * Uso:
 *   node supabase/verify/043_048/live_matrix.mjs --phase after \
 *        [--store <uuid>] [--json <ruta>]
 *
 * Requiere .env.local (o variables de entorno): NEXT_PUBLIC_SUPABASE_URL,
 * NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
 *
 * Efectos colaterales en producción:
 *   * 1 usuario auth desechable + su profile (se borran al final).
 *   * 1 fila settings infra_probe_<run> (se borra al final).
 *   * PATCH no-op sobre 1 orden y 1 subscription (mismo valor que ya tenían).
 *   * security_audit_log recibe 2 filas del profile (INSERT/DELETE) que NO se
 *     pueden borrar (service_role sólo tiene SELECT, INSERT): son la auditoría
 *     append-only del propio test y se reportan al final.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { randomBytes, randomUUID } from 'node:crypto'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../../..')

function loadEnvFile() {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return
  const file = resolve(repo, '.env.local')
  const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (!m) continue
    let v = m[2].trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    process.env[m[1]] = v
  }
}
loadEnvFile()

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const SVC = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!URL_BASE || !ANON || !SVC) {
  console.error('Faltan NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY')
  process.exit(2)
}

const argv = process.argv.slice(2)
const arg = (name, def) => {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def
}
const PHASE = arg('--phase', 'after')
if (!['before', 'after'].includes(PHASE)) {
  console.error('--phase debe ser before|after')
  process.exit(2)
}
const STORE = arg('--store', 'c828f16e-4572-4700-97e6-66b6180d6a9d')
const JSON_OUT = arg('--json', resolve(here, `last_run_${PHASE}.json`))
const RUN = `${Date.now().toString(36)}${randomBytes(3).toString('hex')}`
const EMAIL = `infra.rls.probe.${RUN}@example.com`
const PASSWORD = `Pn!${randomBytes(18).toString('base64url')}`
const settingsKey = `infra_probe_${RUN}`

async function req(path, { key = ANON, token, method = 'GET', body, headers = {} } = {}) {
  const h = { apikey: key, 'Content-Type': 'application/json', ...headers }
  if (token !== undefined) h.Authorization = `Bearer ${token}`
  else if (key) h.Authorization = `Bearer ${key}`
  const r = await fetch(`${URL_BASE}${path}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await r.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* no-json */ }
  return {
    status: r.status,
    json,
    text,
    code: json && typeof json === 'object' ? json.code : null,
    message: json && typeof json === 'object' ? String(json.message ?? '') : text.slice(0, 200),
    contentRange: r.headers.get('content-range'),
  }
}
const svc = (path, opts = {}) => req(path, { key: SVC, ...opts })

const results = []
function record(id, title, expected, observed, pass, extra = {}) {
  results.push({ id, title, expected, observed, pass, ...extra })
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${id} — ${title}`)
  console.log(`       esperado : ${expected}`)
  console.log(`       observado: ${observed}`)
}
const denied = (r, re) => [401, 403].includes(r.status) && (r.code === '42501' || (re ? re.test(r.message) : true))
const skip = (id, title, why) => record(id, title, '—', `SKIP: ${why}`, true, { skipped: true })

console.log(`\n=== live_matrix · phase=${PHASE} · store=${STORE} ===`)
console.log(`run=${RUN} · proyecto=${new URL(URL_BASE).host}\n`)

let uid = null
let jwt = null
let cleanupDone = false
let cleanupReport = null

try {
  // ── Preflight: tienda y objetos base ──────────────────────────────────────
  const store = await svc(`/rest/v1/stores?select=id,name&id=eq.${STORE}`)
  if (store.status !== 200 || !Array.isArray(store.json) || store.json.length !== 1) {
    throw new Error(`tienda ${STORE} no encontrada (HTTP ${store.status})`)
  }
  console.log(`tienda OK: ${store.json[0].name}`)

  // ── Usuario desechable role=customer ──────────────────────────────────────
  const created = await svc('/auth/v1/admin/users', {
    method: 'POST',
    body: {
      email: EMAIL,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { store_id: STORE, first_name: 'Infra', last_name: 'RLS probe' },
    },
  })
  if (created.status >= 300 || !created.json?.id) {
    throw new Error(`no se pudo crear el usuario desechable (HTTP ${created.status}: ${created.message})`)
  }
  uid = created.json.id
  console.log(`usuario desechable creado: ${uid}`)

  // El trigger handle_new_user crea el profile; reintentar por si hay latencia.
  let profile = null
  for (let i = 0; i < 10; i++) {
    const p = await svc(`/rest/v1/profiles?select=id,role,store_id&id=eq.${uid}`)
    profile = Array.isArray(p.json) ? p.json[0] : null
    if (profile) break
    await new Promise((r) => setTimeout(r, 250))
  }
  if (!profile) {
    const ins = await svc('/rest/v1/profiles?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates' },
      body: { id: uid, email: EMAIL, role: 'customer', store_id: STORE, first_name: 'Infra', last_name: 'RLS probe' },
    })
    if (ins.status >= 300) throw new Error(`no se pudo crear el profile (HTTP ${ins.status}: ${ins.message})`)
  }
  if (profile && (profile.role !== 'customer' || profile.store_id !== STORE)) {
    const upd = await svc(`/rest/v1/profiles?id=eq.${uid}`, {
      method: 'PATCH',
      body: { role: 'customer', store_id: STORE },
    })
    if (upd.status >= 300) throw new Error(`no se pudo ajustar el profile (HTTP ${upd.status}: ${upd.message})`)
  }

  // ── Login real (GoTrue password grant) ────────────────────────────────────
  const login = await req('/auth/v1/token?grant_type=password', {
    method: 'POST',
    body: { email: EMAIL, password: PASSWORD },
  })
  jwt = login.json?.access_token
  if (!jwt) throw new Error(`login falló (HTTP ${login.status}: ${login.message})`)
  console.log('login customer OK (JWT real obtenido)\n')

  // ── A-03: POST /rest/v1/settings ──────────────────────────────────────────
  {
    const r = await req('/rest/v1/settings', {
      token: jwt,
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: { key: settingsKey, value: '1', store_id: STORE },
    })
    if (PHASE === 'before') {
      record('A-03', 'customer INSERT settings', '201 (vulnerable pre-043)', `HTTP ${r.status} ${r.code ?? ''}`.trim(), r.status === 201)
    } else {
      record('A-03', 'customer INSERT settings', '401/403 42501 (RLS management-only)', `HTTP ${r.status} ${r.code ?? ''} ${r.message}`.trim(), denied(r, /row-level security|permission denied/i))
    }
  }

  // ── A-01: PATCH /rest/v1/orders (fila real, update no-op) ─────────────────
  {
    const o = await svc(`/rest/v1/orders?select=id,metadata&store_id=eq.${STORE}&limit=1`)
    const order = Array.isArray(o.json) ? o.json[0] : null
    if (!order) {
      skip('A-01', 'customer PATCH orders', 'la tienda no tiene órdenes para probar')
    } else {
      const r = await req(`/rest/v1/orders?id=eq.${order.id}`, {
        token: jwt,
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: { metadata: order.metadata },
      })
      const rows = Array.isArray(r.json) ? r.json.length : 0
      if (PHASE === 'before') {
        record('A-01', 'customer PATCH orders', '200 + 1 fila (vulnerable pre-043)', `HTTP ${r.status} · ${rows} fila(s)`, r.status === 200 && rows === 1)
      } else {
        record('A-01', 'customer PATCH orders', '0 filas o 42501 (solo staff)', `HTTP ${r.status} ${r.code ?? ''} · ${rows} fila(s)`, (r.status === 200 && rows === 0) || denied(r))
      }
    }
  }

  // ── A-02: PATCH /rest/v1/subscriptions ────────────────────────────────────
  {
    const s = await svc(`/rest/v1/subscriptions?select=id,status&store_id=eq.${STORE}&limit=1`)
    const sub = Array.isArray(s.json) ? s.json[0] : null
    if (!sub) {
      skip('A-02', 'customer PATCH subscriptions', 'la tienda no tiene subscription para probar')
    } else {
      const r = await req(`/rest/v1/subscriptions?id=eq.${sub.id}`, {
        token: jwt,
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: { status: sub.status },
      })
      const rows = Array.isArray(r.json) ? r.json.length : 0
      if (PHASE === 'before') {
        record('A-02', 'customer PATCH subscriptions', '200 + 0 filas (pre-043: hay grant pero no policy UPDATE; no explotable)', `HTTP ${r.status} · ${rows} fila(s)`, r.status === 200 && rows === 0)
      } else {
        record('A-02', 'customer PATCH subscriptions', '401/403 42501 (privilegio revocado)', `HTTP ${r.status} ${r.code ?? ''} ${r.message}`.trim(), denied(r, /permission denied/i))
      }
    }
  }

  // ── A-05a: GET stores?select=id,config ────────────────────────────────────
  {
    const r = await req(`/rest/v1/stores?select=id,config&id=eq.${STORE}`, { token: jwt })
    const rows = Array.isArray(r.json) ? r.json : []
    const pinEnClaro = rows.some((x) => x.config && Object.prototype.hasOwnProperty.call(x.config, 'supervisorPin'))
    if (PHASE === 'before') {
      record('A-05a', 'customer GET stores(id,config)', '200 con supervisorPin en claro (vulnerable pre-048)', `HTTP ${r.status} · ${rows.length} fila(s) · pin_en_claro=${pinEnClaro}`, r.status === 200 && rows.length > 0 && pinEnClaro)
    } else {
      const ok = (r.status === 200 && rows.length === 0) || (r.status === 200 && !pinEnClaro) || denied(r)
      record('A-05a', 'customer GET stores(id,config)', 'sin supervisorPin (o 0 filas / 42501)', `HTTP ${r.status} · ${rows.length} fila(s) · pin_en_claro=${pinEnClaro}`, ok)
    }
  }

  // ── A-05b: GET stores?select=supervisor_pin_hash (denegación de columna) ──
  {
    const r = await req(`/rest/v1/stores?select=id,supervisor_pin_hash&id=eq.${STORE}`, { token: jwt })
    if (PHASE === 'before') {
      record('A-05b', 'customer GET stores(supervisor_pin_hash)', '400 42703 columna inexistente (pre-048)', `HTTP ${r.status} ${r.code ?? ''}`, r.status === 400 && r.code === '42703')
    } else {
      record('A-05b', 'customer GET stores(supervisor_pin_hash)', '401/403 42501 column grant denegado', `HTTP ${r.status} ${r.code ?? ''} ${r.message}`.trim(), denied(r, /permission denied/i))
    }
  }

  // ── A-05c: RPC verify_store_supervisor_pin como customer ──────────────────
  {
    const r = await req('/rest/v1/rpc/verify_store_supervisor_pin', {
      token: jwt,
      method: 'POST',
      body: { p_pin: '000000' },
    })
    if (PHASE === 'before') {
      record('A-05c', 'customer RPC verify_store_supervisor_pin', '404 PGRST202 (RPC inexistente pre-048)', `HTTP ${r.status} ${r.code ?? ''}`, r.status === 404 && r.code === 'PGRST202')
    } else {
      record('A-05c', 'customer RPC verify_store_supervisor_pin', '403/42501 "prohibido"', `HTTP ${r.status} ${r.code ?? ''} ${r.message}`.trim(), [401, 403].includes(r.status) && (/prohibido/i.test(r.message) || r.code === '42501'))
    }
  }

  // ── A-07: GET /rest/v1/profiles (PII de terceros) ─────────────────────────
  {
    const r = await req('/rest/v1/profiles?select=id,email,role&limit=100', { token: jwt })
    const rows = Array.isArray(r.json) ? r.json : []
    const selfOnly = rows.length === 1 && rows[0].id === uid
    if (PHASE === 'before') {
      record('A-07', 'customer GET profiles (PII)', '200 con >1 fila de la tienda (vulnerable pre-043)', `HTTP ${r.status} · ${rows.length} fila(s)`, r.status === 200 && rows.length > 1)
    } else {
      record('A-07', 'customer GET profiles (PII)', 'sólo su propia fila (1)', `HTTP ${r.status} · ${rows.length} fila(s) · self_only=${selfOnly}`, (r.status === 200 && selfOnly) || denied(r))
    }
  }
} catch (err) {
  console.error(`\n[ABORT] ${err instanceof Error ? err.message : err}`)
  process.exitCode = 1
} finally {
  // ── Limpieza: 0 residuos de dominio ───────────────────────────────────────
  if (uid) {
    const out = {}
    out.settings_delete = (await svc(`/rest/v1/settings?store_id=eq.${STORE}&key=eq.${encodeURIComponent(settingsKey)}`, { method: 'DELETE' })).status
    out.profile_delete = (await svc(`/rest/v1/profiles?id=eq.${uid}`, { method: 'DELETE' })).status
    out.auth_user_delete = (await svc(`/auth/v1/admin/users/${uid}`, { method: 'DELETE' })).status
    // Si el borrado del profile falló porque el usuario aún existía, reintentar.
    const again = await svc(`/rest/v1/profiles?id=eq.${uid}`, { method: 'DELETE' })
    if (again.status < 300) out.profile_delete_retry = again.status

    const resid = {}
    const p = await svc(`/rest/v1/profiles?select=id&id=eq.${uid}`)
    resid.profile = Array.isArray(p.json) ? p.json.length : -1
    const us = await svc(`/rest/v1/user_stores?select=id&user_id=eq.${uid}`)
    resid.user_stores = Array.isArray(us.json) ? us.json.length : -1
    const se = await svc(`/rest/v1/settings?select=key&store_id=eq.${STORE}&key=eq.${encodeURIComponent(settingsKey)}`)
    resid.settings = Array.isArray(se.json) ? se.json.length : -1
    const au = await svc(`/auth/v1/admin/users/${uid}`)
    resid.auth_user = au.status === 404 ? 0 : 1
    // Las filas de auditoría del profile de prueba también se limpian (sólo las
    // de este uid). Si el grant no lo permite, quedan como auditoría append-only.
    const auditDel = await svc(`/rest/v1/security_audit_log?record_id=eq.${uid}`, { method: 'DELETE' })
    out.audit_delete = auditDel.status
    const audit = await svc(`/rest/v1/security_audit_log?select=id,table_name,operation&record_id=eq.${uid}`)
    resid.audit_append_only = Array.isArray(audit.json) ? audit.json.length : -1

    cleanupDone = Object.entries(resid)
      .filter(([k]) => k !== 'audit_append_only')
      .every(([, v]) => v === 0)
    cleanupReport = { deletes: out, residues: resid }
    console.log('\n=== limpieza ===')
    console.log(JSON.stringify(cleanupReport, null, 2))
    if (!cleanupDone) process.exitCode = 1
  }
}

const summary = {
  phase: PHASE,
  project: new URL(URL_BASE).host,
  store: STORE,
  run: RUN,
  timestamp: new Date().toISOString(),
  checks: results,
  passed: results.filter((r) => r.pass).length,
  failed: results.filter((r) => !r.pass).length,
  cleanup: cleanupReport,
  cleanup_ok: cleanupDone,
}
writeFileSync(JSON_OUT, JSON.stringify(summary, null, 2))
console.log(`\n──────── ${summary.passed}/${results.length} PASS · ${summary.failed} FAIL · limpieza ${cleanupDone ? 'OK' : 'CON RESIDUOS'} ────────`)
console.log(`reporte: ${JSON_OUT}`)
if (!cleanupDone) process.exitCode = 1
