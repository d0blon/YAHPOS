/**
 * Esquema único de variables de entorno de YAHPOS! por entorno.
 *
 * Fuente: inventario de `process.env.*` en `src/` (22-11-2026) + `.env.example`.
 * Este archivo NO reemplaza la validación de runtime de la app; es el gate de
 * despliegue: comprueba presencia y forma antes de construir y antes de publicar.
 *
 * Niveles: 'required' | 'recommended' | 'optional' | 'unused'
 *  - required    → el deploy se aborta si falta o es inválida.
 *  - recommended → se avisa, no se aborta (con --strict sí bloquea).
 *  - optional    → informativa.
 *  - unused      → documentada en .env.example pero ningún archivo del repo la
 *                  lee (verificado con grep); se lista para no configurarla en vano.
 *
 * Modificadores ortogonales al nivel (para variables "obligatorias si existen"):
 *  - blocksWhenInvalid → si el valor está presente y no cumple el formato, el
 *    deploy se aborta aunque el nivel no sea 'required'. Un valor mal escrito es
 *    un error de configuración en cualquier entorno.
 *  - warnWhenAbsent    → entornos donde la ausencia se imprime como AVISO visible
 *    (no cambia el código de salida). Sirve para variables cuyo default del
 *    runtime es "seguro pero degradado" y conviene verlo en el gate.
 */

export const TARGETS = ['local', 'staging', 'production']

const req = (local, staging, production) => ({ local, staging, production })

/** @typedef {{name:string, level:Record<string,'required'|'recommended'|'optional'|'unused'>, secret:boolean, phase:'build'|'runtime'|'both', format?:string, minLength?:number, blocksWhenInvalid?:boolean, warnWhenAbsent?:string[], absentWarning?:string, note:string}} EnvVar */

