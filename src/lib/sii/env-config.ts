/**
 * Contrato de variables de entorno del ambiente SII.
 *
 * Este módulo NO guarda secretos: sólo resuelve y valida nombres de variables.
 * El certificado y su contraseña se leen desde fuera del repositorio (variables
 * de entorno o secret manager) y los CAF viven cifrados en `sii_folios`.
 *
 * Precedencia del ambiente:
 *   1. `sii_config.environment` de la tienda (autoritativo por tenant, en DB).
 *   2. `SII_ENV` (default de despliegue/herramientas).
 *   3. `certification` (fallback seguro: maullín, nunca palena por accidente).
 *
 * `SII_BASE_URL` sólo debe usarse para apuntar a un proxy/mock controlado:
 * el host canónico se deriva de `SII_ENV` (`maullin` / `palena`).
 */

export type SiiEnvironment = 'certification' | 'production';

/** Hosts oficiales del SII. `maullin` certifica, `palena` produce. */
export const SII_BASE_URLS: Record<SiiEnvironment, string> = {
  certification: 'https://maullin.sii.cl',
  production: 'https://palena.sii.cl',
};

/** Directorio por defecto de CAF en disco (fuera de git, ver .gitignore). */
export const SII_DEFAULT_CAF_DIR = './certs/sii/caf';

export const SII_DEFAULT_TIMEOUT_MS = 30_000;

/** AES-256-GCM exige exactamente 32 bytes; producción falla cerrado si no calza. */
export const SII_ENCRYPTION_KEY_LENGTH = 32;

export interface SiiEnvConfig {
  environment: SiiEnvironment;
  /** URL base efectiva (sin slash final). */
  baseUrl: string;
  /** `true` cuando `SII_BASE_URL` reemplazó al host canónico. */
  baseUrlOverride: boolean;
  /** Ruta al PFX/P12 en disco; `null` si se usa base64. */
  certPath: string | null;
  /** Contraseña del PFX; `null` si la variable no está definida. */
  certPassword: string | null;
  /** PFX en base64 (CI/secret manager); `null` si se usa archivo. */
  certPfxBase64: string | null;
  certSource: 'file' | 'base64' | null;
  cafDir: string;
  rutEmisor: string | null;
  timeoutMs: number;
  encryptionKeyConfigured: boolean;
}

export interface SiiEnvDiagnostico {
  config: SiiEnvConfig;
  errores: string[];
  advertencias: string[];
}

const ALIAS_AMBIENTE: Record<string, SiiEnvironment> = {
  certification: 'certification',
  certificacion: 'certification',
  cert: 'certification',
  maullin: 'certification',
  test: 'certification',
  testing: 'certification',
  production: 'production',
  produccion: 'production',
  prod: 'production',
  palena: 'production',
};

/** Acepta `certification|production` y alias habituales (`maullin`, `prod`, …). */
export function parsearAmbiente(valor: string | null | undefined): SiiEnvironment | null {
  const limpio = String(valor ?? '').trim().toLowerCase();
  return ALIAS_AMBIENTE[limpio] ?? null;
}

/**
 * Ambiente por defecto del despliegue. `SII_ENV` inválido falla cerrado en vez
 * de caer silenciosamente a certificación o producción.
 */
export function ambientePorDefecto(env: Record<string, string | undefined> = process.env): SiiEnvironment {
  const bruto = env.SII_ENV;
  if (bruto === undefined || bruto.trim() === '') return 'certification';
  const ambiente = parsearAmbiente(bruto);
  if (!ambiente) {
    throw new Error(`SII_ENV inválido: "${bruto}". Valores aceptados: certification, production.`);
  }
  return ambiente;
}

/** RUT chileno con DV, sin puntos. `76123456-0` / `76123456-K`. */
export function normalizarRut(valor: string | null | undefined): string {
  const limpio = String(valor ?? '').replace(/[^0-9kK]/g, '').toUpperCase();
  if (limpio.length < 8) return '';
  const dv = limpio.slice(-1);
  const cuerpo = limpio.slice(0, -1);
  if (!/^\d+$/.test(cuerpo) || !/^[0-9K]$/.test(dv)) return '';
  return `${Number(cuerpo)}-${dv}`;
}

function parsearEnteroPositivo(valor: string | undefined): number | null {
  if (valor === undefined || valor.trim() === '') return null;
  const numero = Number(valor);
  return Number.isSafeInteger(numero) && numero > 0 ? numero : null;
}

/**
 * Resuelve el contrato de entorno SII a partir de `env` (por defecto `process.env`).
 * No toca disco ni red: la verificación de que el PFX abre y firma vive en
 * `scripts/sii-env-check.mjs`.
 */
