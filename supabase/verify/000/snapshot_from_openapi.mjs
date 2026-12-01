#!/usr/bin/env node
/**
 * snapshot_from_openapi.mjs — reduce el OpenAPI de PostgREST (GET /rest/v1/) a un
 * snapshot de esquema SIN datos y SIN PII, que es el insumo de `gen_baseline_000.mjs`.
 *
 * Uso:
 *   node supabase/verify/000/snapshot_from_openapi.mjs <ruta-openapi.json> [salida.json]
 *
 * Qué conserva por tabla/columna: nombre, type/format/maxLength, `required` (≈ NOT NULL),
 * `default`, marca de PK y de FK (tabla.columna destino). El OpenAPI NO expone
 * policies, índices, triggers, ACLs, CHECKs ni numeric(p,s): nada de eso se inventa acá.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const inPath = process.argv[2];
if (!inPath) {
  console.error('uso: snapshot_from_openapi.mjs <openapi.json> [salida.json]');
  process.exit(2);
}
const outPath = process.argv[3] || resolve(here, 'live-schema.snapshot.json');

const raw = readFileSync(inPath);
const spec = JSON.parse(raw.toString('utf8'));
if (spec.swagger !== '2.0' || !spec.definitions) {
  console.error('no parece el OpenAPI de PostgREST (swagger 2.0 + definitions)');
  process.exit(2);
}

const tables = {};
const tableOrder = [];
for (const [name, def] of Object.entries(spec.definitions)) {
  const required = new Set(def.required || []);
  const columns = {};
  for (const [col, p] of Object.entries(def.properties || {})) {
    const c = {
      type: p.type ?? null,
      format: p.format ?? null,
      required: required.has(col),
      pk: (p.description || '').includes('<pk/>'),
      fk: null,
      default: p.default === undefined ? null : p.default,
      hasDefault: Object.prototype.hasOwnProperty.call(p, 'default'),
    };
    if (p.maxLength) c.maxLength = p.maxLength;
    if (p.items) c.items = { type: p.items.type ?? null, format: p.items.format ?? null };
    const fk = (p.description || '').match(/<fk table='([^']+)' column='([^']+)'/);
    if (fk) c.fk = { table: fk[1], column: fk[2] };
    columns[col] = c;
  }
  tables[name] = { columns, required: [...required] };
  tableOrder.push(name);
}

const snapshot = {
  fetchedAt: process.env.OPENAPI_FETCHED_AT ?? null,
  fetchedFrom: 'GET /rest/v1/ (PostgREST OpenAPI, service_role)',
  host: spec.host ?? null,
  specVersion: `swagger ${spec.swagger}`,
  postgrestVersion: spec.info?.version ?? null,
  sourceSha256: createHash('sha256').update(raw).digest('hex'),
  tableCount: tableOrder.length,
  tableOrder,
  tables,
};
writeFileSync(outPath, JSON.stringify(snapshot, null, 2) + '\n');
console.log(`escrito ${outPath}  (${tableOrder.length} tablas, sha256 fuente ${snapshot.sourceSha256})`);