/** @type {EnvVar[]} */
export const ENV_SCHEMA = [
  {
    name: 'NEXT_PUBLIC_SUPABASE_URL',
    level: req('required', 'required', 'required'),
    secret: false,
    phase: 'both',
    format: 'https-url',
    note: 'URL del proyecto Supabase. Se inlinea en el bundle: debe existir en el BUILD del entorno.',
  },
  {
    name: 'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    level: req('required', 'required', 'required'),
    secret: false,
    phase: 'both',
    format: 'min-length',
    minLength: 40,
    note: 'Anon key (pública por diseño, protegida por RLS). También se inlinea en el build.',
  },
  {
    name: 'SUPABASE_SERVICE_ROLE_KEY',
    level: req('required', 'required', 'required'),
    secret: true,
    phase: 'runtime',
    format: 'min-length',
    minLength: 40,
    note: 'Bypassa RLS. Solo servidor. Nunca con prefijo NEXT_PUBLIC_.',
  },
  {
    name: 'NEXT_PUBLIC_ROOT_ORIGIN',
    level: req('required', 'required', 'required'),
    secret: false,
    phase: 'both',
    format: 'origin',
    note: 'Origin raíz sin path/query/hash. Si falta o es inválida, el middleware responde 500 (fail-closed).',
  },
  {
    name: 'SECURITY_SALT',
    level: req('optional', 'required', 'required'),
    secret: true,
    phase: 'runtime',
    format: 'min-length',
    minLength: 16,
    note: 'Salt de cifrado del secreto maestro. DEBE ser estable: cambiarlo invalida todo lo cifrado con el anterior.',
  },
  {
    name: 'SII_ENCRYPTION_KEY',
    level: req('optional', 'required', 'required'),
    secret: true,
    phase: 'runtime',
    format: 'exact-length',
    minLength: 32,
    note: 'AES-256-GCM para CAF/certificados en DB. Exactamente 32 caracteres en producción; si cambia sin rotar, los PFX/CAF quedan ilegibles.',
  },
  {
    name: 'DEV_TOKEN_SECRET',
    level: req('optional', 'recommended', 'required'),
    secret: true,
    phase: 'runtime',
    format: 'min-length',
    minLength: 16,
    note: 'Firma de cookies del panel developer. Sin secreto válido, el login developer falla cerrado.',
  },
  // --- Login con Google (OAuth directo) -------------------------------------
  {
    name: 'GOOGLE_CLIENT_ID',
    level: req('optional', 'optional', 'recommended'),
    secret: false,
    phase: 'runtime',
    format: 'google-client-id',
    blocksWhenInvalid: true,
    warnWhenAbsent: ['production'],
    absentWarning:
      'sin GOOGLE_CLIENT_ID el login usa el flujo hospedado por Supabase (redirect_uri en *.supabase.co, no en yahpos.cl). Cargar el Client ID del proyecto de Google Cloud.',
    note: 'OAuth Client ID de Google (Web application). Habilita /api/auth/login y el callback directo.',
  },
  {
    name: 'GOOGLE_CLIENT_SECRET',
    level: req('optional', 'optional', 'recommended'),
    secret: true,
    phase: 'runtime',
    format: 'min-length',
    minLength: 16,
    blocksWhenInvalid: true,
    warnWhenAbsent: ['production'],
    absentWarning:
      'sin client secret el intercambio de code con Google falla (invalid_grant). Cargarlo solo en Runtime de Vercel, nunca en el repo.',
    note: 'Client secret del OAuth Client de Google. Solo servidor.',
  },
  {
    name: 'OAUTH_REDIRECT_URI',
    level: req('optional', 'optional', 'recommended'),
    secret: false,
    phase: 'runtime',
    format: 'callback-uri',
    blocksWhenInvalid: true,
    warnWhenAbsent: ['production'],
    absentWarning:
      'sin OAUTH_REDIRECT_URI se deriva <NEXT_PUBLIC_ROOT_ORIGIN>/api/auth/callback; verificá que esa URI esté registrada EXACTA en Google Cloud.',
    note: 'redirect_uri exacta registrada en Google Cloud (prod: https://yahpos.cl/api/auth/callback, local: http://localhost:3000/api/auth/callback).',
  },
  {
    name: 'SESSION_SECRET',
    level: req('optional', 'optional', 'recommended'),
    secret: true,
    phase: 'runtime',
    format: 'min-length',
    minLength: 32,
    blocksWhenInvalid: true,
    warnWhenAbsent: ['production'],
    absentWarning:
      'sin SESSION_SECRET no se puede firmar el state del login con Google y /api/auth/login responde con error de configuración. Generar con openssl rand -hex 32.',
    note: 'HMAC-SHA256 (>=32 chars) del state de OAuth (CSRF) del flujo directo con Google.',
  },
  {
    name: 'NEXT_PUBLIC_SESSION_COOKIE_DOMAIN',
    level: req('optional', 'optional', 'recommended'),
    secret: false,
    phase: 'runtime',
    format: 'cookie-domain',
    blocksWhenInvalid: true,
    warnWhenAbsent: ['production'],
    absentWarning:
      'sin NEXT_PUBLIC_SESSION_COOKIE_DOMAIN la cookie de sesión es host-only: el login en yahpos.cl no se reconoce en *.yahpos.cl. En producción: .yahpos.cl; en local: vacío.',
    note: 'Domain de las cookies de sesión (prod: .yahpos.cl para compartir con subdominios; localhost: vacío). Pública: se inlinea en el bundle del navegador.',
  },
  {
    name: 'CONSENT_HASH_SECRET',
    level: req('optional', 'optional', 'recommended'),
    secret: true,
    phase: 'runtime',
    format: 'min-length',
    minLength: 32,
    blocksWhenInvalid: true,
    warnWhenAbsent: ['production'],
    absentWarning:
      'sin pimienta HMAC no se persiste IP/UA: POST /api/consent responde 503 (fail-closed). Generar con openssl rand -hex 32 y cargarla en Vercel Runtime.',
    note: 'Pimienta HMAC-SHA256 (>=32 chars) para hashear IP y user-agent en cookie_consents. Sin ella, POST /api/consent responde 503 (fail-closed).',
  },
  {
    name: 'CRON_SECRET',
    level: req('optional', 'optional', 'recommended'),
    secret: true,
    phase: 'runtime',
    format: 'min-length',
    minLength: 16,
    blocksWhenInvalid: true,
    warnWhenAbsent: ['production'],
    absentWarning:
      'sin bearer token /api/consent/purge responde 503 y la retención de 730 días no corre. Generar con openssl rand -hex 32; Vercel Cron lo toma del entorno del deployment.',
    note: 'Bearer token del endpoint de purga por retención (/api/consent/purge). Vercel Cron lo envía como Authorization: Bearer.',
  },
  {
    name: 'UPSTASH_REDIS_REST_URL',
    level: req('optional', 'required', 'required'),
    secret: true,
    phase: 'runtime',
    format: 'https-url',
    note: 'Rate limiting distribuido. Sin Redis en producción el limitador HACE FAIL-CLOSED (login/registro bloqueados).',
  },
  {
    name: 'UPSTASH_REDIS_REST_TOKEN',
    level: req('optional', 'required', 'required'),
    secret: true,
    phase: 'runtime',
    format: 'min-length',
    minLength: 20,
    note: 'Token de Upstash. Se configura junto con la URL.',
  },
  {
    name: 'TRUSTED_PROXY_HOPS',
    level: req('optional', 'optional', 'recommended'),
    secret: false,
    phase: 'runtime',
    format: 'integer',
    blocksWhenInvalid: true,
    warnWhenAbsent: ['production'],
    absentWarning:
      'sin proxy de confianza el rate limit de auth usa un bucket global (fail-closed): al 6.º intento nadie puede autenticarse. En Vercel definir TRUSTED_PROXY_HOPS=1.',
    note: 'Saltos de proxy propios que escriben X-Forwarded-For; el rate limit toma la IP contando desde la derecha. Entero >= 1 (Vercel: 1; nginx/Cloudflare delante: +1). Sin valor o inválido, NO se confía en el header y todos comparten un bucket (fail-closed, D-008).',
  },
  {
    name: 'BLUMI_SANDBOX_URL',
    level: req('optional', 'recommended', 'required'),
    secret: false,
    phase: 'runtime',
    format: 'https-url',
    note: 'Cliente DTE Blumi: lanza error en producción si se instancia sin esta URL.',
  },
  {
    name: 'OPENAI_API_KEY',
    level: req('optional', 'optional', 'optional'),
    secret: true,
    phase: 'runtime',
    note: 'Generación de descripciones con IA. Sin key, esa función queda deshabilitada.',
  },
  {
    name: 'GEMINI_API_KEY',
    level: req('optional', 'optional', 'optional'),
    secret: true,
    phase: 'runtime',
    note: 'OCR de facturas de proveedor en /api/admin/inventory/adjustments/upload.',
  },
  {
    name: 'MASTER_KEY_ENCRYPTED',
    level: req('optional', 'optional', 'recommended'),
    secret: true,
    phase: 'runtime',
    warnWhenAbsent: ['production'],
    absentWarning:
      'sin secreto maestro cifrado el login del panel developer falla cerrado; el resto de la app opera. Cargarlo desde el gestor de secretos del deployment (nunca en el repo).',
    note: 'Legacy: respaldo del secreto de firma developer. Preferir DEV_TOKEN_SECRET.',
  },
  {
    name: 'NEXT_PUBLIC_ROOT_DOMAIN',
    level: req('optional', 'optional', 'recommended'),
    secret: false,
    phase: 'both',
    format: 'hostname',
    warnWhenAbsent: ['production'],
    absentWarning:
      'sin dominio raíz no se resuelven tiendas por dominio propio ni la verificación DNS del panel developer (/api/verify-dns responde sin target). D-001: valor pendiente del dueño; hostname sin scheme ni puerto.',
    note: 'CNAME destino del root para resolver tiendas por dominio. Sin scheme ni puerto.',
  },
  {
    name: 'NEXT_PUBLIC_SUPPORT_WHATSAPP',
    level: req('optional', 'optional', 'optional'),
    secret: false,
    phase: 'build',
    format: 'digits',
    note: 'Formato 569XXXXXXXX. Sin valor se usa un placeholder.',
  },
  {
    name: 'NEXT_PUBLIC_SUPPORT_EMAIL',
    level: req('optional', 'optional', 'recommended'),
    secret: false,
    phase: 'build',
    format: 'email',
    warnWhenAbsent: ['production'],
    absentWarning:
      'sin correo público de soporte el footer, /upgrade y el editor no muestran un email de contacto. D-001: valor pendiente del dueño.',
    note: 'Correo público de soporte (footer, upgrade, editor).',
  },
  {
    name: 'PAYMENT_PROVIDER',
    level: req('optional', 'optional', 'optional'),
    secret: false,
    phase: 'runtime',
    format: 'enum:transbank|flow',
    note: 'Proveedor por defecto del lado servidor. Las credenciales reales viven cifradas en `settings` por tienda.',
  },
  {
    name: 'DB_MODE',
    level: req('optional', 'optional', 'optional'),
    secret: false,
    phase: 'runtime',
    format: 'enum:supabase|postgres|sqlite',
    note: 'Solo informativo: /api/health lo reporta. Default supabase.',
  },
  {
    name: 'SII_ENV',
    level: req('optional', 'optional', 'optional'),
    secret: false,
    phase: 'runtime',
    format: 'enum:certification|production',
    note: 'Ambiente SII por defecto: certification → maullín, production → palena. `sii_config.environment` de cada tienda sigue mandando en el motor.',
  },
  {
    name: 'SII_BASE_URL',
    level: req('optional', 'optional', 'optional'),
    secret: false,
    phase: 'runtime',
    format: 'origin',
    note: 'Override del host SII para un proxy/mock controlado. Vacío = host canónico de SII_ENV. Sin path.',
  },
  {
    name: 'SII_CERT_PATH',
    level: req('optional', 'optional', 'optional'),
    secret: false,
    phase: 'runtime',
    note: 'Ruta al PFX/P12 de certificación para scripts de verificación. Debe estar fuera del repo (certs/ ignorado). Alternativa: SII_CERT_PFX_BASE64.',
  },
  {
    name: 'SII_CERT_PASSWORD',
    level: req('optional', 'optional', 'optional'),
    secret: true,
    phase: 'runtime',
    note: 'Contraseña del PFX. Solo secret manager o .env.local; nunca en el repo ni en logs.',
  },
  {
    name: 'SII_CERT_PFX_BASE64',
    level: req('optional', 'optional', 'optional'),
    secret: true,
    phase: 'runtime',
    note: 'PFX en base64 para CI/secret manager. Si convive con SII_CERT_PATH, gana el base64.',
  },
  {
    name: 'SII_CAF_DIR',
    level: req('optional', 'optional', 'optional'),
    secret: false,
    phase: 'runtime',
    note: 'Directorio con los CAF de certificación en disco (default certs/sii/caf). Los CAF reales viven cifrados en sii_folios.',
  },
  {
    name: 'SII_RUT_EMISOR',
    level: req('optional', 'optional', 'optional'),
    secret: false,
    phase: 'runtime',
    format: 'rut',
    note: 'RUT del emisor sin puntos (ej. 76123456-0). Cruza certificado, CAF y sii_config.rut_emisor.',
  },
  {
    name: 'SII_TIMEOUT_MS',
    level: req('optional', 'optional', 'optional'),
    secret: false,
    phase: 'runtime',
    format: 'integer',
    note: 'Timeout de red contra el SII en milisegundos (default 30000).',
  },
  {
    name: 'FLOW_SANDBOX',
    level: req('optional', 'unused', 'unused'),
    secret: false,
    phase: 'runtime',
    note: 'Legacy: las credenciales de pago se guardan cifradas en `settings`, no en el entorno.',
  },
]