export function loadSiiEnvConfig(
  env: Record<string, string | undefined> = process.env,
): SiiEnvDiagnostico {
  const errores: string[] = [];
  const advertencias: string[] = [];

  // --- Ambiente ---------------------------------------------------------
  let environment: SiiEnvironment = 'certification';
  const brutoAmbiente = (env.SII_ENV ?? '').trim();
  if (brutoAmbiente) {
    const parseado = parsearAmbiente(brutoAmbiente);
    if (parseado) {
      environment = parseado;
    } else {
      errores.push(
        `SII_ENV="${brutoAmbiente}" no es válido. Valores aceptados: certification (maullín), production (palena).`,
      );
    }
  }

  // --- URL base ---------------------------------------------------------
  let baseUrl: string = SII_BASE_URLS[environment];
  let baseUrlOverride = false;
  const brutoUrl = (env.SII_BASE_URL ?? '').trim();
  if (brutoUrl) {
    try {
      const url = new URL(brutoUrl);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        errores.push('SII_BASE_URL debe usar http(s).');
      } else {
        if (url.protocol !== 'https:') {
          advertencias.push('SII_BASE_URL usa http: sólo es aceptable para un mock local, nunca para el SII real.');
        }
        if (url.pathname !== '/' || url.search || url.hash) {
          advertencias.push('SII_BASE_URL incluye path/query/hash; se usará sólo el origen.');
        }
        const canonico = new URL(SII_BASE_URLS[environment]);
        if (url.host !== canonico.host) {
          advertencias.push(
            `SII_BASE_URL (${url.host}) no coincide con el host canónico de ${environment} (${canonico.host}).`,
          );
        }
        baseUrl = url.origin;
        baseUrlOverride = true;
      }
    } catch {
      errores.push(`SII_BASE_URL="${brutoUrl}" no es una URL válida.`);
    }
  }

  // --- Certificado ------------------------------------------------------
  const certPath = (env.SII_CERT_PATH ?? '').trim() || null;
  const certPfxBase64 = (env.SII_CERT_PFX_BASE64 ?? '').trim() || null;
  const passwordDefinida = env.SII_CERT_PASSWORD !== undefined;
  const certPassword = passwordDefinida ? String(env.SII_CERT_PASSWORD) : null;
  let certSource: SiiEnvConfig['certSource'] = null;

  if (certPfxBase64) {
    certSource = 'base64';
    if (certPath) {
      advertencias.push('SII_CERT_PATH y SII_CERT_PFX_BASE64 están definidos; se usará el base64.');
    }
  } else if (certPath) {
    certSource = 'file';
  } else {
    errores.push('Falta el certificado: defina SII_CERT_PATH (ruta al .pfx/.p12) o SII_CERT_PFX_BASE64.');
  }

  if (!passwordDefinida) {
    errores.push('Falta SII_CERT_PASSWORD. Un PFX sin contraseña no es un certificado utilizable en producción.');
  }

  // --- CAF --------------------------------------------------------------
  const cafDir = (env.SII_CAF_DIR ?? '').trim() || SII_DEFAULT_CAF_DIR;

  // --- Emisor -----------------------------------------------------------
  const rutEmisor = normalizarRut(env.SII_RUT_EMISOR) || null;
  if (!rutEmisor) {
    if ((env.SII_RUT_EMISOR ?? '').trim()) {
      errores.push(`SII_RUT_EMISOR="${env.SII_RUT_EMISOR}" no tiene formato de RUT chileno (ej. 76123456-0).`);
    } else {
      advertencias.push('SII_RUT_EMISOR no está definido: no se podrá validar que el CAF y el certificado sean del mismo emisor.');
    }
  }

  // --- Cifrado de secretos ---------------------------------------------
  const encryptionKey = env.SII_ENCRYPTION_KEY ?? '';
  const encryptionKeyConfigured = encryptionKey.length > 0;
  if (encryptionKey.length !== SII_ENCRYPTION_KEY_LENGTH) {
    const mensaje =
      `SII_ENCRYPTION_KEY debe tener exactamente ${SII_ENCRYPTION_KEY_LENGTH} caracteres ` +
      `(actual: ${encryptionKey.length}). Cifra CAF y certificado en ` +
      'sii_config/sii_folios.';
    if (environment === 'production') errores.push(mensaje);
    else advertencias.push(mensaje);
  }

  // --- Timeout ----------------------------------------------------------
  const timeoutBruto = parsearEnteroPositivo(env.SII_TIMEOUT_MS);
  const timeoutMs = timeoutBruto ?? SII_DEFAULT_TIMEOUT_MS;
  if (env.SII_TIMEOUT_MS && timeoutBruto === null) {
    errores.push(`SII_TIMEOUT_MS="${env.SII_TIMEOUT_MS}" no es un entero positivo; se usará ${SII_DEFAULT_TIMEOUT_MS}.`);
  }

  return {
    config: {
      environment,
      baseUrl,
      baseUrlOverride,
      certPath,
      certPassword,
      certPfxBase64,
      certSource,
      cafDir,
      rutEmisor,
      timeoutMs,
      encryptionKeyConfigured,
    },
    errores,
    advertencias,
  };
}

/** Lanza un error agregado si el contrato no es utilizable. */
export function assertSiiEnvConfig(env: Record<string, string | undefined> = process.env): SiiEnvConfig {
  const { config, errores } = loadSiiEnvConfig(env);
  if (errores.length > 0) {
    throw new Error(`Ambiente SII incompleto:\n${errores.map((e) => `  - ${e}`).join('\n')}`);
  }
  return config;
}

/**
 * Resumen seguro para logs: nunca incluye contraseña, PFX ni la clave de cifrado.
 */
export function redactarSiiEnvConfig(config: SiiEnvConfig): Record<string, string | number | boolean | null> {
  return {
    environment: config.environment,
    baseUrl: config.baseUrl,
    baseUrlOverride: config.baseUrlOverride,
    certSource: config.certSource,
    certPath: config.certPath,
    certPassword: config.certPassword === null ? '(no definida)' : '(definida)',
    certPfxBase64: config.certPfxBase64 === null ? '(no definido)' : '(definido)',
    cafDir: config.cafDir,
    rutEmisor: config.rutEmisor,
    timeoutMs: config.timeoutMs,
    encryptionKeyConfigured: config.encryptionKeyConfigured,
  };
}
