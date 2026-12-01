#!/usr/bin/env node
/**
 * Gate: ningún archivo versionado puede importar un módulo que NO esté en git.
 *
 * El caso que este gate existe para atrapar (t_3e781c35, sale de t_b73681a7):
 * el archivo está en disco porque otra rama lo dejó ahí, pero nunca se commiteó
 * ni se pusheó. Entonces `tsc`, `jest` y `next build` pasan en local y el build
 * explota recién en un clon limpio (CI, otra máquina, otra rama).
 *
 * Cómo funciona:
 *   1. Universo de "está versionado" = ÍNDICE de git (`git ls-files --cached`),
 *      no el disco. "Está en disco" no es "está en git": ese es el bug.
 *   2. Recorre `src/` (configurable con --root) y extrae los imports con el
 *      parser de TypeScript (`ts.preProcessFile`), no con regex: los comentarios,
 *      los strings con globs y el texto JSX con apóstrofes (`Don't`) hacen que
 *      una regex vea imports falsos o pierda imports reales.
 *   3. Resuelve los alias leyendo `tsconfig.json` con la API de TS (soporta
 *      `paths`, `baseUrl`, `extends` y comentarios) + extensión implícita +
 *      `index.*`, igual que `moduleResolution: bundler`.
 *
 * Salida — una línea por hallazgo, pensada para grepear:
 *
 *   tracked -> untracked  <importador>  ->  <especificador>  (detalle del destino)
 *
 * Falla sólo cuando el IMPORTADOR está versionado y el destino no: al clonar el
 * repo el import queda colgado y el build se rompe. Si el importador tampoco
 * está versionado, los dos viajan juntos (o no viaja ninguno) y se reporta INFO.
 *
 * Códigos de salida:
 *   0  sin imports colgantes
 *   1  hay imports colgantes (`tracked -> untracked`)
 *   2  error de entorno (no es repo git, no hay src/, falta typescript, tsconfig roto)
 *
 * Uso:
 *   node scripts/check-dangling-imports.mjs [--root <dir>]... [--json] [--quiet]
 */

import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const FAILING_LABEL = "tracked -> untracked";

/** Extensiones que TS/Next resuelven sin que el import las escriba. */
const RESOLVE_EXTENSIONS = [
  "",
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
];
/** Extensiones "de archivo completo": si el import las trae, no se le agrega otra. */
const EXPLICIT_EXTENSIONS = new Set([
  ...RESOLVE_EXTENSIONS.slice(1),
  ".css",
  ".scss",
  ".sass",
  ".less",
  ".svg",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".avif",
  ".ico",
  ".woff",
  ".woff2",
  ".ttf",
  ".otf",
  ".mp4",
  ".webm",
  ".pdf",
]);
/** Extensiones que se escanean como fuentes (incluye .d.ts). */
const SOURCE_EXTENSIONS = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
/** Directorios que nunca se recorren. */
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", ".turbo", "coverage"]);

function loadTypeScript() {
  try {
    return createRequire(import.meta.url)("typescript");
  } catch {
    const err = new Error(
      "falta el paquete `typescript`: el gate usa su parser de imports. Corré `npm ci` (o `npm install`) antes."
    );
    err.code = 2;
    throw err;
  }
}

/**
 * Lee `paths` + `baseUrl` resolviendo `extends` y comentarios, con la API de TS.
 * Devuelve [{ pattern, prefix, wildcard, base, targets: [...] }].
 */
