#!/usr/bin/env node
/**
 * Check de publicación de ramas: "aprobado" no puede significar "sólo en esta máquina".
 *
 * Contexto (t_3e781c35): en este repo había 72 de 81 ramas locales con commits
 * aprobados que nunca se pushearon. Como el árbol de trabajo compartido tenía los
 * archivos en disco, el trabajo "existía" para los gates locales pero no para
 * nadie más: ni CI, ni un clon limpio, ni otra máquina.
 *
 * Este script NO cambia nada ni exige nada por sí solo: reporta qué ramas locales
 * no están en el remoto. Con `--strict` valida sólo la rama actual y sale 1 si no
 * está publicada o si tiene commits sin pushear, que es el chequeo que conviene
 * correr antes de cerrar una tarjeta.
 *
 * Uso:
 *   node scripts/check-branch-published.mjs                # informe de todas las ramas
 *   node scripts/check-branch-published.mjs --strict       # falla si la rama actual no está publicada
 *   node scripts/check-branch-published.mjs --json
 *   node scripts/check-branch-published.mjs --base origin/main --remote origin --limit 30
 *
 * Códigos de salida:
 *   0  informe OK / rama actual publicada y al día
 *   1  --strict: la rama actual no está publicada, está `gone` o tiene commits sin pushear
 *   2  error de entorno (no es un repo git, no existe la rama base, etc.)
 */

import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";

function git(repo, args, { allowFail = false } = {}) {
  try {
    return execFileSync("git", args, {
      cwd: repo,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    }).trimEnd();
  } catch (err) {
    if (allowFail) return null;
    throw new Error(`git ${args.join(" ")} falló: ${(err.stderr || err.message).toString().trim()}`);
  }
}

function revParse(repo, ref) {
  return git(repo, ["rev-parse", "--verify", "--quiet", ref], { allowFail: true });
}

/** Cuenta commits de cada lado entre dos refs: { ahead, behind }. */
function aheadBehind(repo, left, right) {
  const out = git(repo, ["rev-list", "--left-right", "--count", `${left}...${right}`], {
    allowFail: true,
  });
  if (!out) return { ahead: null, behind: null };
  const [ahead, behind] = out.split(/\s+/).map(Number);
  return { ahead, behind };
}

export function collect({ repoRoot, base = "origin/main", remote = "origin" } = {}) {
  const repo = path.resolve(repoRoot ?? process.cwd());
  const inside = git(repo, ["rev-parse", "--is-inside-work-tree"], { allowFail: true });
  if (inside !== "true") {
    const err = new Error(`no es un repo git: ${repo}`);
    err.code = 2;
    throw err;
  }
  const currentBranch = git(repo, ["rev-parse", "--abbrev-ref", "HEAD"], { allowFail: true });
  const baseSha = revParse(repo, base);
  const remotes = (git(repo, ["remote"], { allowFail: true }) ?? "").split("\n").filter(Boolean);

  const raw = git(repo, [
    "for-each-ref",
    "--format=%(refname:short)\t%(upstream:short)\t%(objectname:short)",
    "refs/heads",
  ]);
  const branches = raw
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [name, upstream, sha] = line.split("\t");
      return { name, upstream: upstream || null, sha };
    });

  const rows = branches.map(({ name, upstream, sha }) => {
    const row = {
      name,
      sha,
      upstream,
      published: false,
      state: "no-publicada",
      ahead: null,
      behind: null,
      commitsOutsideBase: null,
    };

    if (upstream) {
      const upstreamExists = revParse(repo, upstream) !== null;
      if (upstreamExists) {
        const { ahead, behind } = aheadBehind(repo, name, upstream);
        row.published = true;
        row.ahead = ahead;
        row.behind = behind;
        row.state =
          ahead === 0 ? "al-dia" : ahead === null ? "desconocido" : "commits-sin-push";
      } else {
        row.state = "upstream-gone";
      }
    } else {
      const remoteRef = `refs/remotes/${remote}/${name}`;
      if (revParse(repo, remoteRef)) {
        const { ahead, behind } = aheadBehind(repo, name, remoteRef);
        row.published = true;
        row.ahead = ahead;
        row.behind = behind;
        row.state = ahead === 0 ? "al-dia-sin-tracking" : "commits-sin-push";
      }
    }

    if (!row.published && baseSha) {
      const count = git(repo, ["rev-list", "--count", `${base}..${name}`], { allowFail: true });
      row.commitsOutsideBase = count === null ? null : Number(count);
    }
    return row;
  });

  rows.sort((a, b) => {
    if (a.published !== b.published) return a.published ? 1 : -1;
    return (b.commitsOutsideBase ?? 0) - (a.commitsOutsideBase ?? 0) || a.name.localeCompare(b.name);
  });

  return {
    repo,
    base,
    baseResolved: baseSha !== null,
    remote,
    remotes,
    currentBranch,
    total: rows.length,
    published: rows.filter((r) => r.published).length,
    unpublished: rows.filter((r) => !r.published).length,
    withCommitsOutsideBase: rows.filter(
      (r) => r.commitsOutsideBase !== null && r.commitsOutsideBase > 0
    ).length,
    rows,
  };
}