const PLACEHOLDER_RE = /(your[-_ ]|<[^>]+>|change[-_]?me|xxxx|example\.(com|test)|^\.\.\.$|^changeme$)/i

export function isPlaceholder(value) {
  return !value || PLACEHOLDER_RE.test(String(value).trim())
}

/** Parser .env sin dependencias (soporta comillas, comentarios y CRLF). */
export function parseEnvFile(text) {
  const out = {}
  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const key = line.slice(0, eq).trim().replace(/^export\s+/, '')
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue
    let value = line.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    out[key] = value
  }
  return out
}

function checkFormat(spec, value) {
  const v = String(value).trim()
  if (!spec.format) return null
  switch (spec.format) {
    case 'https-url': {
      try {
        const u = new URL(v)
        if (u.protocol !== 'https:') return 'debe usar https://'
      } catch {
        return 'no es una URL válida'
      }
      return null
    }
    case 'origin': {
      try {
        const u = new URL(v)
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'debe ser http(s)://'
        if (u.pathname !== '/' || u.search || u.hash) return 'no debe incluir path, query ni hash'
      } catch {
        return 'no es una URL válida'
      }
      return null
    }
    case 'hostname': {
      if (/^[a-z]+:\/\//i.test(v)) return 'no debe incluir scheme'
      if (v.includes('/') || v.includes(':')) return 'no debe incluir path ni puerto'
      return null
    }
    case 'email':
      return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? null : 'no es un email válido'
    case 'digits':
      return /^\d{8,15}$/.test(v) ? null : 'debe ser solo dígitos (ej. 56912345678)'
    case 'rut':
      return /^\d{1,8}-[\dkK]$/.test(v) ? null : 'formato esperado: 76123456-0 (sin puntos, con guion)'
    case 'integer':
      return /^\d+$/.test(v) && Number(v) > 0 ? null : 'debe ser un entero positivo'
    case 'google-client-id':
      return /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/i.test(v)
        ? null
        : 'no parece un OAuth Client ID de Google (.apps.googleusercontent.com)'
    case 'callback-uri': {
      try {
        const u = new URL(v)
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'debe ser http(s)://'
        if (u.search || u.hash) return 'no debe incluir query ni hash'
        if (!u.pathname.endsWith('/api/auth/callback')) return 'debe apuntar a /api/auth/callback (coincidencia EXACTA con Google Cloud)'
      } catch {
        return 'no es una URL válida'
      }
      return null
    }
    case 'cookie-domain': {
      const domain = v.replace(/^\./, '')
      if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(domain)) {
        return 'debe ser solo un dominio sin scheme, puerto ni path (ej. .yahpos.cl)'
      }
      if (domain.toLowerCase() === 'localhost' || domain.toLowerCase().endsWith('.localhost')) {
        return 'en localhost la cookie debe ser host-only: deja la variable vacía'
      }
      return null
    }
    case 'min-length':
      return v.length >= (spec.minLength ?? 1) ? null : `largo mínimo ${spec.minLength}`
    case 'exact-length':
      return v.length === (spec.minLength ?? 0) ? null : `debe tener exactamente ${spec.minLength} caracteres`
    default:
      if (spec.format.startsWith('enum:')) {
        const allowed = spec.format.slice(5).split('|')
        return allowed.includes(v) ? null : `valores permitidos: ${allowed.join(', ')}`
      }
      return null
  }
}

