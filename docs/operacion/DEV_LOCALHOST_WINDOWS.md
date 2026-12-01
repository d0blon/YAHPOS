# `<tienda>.localhost` en Windows: por qué el SSR falla y cómo se resuelve

**Estado:** vigente · **Verificado:** 2026-11-23, Windows 11, Node v24.14.1, Next 16.4.6
**Tareas:** `t_b7273615` (arreglo del SSR de `/producto/[slug]`), `t_80ea5f5a` (este documento)

---

## 1. Síntoma

En Windows, entrando por `http://austral-market.localhost:3000`:

- El catálogo, `/buscar` y `/categoria` funcionan (el `fetch` lo hace el navegador).
- `/producto/[slug]` responde **307 a `/`** aunque el producto exista.

En el log del server:

```
[apiFetch] Error en /products: [TypeError: fetch failed] {
  [cause]: Error: getaddrinfo ENOTFOUND austral-market.localhost
      code: 'ENOTFOUND', syscall: 'getaddrinfo', hostname: 'austral-market.localhost'
}
```

## 2. Causa

**Node en Windows no resuelve subdominios de `localhost`.** El resolver del SO
(`getaddrinfo`) resuelve `localhost` → `::1` / `127.0.0.1`, pero para
`austral-market.localhost` devuelve `ENOTFOUND`. Verificado:

```
localhost                  -> ::1 (v6), 127.0.0.1 (v4)
austral-market.localhost   -> ENOTFOUND
master.localhost           -> ENOTFOUND
```

Dos cosas hacen que esto duela:

1. **Chrome/Firefox sí resuelven `*.localhost`** a loopback (lo exige el spec de
   `.localhost`), así que el bug solo aparece en el `fetch` del servidor
   (SSR, `generateMetadata`, Server Actions, route handlers internos).
2. **macOS y Linux sí lo resuelven** (nsswitch / `systemd-resolved` mapea
   `*.localhost` a loopback), y producción resuelve por DNS real
   (`<slug>.yahpos.cl`). O sea: el código está bien; solo Windows dev queda afuera.

El tenant se resuelve por Host contra `get_store_by_domain`, que matchea
**literalmente** `<sub>.localhost:3000` (y `<sub>.localtest.me:3000`), así que en
dev el puerto **3000 no es negociable**: `supabase/migrations/038_multi_tenant_hardening.sql:100-105`
y `032_sii_db_fixes.sql:91-95`.

## 3. Decisión

**Se resuelve en el proceso de Node del dev server**, con un resolver local
inyectado por `--import` y cableado en `npm run dev`:

```
scripts/dev/dns-localhost.mjs   →   NODE_OPTIONS=... --import=./scripts/dev/dns-localhost.mjs
```

El módulo reemplaza `dns.lookup` (y `dns.promises.lookup`) para que **cualquier
nombre terminado en `.localhost`** —salvo `localhost` a secas— resuelva a
`127.0.0.1`. Eso es exactamente lo que hace el resolver del SO en macOS/Linux:
misma semántica, sin inventar nada específico de YAHPOS.

### Por qué esta y no las otras

| Opción | Veredicto | Motivo |
|---|---|---|
| **(a) Entradas en `hosts`** (`127.0.0.1 austral-market.localhost`) | Válida, **documentada como alternativa** | Requiere admin una vez, hay que repetirla por cada tienda nueva y no la puede automatizar cualquiera del equipo. Sirve además para `curl`/Playwright, que no pasan por Node. |
| **(b) Proxy/DNS local** (dnsmasq, Proxifier, etc.) | Descartada | Instalar un servicio en cada máquina de desarrollo para un problema que se arregla en 20 líneas de JS. |
| **(b-variante) Resolver local en el proceso Node** ← **elegida** | **Elegida** | Sin admin, sin servicios, sin estado, sin tocar el sistema, sin cambiar el contrato de la API. Se activa solo en `npm run dev`. |
| **(c) SSR sin depender del DNS del tenant** (`API_BASE_URL` + header de tenant) | Descartada | Cambia el contrato con `src/lib/api.ts` / todas las rutas, agrega un segundo camino de resolución de tenant que solo existe en dev, y rompe la paridad con producción (donde el Host **es** el tenant). Arreglar el DNS es de menor riesgo y deja el código igual en todos los entornos. |

### Alternativa sin tocar el repo: `.localtest.me`

El RPC ya acepta `<sub>.localtest.me:3000` y `localtest.me` es un DNS público
con wildcard a `127.0.0.1`. Verificado en esta máquina:

```
austral-market.localtest.me -> 127.0.0.1 (desde Node, sin preload)
GET /producto/<slug> con Host: austral-market.localtest.me:3000 -> 200
```

