/**
 * Tests del gate `scripts/check-dangling-imports.mjs`.
 *
 * Correr con: node --test "scripts/lib/__tests__/*.test.mjs"
 * (Jest sólo recoge `src/**`, así que los scripts usan el runner nativo).
 *
 * Cada test arma un repo git temporal de verdad: el gate depende del ÍNDICE
 * (`git ls-files`), no del disco, y esa diferencia es justamente lo que se prueba.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../../check-dangling-imports.mjs", import.meta.url));

function makeRepo(t, { files, tracked }) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "dangling-imports-"));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true, maxRetries: 3 }));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(repo, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  const git = (...args) =>
    spawnSync("git", args, {
      cwd: repo,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "Test",
        GIT_AUTHOR_EMAIL: "test@example.invalid",
        GIT_COMMITTER_NAME: "Test",
        GIT_COMMITTER_EMAIL: "test@example.invalid",
      },
    });
  const init = git("init", "-q", "-b", "main");
  assert.equal(init.status, 0, init.stderr);
  if (tracked.length > 0) {
    const add = git("add", "--", ...tracked);
    assert.equal(add.status, 0, add.stderr);
    const commit = git("commit", "-q", "-m", "fixture");
    assert.equal(commit.status, 0, commit.stderr);
  }
  return repo;
}

function runGate(repo, args = []) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: repo,
    encoding: "utf8",
  });
  return { code: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

const TSCONFIG = JSON.stringify(
  { compilerOptions: { paths: { "@/*": ["./src/*"] } } },
  null,
  2
);

test("exit 0: importador versionado con destino versionado (alias + index + relativo)", (t) => {
  const repo = makeRepo(t, {
    files: {
      "tsconfig.json": TSCONFIG,
      "src/components/ui/index.tsx": "export const X = 1;\n",
      "src/lib/helper.ts": "export const h = 1;\n",
      "src/app/page.tsx": [
        'import { X } from "@/components/ui";',
        'import { h } from "../lib/helper";',
        "export default function Page() {",
        "  return null;",
        "}",
        "",
      ].join("\n"),
    },
    tracked: [
      "tsconfig.json",
      "src/components/ui/index.tsx",
      "src/lib/helper.ts",
      "src/app/page.tsx",
    ],
  });

  const { code, stdout } = runGate(repo);
  assert.equal(code, 0, stdout);
  assert.match(stdout, /RESULTADO: OK/);
  assert.match(stdout, /tracked -> untracked: 0/);
});

test("exit 1: tracked -> untracked cuando el importado está en disco pero NO en git", (t) => {
  const repo = makeRepo(t, {
    files: {
      "tsconfig.json": TSCONFIG,
      "src/components/ui/index.tsx": "export const Card = 1;\n",
      "src/app/layout.tsx": [
        'import { Card } from "@/components/ui";',
        "export default function Layout() {",
        "  return Card;",
        "}",
        "",
      ].join("\n"),
    },
    // El importador y el tsconfig se commitean; el UI kit queda sin versionar
    // (es el estado del árbol compartido que motivó la tarjeta).
    tracked: ["tsconfig.json", "src/app/layout.tsx"],
  });

  const { code, stdout, stderr } = runGate(repo);
  assert.equal(code, 1, stdout);
  assert.match(stdout, /tracked -> untracked: 1/);
  assert.match(stdout, /tracked -> untracked {2}src\/app\/layout\.tsx {2}-> {2}@\/components\/ui/);
  assert.match(stdout, /existe en disco pero no está en git/);
  assert.match(stderr, /FALLA: 1 import/);
});

test("exit 1 en clon limpio: el importado no existe en disco, el mensaje sigue siendo tracked -> untracked", (t) => {
  const repo = makeRepo(t, {
    files: {
      "tsconfig.json": TSCONFIG,
      "src/app/layout.tsx": 'import { Card } from "@/components/ui";\nexport const x = Card;\n',
    },
    tracked: ["tsconfig.json", "src/app/layout.tsx"],
  });

  // Simula el clon limpio / el CI: el archivo untracked no está en el checkout.
  const { code, stdout } = runGate(repo);
  assert.equal(code, 1, stdout);
  assert.match(stdout, /tracked -> untracked {2}src\/app\/layout\.tsx/);
  assert.match(stdout, /ningún candidato está en git ni en disco/);
});

test("exit 0 + INFO: importador no versionado importando destino no versionado", (t) => {
  const repo = makeRepo(t, {
    files: {
      "tsconfig.json": TSCONFIG,
      "src/app/wip/page.tsx": 'import { Card } from "@/components/ui";\nexport const x = Card;\n',
      "src/components/ui/index.tsx": "export const Card = 1;\n",
    },
    tracked: ["tsconfig.json"],
  });

  const { code, stdout } = runGate(repo, ["--json"]);
  assert.equal(code, 0, stdout);
  const report = JSON.parse(stdout);
  assert.equal(report.dangling.length, 0);
  assert.equal(report.untrackedOnly.length, 1);
  assert.equal(report.untrackedOnly[0].importer, "src/app/wip/page.tsx");
  assert.equal(report.untrackedOnly[0].specifier, "@/components/ui");
});

test("sin falsos positivos por comentarios, strings con globs ni texto JSX", (t) => {
  const repo = makeRepo(t, {
    files: {
      "tsconfig.json": TSCONFIG,
      "src/lib/real.ts": "export const real = 1;\n",
      "src/app/comentarios.tsx": [
        "/** Ejemplo de uso: import { Card } from \"@/components/ui\"; */",
        "// import { Ghost } from \"@/components/ghost\";",
        "const glob = \"src/**/*.ts\";",
        "const ejemplo = `import x from \"@/otro-ghost\"`;",
        'import { real } from "@/lib/real";',
        "export default function C() {",
        "  return <p>Don't panic, it's \"fine\" — ",
        "    {real} {glob} {ejemplo}</p>;",
        "}",
        "",
      ].join("\n"),
    },
    tracked: ["tsconfig.json", "src/lib/real.ts", "src/app/comentarios.tsx"],
  });

  const { code, stdout } = runGate(repo);
  assert.equal(code, 0, stdout);
  assert.match(stdout, /tracked -> untracked: 0/);
});