/**
 * Valida un mapa de variables contra el esquema para un entorno.
 * @param {Record<string,string|undefined>} env
 * @param {string} target
 * @param {{strict?:boolean}} [options] strict: los 'recommended' que falten o
 *   estén mal también bloquean (equivale a `check-env.mjs --strict`).
 * @returns {{target:string, strict:boolean, ok:boolean, rows:Array, missingRequired:string[], invalidRequired:string[], strictBlocking:string[], warnings:Array<{name:string,message:string}>}}
 */
export function validateEnv(env, target, { strict = false } = {}) {
  if (!TARGETS.includes(target)) {
    throw new Error(`Entorno desconocido: ${target}. Usar uno de: ${TARGETS.join(', ')}`)
  }
  const rows = []
  for (const spec of ENV_SCHEMA) {
    const level = spec.level[target]
    const raw = env[spec.name]
    const value = typeof raw === 'string' ? raw.trim() : ''
    const present = value.length > 0
    let status
    let problem = null

    if (level === 'unused') {
      status = present ? 'unused-set' : 'unused'
    } else if (!present) {
      status = level === 'required' ? 'missing' : 'absent'
    } else if (isPlaceholder(value)) {
      status = 'placeholder'
      problem = 'valor de ejemplo/placeholder'
    } else {
      problem = checkFormat(spec, value)
      status = problem ? 'invalid' : 'ok'
    }
    rows.push({
      name: spec.name,
      level,
      status,
      problem,
      secret: spec.secret,
      phase: spec.phase,
      note: spec.note,
      length: value.length,
      blocksWhenInvalid: Boolean(spec.blocksWhenInvalid),
      warnWhenAbsent: Array.isArray(spec.warnWhenAbsent) && spec.warnWhenAbsent.includes(target),
    })
  }

  const invalidStatuses = new Set(['invalid', 'placeholder'])
  const blocks = (row) => row.level === 'required' || row.blocksWhenInvalid

  const missingRequired = rows.filter((r) => r.status === 'missing' && r.level === 'required').map((r) => r.name)
  const invalidRequired = rows
    .filter((r) => invalidStatuses.has(r.status) && blocks(r))
    .map((r) => `${r.name} (${r.problem})`)

  const blockedNames = new Set([
    ...missingRequired,
    ...rows.filter((r) => invalidStatuses.has(r.status) && blocks(r)).map((r) => r.name),
  ])

  // --strict: los 'recommended' pasan a bloquear, incluida su ausencia.
  const strictRows = strict
    ? rows.filter(
        (r) =>
          r.level === 'recommended' &&
          !blockedNames.has(r.name) &&
          (r.status === 'absent' || r.status === 'missing' || invalidStatuses.has(r.status))
      )
    : []
  const strictBlocking = strictRows.map(
    (r) => `${r.name} (${r.status === 'absent' ? 'falta' : `${r.status}${r.problem ? `: ${r.problem}` : ''}`})`
  )
  const strictBlockedNames = new Set(strictRows.map((r) => r.name))

  // Una ausencia que --strict convierte en bloqueante no debe seguir marcada
  // como aviso en la tabla (el aviso aplica solo cuando no bloquea).
  for (const row of rows) {
    if (!strictBlockedNames.has(row.name)) continue
    if (row.status === 'absent') row.status = 'missing'
    row.warnWhenAbsent = false
  }

  // Ausencias declaradas como aviso visible (no afectan el código de salida).
  const warnings = rows
    .filter((r) => r.status === 'absent' && r.warnWhenAbsent && !blockedNames.has(r.name) && !strictBlockedNames.has(r.name))
    .map((r) => ({
      name: r.name,
      message: describeAbsentWarning(r.name, target),
    }))

  return {
    target,
    strict,
    ok: missingRequired.length === 0 && invalidRequired.length === 0 && strictBlocking.length === 0,
    rows,
    missingRequired,
    invalidRequired,
    strictBlocking,
    warnings,
  }
}

