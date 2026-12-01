# Descartados (código que no se versionó)

Archivo de código que existió solo en el working tree compartido y que, por
decisión de una tarjeta, **no** se versiona. Se guarda como `.txt` para que
`tsc`/`eslint` no lo compilen ni lo linten, y para dejar rastro de qué se
descartó y por qué.

## `2026-12-01-src-lib-redis.ts.txt`

- **Origen:** `src/lib/redis.ts` (30 LOC), no trackeado en git.
- **Qué era:** un wrapper `getRedis()`/`redis` sobre `@upstash/redis` que leía
  `UPSTASH_REDIS_REST_URL`/`_TOKEN` y tiraba `Error` si faltaban.
- **Por qué se descartó (tarjeta `t_49b6a7d7`):**
  1. Cero importadores (grep repo-wide de `lib/redis` y del nombre `getRedis`).
  2. `src/lib/ratelimit.ts` ya instancia su propio cliente Upstash con la misma
     configuración, y además define el comportamiento correcto: fail-closed en
     producción, limitador en memoria en desarrollo y fallback si Redis falla.
     Tener dos caminos para el mismo cliente invita a que se desincronicen
     (uno tira excepción, el otro degrada).
  3. Era trabajo local sin commit: no hay historia que preservar.
- **Cómo revivirlo:** si hace falta un cliente Redis genérico (caché, no solo
  rate limiting), el punto de partida correcto es extraer el cliente de
  `ratelimit.ts` a un módulo y que `ratelimit.ts` lo consuma — no mantener dos
  archivos. Ese cambio toca rate limiting (zona sensible: auth) y merece su
  propia tarjeta con tests.
