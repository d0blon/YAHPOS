#!/usr/bin/env node
/**
 * Verificación D-047 contra el proyecto Supabase REAL, con la anon key.
 * Es el chequeo que pide la tarjeta t_c7315633: "verificar en vivo con la anon key".
 *
 * ANTES de aplicar 047 debe fallar (y demuestra el bug):
 *   anon → 401 {"code":"42501","message":"permission denied for function get_store_id"}
 * DESPUÉS de aplicar 047 debe pasar entero:
 *   anon products/categories → 401 42501 "permission denied for table ..."
 *   anon resto de tablas     → 200 [] (RLS filtra, ya no aborta)
 *   service_role             → 200 con filas (el catálogo real sigue intacto)
 *
 * Uso:
 *   node --env-file=.env.local supabase/verify/047/run-live.mjs
 *
 * Variables: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
 *            SUPABASE_SERVICE_ROLE_KEY. No imprime claves ni datos de filas.
 */

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SVC = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!URL_BASE || !ANON) {
  console.error('Faltan NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY. Usar --env-file=.env.local');
  process.exit(2);
}

const TABLES = [
  'orders', 'order_items', 'payments', 'profiles', 'settings', 'inventory', 'branches',
  'cash_sessions', 'cash_movements', 'shifts', 'terminals', 'pos_drafts', 'ai_usage_logs',
  'pending_inventory_adjustments', 'supplier_product_mappings', 'sii_config', 'sii_documents',
  'sii_folios', 'sii_logs', 'sii_certification_cases', 'store_api_keys',
];

let failures = 0;
function check(name, cond, extra = '') {
  if (!cond) failures++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? `  → ${extra}` : ''}`);
}

const headers = (key) => ({ apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' });

async function call(path, key, opts = {}) {
  const r = await fetch(`${URL_BASE}${path}`, { headers: headers(key), ...opts });
  const text = await r.text();
  let body = text;
  try { body = JSON.parse(text); } catch {}
  return { status: r.status, body, raw: text.slice(0, 240) };
}

const msg = (res) => (res.body && typeof res.body === 'object' ? res.body.message || res.raw : res.raw);
const isFunctionDenied = (res) => res.status === 401 && res.body?.code === '42501' && /function .*get_store_id/i.test(String(msg(res)));
const isTableDenied = (res) => (res.status === 401 || res.status === 403) && res.body?.code === '42501' && /permission denied for table/i.test(String(msg(res)));

console.log('\n== 1. anon: catálogo fail-closed explícito ==');
for (const t of ['products', 'categories']) {
  const res = await call(`/rest/v1/${t}?select=*&limit=1`, ANON);
  check(`anon /${t} → 401 42501 "permission denied for table"`,
    isTableDenied(res), `${res.status} ${msg(res)}`);
}

const filtered = await call('/rest/v1/products?select=id,name,price&limit=2', ANON);
check('anon products sin filtro de tienda tampoco obtiene filas',
  isTableDenied(filtered), `${filtered.status} ${msg(filtered)}`);

const anonInsert = await call('/rest/v1/products', ANON, {
  method: 'POST',
  body: JSON.stringify({ name: 'probe-047', price: 1 }),
  headers: { ...headers(ANON), Prefer: 'return=minimal' },
});
check('anon no puede INSERTAR en products', isTableDenied(anonInsert) || anonInsert.status === 400,
  `${anonInsert.status} ${msg(anonInsert)}`);

console.log('\n== 2. anon: resto de tablas sin abortar por get_store_id() ==');
const broken = [];
for (const t of TABLES) {
  const res = await call(`/rest/v1/${t}?select=*&limit=1`, ANON);
  if (isFunctionDenied(res)) broken.push(`${t}: ${msg(res)}`);
  check(`anon /${t} no aborta por get_store_id()`, !isFunctionDenied(res), `${res.status} ${msg(res).slice(0, 60)}`);
}

console.log('\n== 3. anon: RPC y branding público ==');
const rpcStoreId = await call('/rest/v1/rpc/get_store_id', ANON, { method: 'POST', body: '{}' });
check('anon rpc get_store_id → 42501 (039/040 intactos)',
  rpcStoreId.status === 401 && rpcStoreId.body?.code === '42501', `${rpcStoreId.status} ${msg(rpcStoreId)}`);

const rpcDomain = await call('/rest/v1/rpc/get_store_by_domain', ANON, {
  method: 'POST',
  body: JSON.stringify({ p_host: 'austral-market.localhost:3000' }),
});
check('anon rpc get_store_by_domain → 200 (branding/login público sigue vivo)',
  rpcDomain.status === 200, `${rpcDomain.status} ${String(rpcDomain.raw).slice(0, 80)}`);

console.log('\n== 4. service_role: el catálogo real sigue legible (el storefront no se rompe) ==');
if (!SVC) {
  check('service_role disponible para el control positivo', false, 'SUPABASE_SERVICE_ROLE_KEY ausente');
} else {
  const stores = await call('/rest/v1/stores?select=id,slug&slug=eq.austral-market&limit=1', SVC);
  const storeId = Array.isArray(stores.body) ? stores.body[0]?.id : null;
  check('service_role resuelve la tienda austral-market', !!storeId, storeId ? storeId.slice(0, 8) + '…' : 'sin filas');

  if (storeId) {
    const prods = await call(`/rest/v1/products?select=id,name,price&store_id=eq.${storeId}&limit=2`, SVC);
    const n = Array.isArray(prods.body) ? prods.body.length : 0;
    check('service_role products de la tienda → 200 con filas', prods.status === 200 && n > 0, `${prods.status}, ${n} filas`);

    const cats = await call(`/rest/v1/categories?select=id,name&store_id=eq.${storeId}&limit=2`, SVC);
    check('service_role categories de la tienda → 200 con filas',
      cats.status === 200 && Array.isArray(cats.body) && cats.body.length > 0,
      `${cats.status}`);

    const other = await call(`/rest/v1/stores?select=id&id=neq.${storeId}&limit=1`, SVC);
    const otherId = Array.isArray(other.body) ? other.body[0]?.id : null;
    if (otherId) {
      const cross = await call(`/rest/v1/products?select=id&store_id=eq.${otherId}&limit=1`, ANON);
      check('anon no puede leer el catálogo de la otra tienda (caso negativo real)',
        isTableDenied(cross) || (cross.status === 200 && Array.isArray(cross.body) && cross.body.length === 0),
        `${cross.status} ${msg(cross).slice(0, 60)}`);
    } else {
      check('caso negativo cross-tenant', false, 'no hay segunda tienda para probar');
    }
  }
}

console.log(`\n──────── ${failures === 0 ? 'TODO OK' : failures + ' FAIL'} ────────`);
if (failures > 0) {
  console.log('Si falla sólo el bloque 1-2 con "permission denied for function get_store_id",');
  console.log('047 todavía NO está aplicada en este proyecto (es el bug reportado).');
}
process.exitCode = failures === 0 ? 0 : 1;
