# Propuesta: consolidación y Sprint S1 (2026-11-23)

**De:** perfil `arquitecto` · **Para:** dueño del producto · **Tarjeta:** `t_33735507`
**Análisis completo (evidencia, 68 tarjetas, 42 gaps):** [`../planes/BACKLOG_CONSOLIDADO_2026-11-23.md`](../planes/BACKLOG_CONSOLIDADO_2026-11-23.md)
**Decisiones de arquitectura:** [`../arquitectura/DECISIONES.md`](../arquitectura/DECISIONES.md)

Esta propuesta no ejecuta nada: pide **7 autorizaciones** y fija el alcance del próximo sprint.

---

## 1. Lo que encontré (en una línea cada cosa)

1. De 21 tarjetas `blocked`, **14 cayeron por crash del worker**, no por bloqueo real; 5 tienen el trabajo hecho en el árbol.
2. `main` está **7 commits adelante de `origin/main` sin push** y el checkout de trabajo está **2 commits atrás de `main`**.
3. Árbol: **35 modificados + 2 staged + 54 sin rastrear** — no es commiteable en bloque.
4. Gates hoy: `tsc` **0**, `jest` **503/510**, `build` **exit 0**. No hay fidelidad de gate porque el árbol cambia bajo los pies.
5. `043`/`044` anunciadas por `t_4823c059` **no existen** → el fix de RLS intra-tenant se perdió; sólo 2 de 31 rutas tienen gate de rol.
6. Los **7 P0** del análisis multi-tenant v1.1 no están en el tablero salvo 2; **17 de los 27 P0/P1 no tienen trabajo asignado**.
7. `D-006` es **NO-GO externo** (SII error `106` + CAF de 33/41/52/56/61), no una tarea de agente.

---

## 2. Lo que te pido autorizar

| # | Autorización | Sin esto… |
|---|---|---|
| A1 | **Commit por área + `git push`** (o al menos commit local y merge de `main` en el checkout) | El trabajo de un día vive en 89 archivos sin respaldo; un `git clean` lo borra |
| A2 | Rotar el PAT `sbp_…ff0c`, la `service_role` y el `.pfx`, y purgar el historial (`git filter-repo` + `gitleaks` en CI) | La clave sigue viva en un repo público y bypassa RLS en 36 tablas |
| A3 | Acceso a la base (PAT de Supabase **o** `psql` + password) para aplicar `040`, `041`, `042` y verificar grants | El código ya usa `041`; desplegarlo sin migrar rompe el SII |
| A4 | Parche de **1 línea** en `src/proxy.ts` (`TRUSTED_PROXY_HOPS`) | `D-008` sigue abierto: se puede saltar el rate limit de login |
| A5 | Valores reales de `NEXT_PUBLIC_ROOT_ORIGIN` / `ROOT_DOMAIN` / `SUPPORT_EMAIL` | Sin `ROOT_ORIGIN` el proxy responde 500 |
| A6 | Habilitar el RUT en el portal del SII y solicitar CAF de 33/41/52/56/61 | No se puede facturar legalmente (nada que un agente resuelva) |
| A7 | Ratificar los ADR **002** (congelar despacho), **004** (`withAuth` como matriz única) y **009** (`service_role` = plataforma) | Cada tarjeta nueva sigue aumentando el drift |

---

## 3. Sprint S1 propuesto (3 olas)

**Ola 0 — consolidar (bloqueante, 1 sesión):** commit por área → checkout al día con `main` → re-medir gates con hash y fecha.
Criterio de salida: `git status --short` sin trabajo huérfano y `HEAD` contiene `main`.

**Ola 1 — aislar (archivos disjuntos):**
- `043_rls_role_scoped_policies.sql` (una sola migración, un solo dueño): gates de rol + `REVOKE` DML en `subscriptions`/`sii_documents` + `store_api_keys` sin escritura de cliente + `handle_new_user` sin `store_id` del metadata.
- Host vs `profiles.store_id` en rutas de cliente (403 si difieren).
- Aplicar `040`/`041`/`042` (requiere A3).
- 4 suites Jest rojas + Node unificado en los 3 workflows.

**Ola 2 — fiscal:** certificación con `metadata.test=true`/folio 0, folio preasignado fail-closed, re-cifrado de CAF legacy.

**Ola 3 — cierre:** un solo veredicto GO/NO-GO (`t_5c1aa730`) sobre el árbol commiteado.

**No entra:** rediseño de las 3 superficies (el design system ya está hecho; competiría por los mismos archivos del gate),
reducción de superficie `service_role` (va después de `043`, ADR-009) y clave de cifrado por tenant (requiere ventana de re-cifrado).

---

## 4. Tarjetas que propongo crear al cerrar la Ola 0

No las creé en esta corrida **a propósito**: hay 6 auditorías corriendo desde las 19:14 sobre el mismo árbol y despachar
implementación ahora reproduce el problema que este documento diagnostica. Quedan especificadas (perfil + criterios) en
[§9 del backlog consolidado](../planes/BACKLOG_CONSOLIDADO_2026-11-23.md#9-manifest-de-tarjetas-a-crear-no-creadas-en-esta-corrida):

`043 gates de rol y RLS` · `handle_new_user sin store_id del metadata` · `host vs perfil en rutas de cliente` ·
`reducir superficie service_role` · `clave de cifrado por tenant` · `aplicar 040/041/042` · `certificación test=true` ·
`folio preasignado fail-closed`.

---

## 5. Lo que este documento no decide

- No cambia código, ni `AGENTS.md`, ni `BITACORA.md`, ni `REGISTRO_BUGS.md`.
- No fija fechas: S1 se mide en olas cerradas, no en días.
- No declara GO. El veredicto es de `t_5c1aa730`, después de la Ola 0.