function describeAbsentWarning(name, target) {
  const spec = ENV_SCHEMA.find((s) => s.name === name)
  const detail = spec?.absentWarning || spec?.note || 'sin valor no se aplica la configuración recomendada.'
  return `${name} ausente en ${target}: ${detail}`
}

export function maskValue(value) {
  if (!value) return ''
  const v = String(value)
  if (v.length <= 8) return '********'
  return `${v.slice(0, 4)}…${v.slice(-2)} (${v.length} chars)`
}

export function formatReport(report, { showValues = false, env = {} } = {}) {
  const icon = {
    ok: 'OK  ',
    missing: 'FALTA',
    absent: '--  ',
    invalid: 'MAL ',
    placeholder: 'PLACE',
    'unused-set': 'OJ O',
    unused: 'n/a ',
    'warn-absent': 'AVISO',
  }
  const lines = []
  lines.push(`Entorno: ${report.target}  |  resultado: ${report.ok ? 'PASS' : 'FAIL'}`)
  lines.push('')
  lines.push('variable'.padEnd(34) + 'nivel'.padEnd(13) + 'fase'.padEnd(9) + 'estado'.padEnd(7) + (showValues ? 'valor' : ''))
  lines.push('-'.repeat(showValues ? 96 : 70))
  for (const r of report.rows) {
    const status = r.status === 'absent' && r.warnWhenAbsent ? 'warn-absent' : r.status
    const detail = r.status === 'invalid' || r.status === 'placeholder' ? `  ← ${r.problem}` : ''
    lines.push(
      r.name.padEnd(34) +
        r.level.padEnd(13) +
        r.phase.padEnd(9) +
        (icon[status] ?? status).padEnd(7) +
        (showValues ? maskValue(env[r.name]) : '') +
        detail
    )
  }
  const strictBlocking = report.strictBlocking ?? []
  if (report.missingRequired.length || report.invalidRequired.length || strictBlocking.length) {
    lines.push('')
    lines.push('BLOQUEANTES:')
    for (const m of report.missingRequired) lines.push(`  - falta ${m}`)
    for (const m of report.invalidRequired) lines.push(`  - inválida ${m}`)
    for (const m of strictBlocking) lines.push(`  - [strict] ${m}`)
  }
  const warnings = report.warnings ?? []
  if (warnings.length) {
    lines.push('')
    lines.push('AVISOS (no bloquean el deploy):')
    for (const w of warnings) lines.push(`  - ${w.message}`)
  }
  const unusedSet = report.rows.filter((r) => r.status === 'unused-set').map((r) => r.name)
  if (unusedSet.length) {
    lines.push('')
    lines.push(`Aviso: configuradas pero sin uso en el código: ${unusedSet.join(', ')}`)
  }
  return lines.join('\n')
}