test("los paquetes de node_modules no se auditan", (t) => {
  const repo = makeRepo(t, {
    files: {
      "tsconfig.json": TSCONFIG,
      "src/app/page.tsx": [
        'import { useState } from "react";',
        'import { create } from "zustand";',
        'import fs from "node:fs";',
        "export const x = [useState, create, fs];",
        "",
      ].join("\n"),
    },
    tracked: ["tsconfig.json", "src/app/page.tsx"],
  });

  const { code, stdout } = runGate(repo);
  assert.equal(code, 0, stdout);
  assert.match(stdout, /especificadores resueltos: 0/);
});

test("CSS y assets: versionado pasa, no versionado falla", (t) => {
  const trackedRepo = makeRepo(t, {
    files: {
      "tsconfig.json": TSCONFIG,
      "src/app/globals.css": ":root { --x: 1; }\n",
      "src/app/layout.tsx": 'import "./globals.css";\nexport const x = 1;\n',
    },
    tracked: ["tsconfig.json", "src/app/globals.css", "src/app/layout.tsx"],
  });
  assert.equal(runGate(trackedRepo).code, 0);

  const untrackedRepo = makeRepo(t, {
    files: {
      "tsconfig.json": TSCONFIG,
      "src/app/globals.css": ":root { --x: 1; }\n",
      "src/app/layout.tsx": 'import "./globals.css";\nexport const x = 1;\n',
    },
    tracked: ["tsconfig.json", "src/app/layout.tsx"],
  });
  const { code, stdout } = runGate(untrackedRepo);
  assert.equal(code, 1, stdout);
  assert.match(stdout, /src\/app\/globals\.css existe en disco pero no está en git/);
});

test("exit 2 si el directorio no es un repo git", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dangling-no-git-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(path.join(dir, "src", "a.ts"), "export const a = 1;\n");

  const { code, stderr } = runGate(dir);
  assert.equal(code, 2, stderr);
  assert.match(stderr, /ERROR: no se pudo leer el índice de git/);
});

test("--root permite auditar otro directorio", (t) => {
  const repo = makeRepo(t, {
    files: {
      "tsconfig.json": TSCONFIG,
      "lib/ghost-user.ts": 'import { g } from "./ghost";\nexport const x = g;\n',
      "lib/ghost.ts": "export const g = 1;\n",
    },
    tracked: ["tsconfig.json", "lib/ghost-user.ts"],
  });

  assert.equal(runGate(repo).code, 2); // sin src/ no hay nada que auditar
  const { code, stdout } = runGate(repo, ["--root", "lib"]);
  assert.equal(code, 1, stdout);
  assert.match(stdout, /tracked -> untracked {2}lib\/ghost-user\.ts/);
});