export function loadAliases(ts, repoRoot) {
  const aliases = [];
  for (const name of ["tsconfig.json", "jsconfig.json"]) {
    const file = path.join(repoRoot, name);
    if (!fs.existsSync(file)) continue;
    const read = ts.readConfigFile(file, ts.sys.readFile);
    if (read.error) {
      throw new Error(
        `tsconfig ilegible (${name}): ${ts.flattenDiagnosticMessageText(read.error.messageText, " ")}`
      );
    }
    const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, repoRoot, {}, file);
    const hardErrors = (parsed.errors ?? []).filter(
      (e) => e.category === ts.DiagnosticCategory.Error
    );
    if (hardErrors.length > 0) {
      throw new Error(
        `tsconfig inválido (${name}): ${ts.flattenDiagnosticMessageText(
          hardErrors[0].messageText,
          " "
        )}`
      );
    }
    const options = parsed.options ?? {};
    const base = options.baseUrl ?? options.pathsBasePath ?? repoRoot;
    for (const [pattern, targets] of Object.entries(options.paths ?? {})) {
      if (!Array.isArray(targets) || targets.length === 0) continue;
      aliases.push({
        pattern,
        prefix: pattern.includes("*") ? pattern.slice(0, pattern.indexOf("*")) : pattern,
        wildcard: pattern.includes("*"),
        base,
        targets,
      });
    }
  }
  return aliases;
}

/**
 * Candidatos absolutos para un especificador.
 * Devuelve [] si es un paquete de node_modules, un builtin o algo que no
 * corresponde resolver (el gate sólo audita lo que se resuelve a un archivo).
 */