function printReport(report, { limit, all }) {
  console.log(`repo: ${report.repo}`);
  console.log(`rama actual: ${report.currentBranch}`);
  console.log(`base: ${report.base}${report.baseResolved ? "" : " (NO EXISTE: no se pudo medir commits fuera de base)"}`);
  console.log(`remotos: ${report.remotes.join(", ") || "(ninguno)"}`);
  console.log("");
  console.log(`ramas locales: ${report.total}`);
  console.log(`  publicadas: ${report.published}`);
  console.log(`  NO publicadas: ${report.unpublished}`);
  console.log(`  con commits fuera de ${report.base}: ${report.withCommitsOutsideBase}`);
  console.log("");

  const rows = report.rows.filter((row) => all || !row.published || row.ahead > 0);
  const shown = rows.slice(0, limit);
  if (shown.length > 0) {
    const width = Math.max(...shown.map((row) => row.name.length), 5);
    console.log(`${"rama".padEnd(width)}  ${"estado".padEnd(22)}  detalle`);
    for (const row of shown) {
      const detail = row.published
        ? row.ahead === 0
          ? `igual a ${row.upstream ?? `${report.remote}/${row.name}`}`
          : `${row.ahead} commit(s) sin pushear`
        : row.commitsOutsideBase === null
          ? "sin upstream y sin ref en el remoto"
          : `${row.commitsOutsideBase} commit(s) que no están en ${report.base}`;
      console.log(`${row.name.padEnd(width)}  ${row.state.padEnd(22)}  ${detail}`);
    }
    if (rows.length > shown.length) {
      console.log(`… y ${rows.length - shown.length} rama(s) más (subí --limit para ver todas)`);
    }
  }
}

function strictCheck(report) {
  const row = report.rows.find((r) => r.name === report.currentBranch);
  if (!row) {
    console.error(`ERROR: HEAD no está en una rama local (${report.currentBranch}).`);
    return 1;
  }
  const problems = [];
  if (row.state === "upstream-gone") {
    problems.push(`el upstream ${row.upstream} ya no existe en el remoto`);
  } else if (!row.published) {
    problems.push(
      `la rama no está en el remoto${row.commitsOutsideBase === null ? "" : ` (${row.commitsOutsideBase} commit(s) fuera de ${report.base})`}`
    );
  } else if (row.ahead > 0) {
    problems.push(`tiene ${row.ahead} commit(s) sin pushear`);
  }

  if (problems.length === 0) {
    console.log(`OK: ${row.name} está publicada y al día (${row.upstream ?? `${report.remote}/${row.name}`}).`);
    return 0;
  }
  console.error(`FALLA: ${row.name} no está publicada — ${problems.join("; ")}.`);
  console.error(`Arreglo: git push -u ${report.remote} ${row.name}`);
  console.error(
    "Motivo: lo que no está en el remoto no lo ve el CI, ni un clon limpio, ni otra persona. 'Aprobado' en local no es entregado."
  );
  return 1;
}

function main(argv) {
  const opts = { repoRoot: process.cwd(), base: "origin/main", remote: "origin", strict: false, json: false, limit: 15, all: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--strict") opts.strict = true;
    else if (arg === "--json") opts.json = true;
    else if (arg === "--all") opts.all = true;
    else if (arg === "--base") opts.base = argv[++i];
    else if (arg === "--remote") opts.remote = argv[++i];
    else if (arg === "--limit") opts.limit = Number(argv[++i]);
    else if (arg === "--help" || arg === "-h") {
      console.log(
        "uso: node scripts/check-branch-published.mjs [--strict] [--json] [--all] [--limit N] [--base <ref>] [--remote <name>]"
      );
      return 0;
    } else {
      console.error(`argumento desconocido: ${arg}`);
      return 2;
    }
  }

  let report;
  try {
    report = collect(opts);
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    return 2;
  }

  if (opts.json) console.log(JSON.stringify(report, null, 2));
  else if (opts.strict && !opts.all) printReport(report, { ...opts, limit: 0 });
  else printReport(report, opts);

  if (opts.strict) return strictCheck(report);
  return 0;
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
  process.exitCode = main(process.argv.slice(2));
}
