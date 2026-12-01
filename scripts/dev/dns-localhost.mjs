#!/usr/bin/env node
/**
 * Resolución de `<tienda>.localhost` para el servidor de desarrollo en Windows.
 *
 * PROBLEMA (Windows 11, Node 20+): el resolver del SO resuelve `localhost`
 * (a `::1` y `127.0.0.1`) pero NO resuelve subdominios como
 * `austral-market.localhost` -> `getaddrinfo ENOTFOUND`. Chrome/Firefox sí los
 * resuelven (lo exige el spec de `.localhost`), por eso el navegador funciona
 * pero el `fetch` que hace Next desde el servidor (SSR, Server Actions, route
 * handlers) falla, y el tenant se resuelve por Host contra
 * `get_store_by_domain`, que matchea literalmente `<sub>.localhost:3000`.
 * En macOS/Linux el nsswitch/`systemd-resolved` mapea `*.localhost` a loopback,
 * así que el mismo código funciona sin hacer nada.
 *
 * SOLUCIÓN: este módulo se carga SOLO en el proceso de Node del dev server
 * (`NODE_OPTIONS=--import=./scripts/dev/dns-localhost.mjs`, ya cableado en
 * `npm run dev`) y redirige `*.localhost` a `127.0.0.1` en `dns.lookup` y
 * `dns.promises.lookup`. No toca el archivo `hosts`, no requiere admin, no
 * cambia el contrato con la API y solo afecta nombres terminados en
 * `.localhost` (nunca `localhost` a secas ni dominios reales).
 *
 * Uso como diagnóstico (no parchea nada, solo mide):
 *   node scripts/dev/dns-localhost.mjs            # o --check
 *   npm run dev:dns:check
 *
 * Docs: docs/operacion/DEV_LOCALHOST_WINDOWS.md
 */
import dns from 'node:dns';
import util from 'node:util';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

const SUFFIX = '.localhost';
const LOOPBACK = '127.0.0.1';

/** true solo para `<algo>.localhost` (con o sin punto final), nunca para `localhost`. */
function isStoreLocalhost(hostname) {
  const h = String(hostname ?? '').toLowerCase().replace(/\.$/, '');
  return h.length > SUFFIX.length && h.endsWith(SUFFIX);
}

function installPatch() {
  if (globalThis.__yahposDevLocalhostDns) return false;
  globalThis.__yahposDevLocalhostDns = true;

  const origLookup = dns.lookup.bind(dns);
  function patchedLookup(hostname, options, callback) {
    if (isStoreLocalhost(hostname)) {
      if (typeof options === 'function') return origLookup(LOOPBACK, options);
      return origLookup(LOOPBACK, options, callback);
    }
    return origLookup(hostname, options, callback);
  }
  // `net`/`undici` capturan la referencia en load-time; el `--import` corre antes,
  // así que hay que reemplazar la propiedad del módulo (no exportar de nuevo).
  dns.lookup = patchedLookup;

  const origPromisified = origLookup[util.promisify.custom];
  if (origPromisified) {
    dns.lookup[util.promisify.custom] = (hostname, options) =>
      origPromisified(isStoreLocalhost(hostname) ? LOOPBACK : hostname, options);
  }

  if (dns.promises?.lookup) {
    const origPromiseLookup = dns.promises.lookup.bind(dns.promises);
    dns.promises.lookup = (hostname, options) =>
      origPromiseLookup(isStoreLocalhost(hostname) ? LOOPBACK : hostname, options);
  }
  return true;
}

function resolveAll(hosts) {
  return Promise.all(
    hosts.map(
      (host) =>
        new Promise((resolve) => {
          dns.lookup(host, { all: true }, (err, addrs) =>
            resolve(
              err
                ? { host, ok: false, detail: err.code ?? err.message }
                : { host, ok: true, detail: addrs.map((a) => `${a.address} (v${a.family})`).join(', ') }
            )
          );
        })
    )
  );
}

function printTable(results) {
  for (const r of results) {
    console.log(`  ${r.host.padEnd(30)} ${r.ok ? r.detail : `FALLA ${r.detail}`}`);
  }
}

const invokedDirectly =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  // Ejecutado como script: diagnóstico. Solo parchea si el preload ya está activo,
  // para poder medir el resultado efectivo del dev server.
  const preloadOn = (process.env.NODE_OPTIONS ?? '').includes('dns-localhost.mjs');
  const strict = process.argv.includes('--strict');
  const hosts = [
    'localhost',
    'austral-market.localhost',
    'master.localhost',
    'austral-market.localtest.me',
    '127.0.0.1',
  ];
  const storeHosts = hosts.filter((h) => h.endsWith(SUFFIX) && !h.endsWith('.localtest.me'));

  console.log(
    `Node ${process.version} | plataforma ${process.platform} | preload: ${preloadOn ? 'ACTIVO' : 'no'}\n`
  );
  console.log('Resolver del sistema (lo que ve cualquier proceso Node sin preload):');
  printTable(await resolveAll(hosts));

  let effective = null;
  if (preloadOn) {
    installPatch();
    console.log('\nEfectivo en este proceso (con el preload de `npm run dev`):');
    effective = await resolveAll(hosts);
    printTable(effective);
  }

  const effectiveStoreOk =
    effective !== null && effective.filter((r) => storeHosts.includes(r.host)).every((r) => r.ok);
  console.log('');

  if (preloadOn && effectiveStoreOk) {
    console.log('OK: todas las <tienda>.localhost resuelven a loopback en este proceso.');
    process.exit(0);
  }
  console.log('AVISO: Windows no resuelve <tienda>.localhost en Node (esperado, no es un bug del repo).');
  console.log('  - `npm run dev` ya lo cubre: el preload vive en scripts/dev/dns-localhost.mjs.');
  console.log('  - Para otro proceso Node (script, Playwright, `next start` local):');
  console.log('      cmd:   set NODE_OPTIONS=--import=./scripts/dev/dns-localhost.mjs');
  console.log('      bash:  export NODE_OPTIONS="--import=./scripts/dev/dns-localhost.mjs"');
  console.log('  - Alternativa sin preload: usar <tienda>.localtest.me:3000 (DNS público -> 127.0.0.1).');
  console.log('  - Decisiones y alternativa hosts: docs/operacion/DEV_LOCALHOST_WINDOWS.md');
  process.exit(strict ? 1 : 0);
} else {
  installPatch();
}