export function candidatePaths(specifier, importer, aliases) {
  const clean = specifier.replace(/[?#].*$/, "");
  if (!clean) return [];
  if (clean.startsWith(".")) return [path.resolve(path.dirname(importer), clean)];
  const out = [];
  for (const alias of aliases) {
    if (alias.wildcard) {
      if (!clean.startsWith(alias.prefix)) continue;
      const rest = clean.slice(alias.prefix.length);
      for (const target of alias.targets) {
        out.push(path.resolve(alias.base, String(target).replace("*", rest)));
      }
    } else if (clean === alias.pattern) {
      for (const target of alias.targets) out.push(path.resolve(alias.base, target));
    }
  }
  return out;
}

/** Variantes que prueba el resolver de TS: archivo exacto, con extensión, index.* */
function fileVariants(absBase) {
  const ext = path.extname(absBase).toLowerCase();
  const variants = [];
  if (ext && EXPLICIT_EXTENSIONS.has(ext)) {
    variants.push(absBase);
  } else {
    for (const extension of RESOLVE_EXTENSIONS) variants.push(absBase + extension);
  }
  for (const extension of RESOLVE_EXTENSIONS.slice(1)) {
    variants.push(path.join(absBase, `index${extension}`));
  }
  return variants;
}

function walk(dir, out = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(full, out);
    } else if (entry.isFile() && SOURCE_EXTENSIONS.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function toPosix(value) {
  return value.replaceAll("\\", "/");
}

function isFile(abs) {
  try {
    return fs.statSync(abs).isFile();
  } catch {
    return false;
  }
}

/** Corre el gate y devuelve el reporte (no llama a process.exit: es testeable). */
export function check({ repoRoot, roots = ["src"], ts } = {}) {
  const repo = path.resolve(repoRoot ?? process.cwd());
  const typescript = ts ?? loadTypeScript();

  let trackedRaw;
  try {
    trackedRaw = execFileSync("git", ["ls-files", "-z", "--cached"], {
      cwd: repo,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (err) {
    const e = new Error(`no se pudo leer el índice de git en ${repo}: ${err.message}`);
    e.code = 2;
    throw e;
  }
  const tracked = new Set(trackedRaw.split("\0").filter(Boolean).map(toPosix));

  const aliases = loadAliases(typescript, repo);
  const rootsAbs = roots.map((root) => path.resolve(repo, root));
  const existingRoots = rootsAbs.filter((root) => fs.existsSync(root));
  if (existingRoots.length === 0) {
    const e = new Error(`no existe ninguno de los roots a escanear: ${roots.join(", ")}`);
    e.code = 2;
    throw e;
  }

  const sources = existingRoots.flatMap((root) => walk(root));
  const dangling = [];
  const untrackedOnly = [];
  let specifiers = 0;

  for (const file of sources) {
    const relImporter = toPosix(path.relative(repo, file));
    const importerTracked = tracked.has(relImporter);
    const source = fs.readFileSync(file, "utf8");
    // Parser de TS: ignora comentarios y strings, y ve import/export/require/import().
    const { importedFiles } = typescript.preProcessFile(source, true, true);

    for (const { fileName: specifier } of importedFiles) {
      if (!specifier || specifier.startsWith("node:")) continue;
      const bases = candidatePaths(specifier, file, aliases);
      if (bases.length === 0) continue; // paquete de node_modules / builtin
      specifiers++;

      const variants = bases.flatMap(fileVariants);
      const relVariants = variants.map((variant) => toPosix(path.relative(repo, variant)));
      if (relVariants.some((variant) => tracked.has(variant))) continue; // destino versionado: OK

      const onDisk = variants.find(isFile);
      const detail = onDisk
        ? `${toPosix(path.relative(repo, onDisk))} existe en disco pero no está en git`
        : `ningún candidato está en git ni en disco (${relVariants.slice(0, 3).join(", ")}${
            relVariants.length > 3 ? ", ..." : ""
          })`;

      const finding = { importer: relImporter, specifier, detail };
      if (importerTracked) dangling.push(finding);
      else untrackedOnly.push(finding);
    }
  }

  const byImporter = (a, b) =>
    a.importer.localeCompare(b.importer) || a.specifier.localeCompare(b.specifier);
  dangling.sort(byImporter);
  untrackedOnly.sort(byImporter);

  return {
    repo,
    aliasCount: aliases.length,
    tracked: tracked.size,
    sources: sources.length,
    specifiers,
    dangling,
    untrackedOnly,
  };
}

function main(argv) {
  const opts = { roots: [], json: false, quiet: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--root") opts.roots.push(argv[++i]);
    else if (arg === "--json") opts.json = true;
    else if (arg === "--quiet") opts.quiet = true;
    else if (arg === "--help" || arg === "-h") {
      console.log(
        "uso: node scripts/check-dangling-imports.mjs [--root <dir>]... [--json] [--quiet]"
      );
      return 0;
    } else {
      console.error(`argumento desconocido: ${arg}`);
      return 2;
    }
  }

  let report;
  try {
    report = check({
      repoRoot: process.cwd(),
      roots: opts.roots.length > 0 ? opts.roots : ["src"],
    });
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    return 2;
  }

  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`repo: ${report.repo}`);
    console.log(`aliases de tsconfig: ${report.aliasCount}`);
    console.log(`archivos en git: ${report.tracked}`);
    console.log(`archivos escaneados: ${report.sources}`);
    console.log(`especificadores resueltos: ${report.specifiers}`);
    if (!opts.quiet) {
      for (const finding of report.untrackedOnly) {
        console.log(
          `  INFO (no versionado -> no versionado)  ${finding.importer}  ->  ${finding.specifier}`
        );
      }
    }
    console.log(`${FAILING_LABEL}: ${report.dangling.length}`);
    for (const finding of report.dangling) {
      console.log(
        `  ${FAILING_LABEL}  ${finding.importer}  ->  ${finding.specifier}  (${finding.detail})`
      );
      if (process.env.GITHUB_ACTIONS === "true") {
        console.log(
          `::error file=${finding.importer}::${FAILING_LABEL}: ${finding.specifier} (${finding.detail})`
        );
      }
    }
  }

  if (report.dangling.length > 0) {
    if (!opts.json) {
      console.error("");
      console.error(
        `FALLA: ${report.dangling.length} import(s) de archivos versionados apuntan a módulos que no están en git.`
      );
      console.error(
        "Un clon limpio (CI, otra máquina, otra rama) no tiene esos archivos: tsc y next build se rompen ahí."
      );
      console.error(
        "Arreglo: `git add` del archivo importado en el MISMO commit que el importador (o corregí el import)."
      );
    }
    return 1;
  }

  if (!opts.json) console.log("RESULTADO: OK (0 imports colgantes)");
  return 0;
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
  process.exitCode = main(process.argv.slice(2));
}