Sirve como plan B cuando no se quiere usar el preload (p. ej. para probar desde
un script suelto). Contra: depende de DNS público (sin internet no resuelve).

## 4. Cómo se usa

```bash
npm run dev              # ya trae el preload: el SSR resuelve las tiendas
npm run dev:dns:check    # diagnóstico: qué resuelve el SO y qué resuelve el preload
```

`dev:dns:check` muestra dos tablas (resolver del sistema vs. efectivo con el
preload) y sale 0. Con `--strict` sale 1 si el preload no está activo, para poder
usarlo en un gate.

Para **otros procesos Node** que también hablen con `<tienda>.localhost:3000`
(scripts propios, Playwright con `request`, `next start` local):

```bash
# cmd
set NODE_OPTIONS=--import=./scripts/dev/dns-localhost.mjs
# bash
export NODE_OPTIONS="--import=./scripts/dev/dns-localhost.mjs"
```

El `NODE_OPTIONS` se hereda a los procesos hijos que lanza Next, así que alcanza
con exportarlo en el shell que arranca el server.

## 5. Qué hace y qué no hace

- **No** toca `C:\Windows\System32\drivers\etc\hosts` ni necesita elevación.
- **No** cambia el contrato de `src/lib/api.ts` ni el `Host` que ve la app.
- **No** afecta dominios reales: solo reescribe nombres que terminan en
  `.localhost` (y deja `localhost` intacto, que ya resuelve bien).
- **No** hace falta en el navegador (Chrome ya resuelve) ni en producción.
- Si Next cambia a renderizar el SSR en worker threads con su propio contexto,
  hay que revisar que el preload llegue a ese hilo (hoy el render corre en el
  proceso principal: verificado con Next 16 dev).

## 6. Alternativa (a): entradas en `hosts` (manual, requiere admin)

Útil si querés que **todo** el sistema (curl, Postman, Playwright, cualquier
runtime) resuelva las tiendas. Una vez por máquina, y de nuevo por cada tienda
nueva. En PowerShell **como Administrador**:

```powershell
$hosts = "$env:WINDIR\System32\drivers\etc\hosts"
@(
  '127.0.0.1 austral-market.localhost',
  '127.0.0.1 master.localhost'
) | ForEach-Object {
  if (-not (Select-String -Path $hosts -SimpleMatch $_ -Quiet)) { Add-Content -Path $hosts -Value $_ }
}
ipconfig /flushdns
```

Comprobar: `npm run dev:dns:check` debe mostrar las tiendas resolviendo en la
tabla del **resolver del sistema** (sin preload).

> **No verificado en este equipo:** la sesión que escribió este documento no
> tiene elevación, así que las entradas de `hosts` no se probaron acá. El
> mecanismo (Node consultando el `hosts` de Windows) es el estándar de
> `getaddrinfo`, pero la prueba real quedó pendiente.

## 7. Evidencia de la verificación (2026-11-23)

Servidor: `npm run dev` en el puerto 3000, `Host` inyectado con `curl -H`.
Slug: `7802900002220-1-1-soprole-natural-endulzado-155-g`.

| Escenario | Resultado |
|---|---|
| `npm run dev:dns:check` (sin preload) | `austral-market.localhost` y `master.localhost` → `FALLA ENOTFOUND` |
| `dev:dns:check` (con preload) | ambas → `127.0.0.1 (v4)` |
| **Control:** `next dev` **sin** preload, `Host: austral-market.localhost:3000` | **307** `location: /` + log `getaddrinfo ENOTFOUND austral-market.localhost` |
| **Con el preload de `npm run dev`**, mismo request | **200**, 78.232 B, `<title>1+1 Soprole Natural Endulzado 155 g \| YAHPOS!</title>` |
| `Host: austral-market.localtest.me:3000` | **200**, 78.232 B (DNS público, sin preload también funciona) |
| `Host: tienda-no-existe.localhost:3000` | **307** `location: /` (fail-closed, esperado) |
| `Host: localhost:3000` (host raíz) | **307** `location: /` (fail-closed, esperado) |

## 8. Referencias

- `scripts/dev/dns-localhost.mjs` — preload + diagnóstico.
- `package.json` → `dev` (cableado) y `dev:dns:check`.
- `src/app/(shop)/producto/[slug]/page.tsx` — `getRequestOrigin()` (t_b7273615):
  el SSR deriva el origin de la request y lo pasa a `getProductBySlug(slug, origin)`.
- `supabase/migrations/038_multi_tenant_hardening.sql:100-105` — dominios que
  matchean en dev: `<sub>.localhost:3000` y `<sub>.localtest.me:3000`.
