/**
 * Tests de `scripts/check-branch-published.mjs`.
 *
 * Cada caso arma un remoto bare + un clon de trabajo reales (en el sistema de
 * archivos) para probar los tres estados que importan: sin publicar, publicado
 * y con commits sin pushear, y upstream borrado.
 *
 * Correr con: node --test "scripts/lib/__tests__/*.test.mjs"
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../../check-branch-published.mjs", import.meta.url));

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
};

function tmpdir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

function git(cwd, args, { allowFail = false } = {}) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", env: GIT_ENV });
  if (!allowFail && result.status !== 0) {
    throw new Error(`git ${args.join(" ")} falló: ${result.stderr}`);
  }
  return result;
}

/** Remoto bare + clon con `main` publicado y una rama de trabajo. */
function makeRemoteAndClone(t) {
  const root = tmpdir(t, "branch-published-");
  const remote = path.join(root, "remote.git");
  const work = path.join(root, "work");
  fs.mkdirSync(remote, { recursive: true });
  assert.equal(git(root, ["init", "--bare", "-q", remote]).status, 0);
  fs.mkdirSync(work, { recursive: true });
  assert.equal(git(work, ["init", "-q", "-b", "main"]).status, 0);
  assert.equal(git(work, ["remote", "add", "origin", remote]).status, 0);
  fs.writeFileSync(path.join(work, "README.md"), "base\n");
  git(work, ["add", "README.md"]);
  git(work, ["commit", "-q", "-m", "base"]);
  git(work, ["push", "-q", "-u", "origin", "main"]);
  git(work, ["checkout", "-q", "-b", "feature/x"]);
  fs.writeFileSync(path.join(work, "feature.txt"), "wip\n");
  git(work, ["add", "feature.txt"]);
  git(work, ["commit", "-q", "-m", "feature"]);
  return { root, remote, work };
}

function run(cwd, args) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: "utf8" });
  return { code: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

test("--strict falla si la rama actual no está en el remoto", (t) => {
  const { work } = makeRemoteAndClone(t);
  const { code, stderr } = run(work, ["--strict"]);
  assert.equal(code, 1, stderr);
  assert.match(stderr, /FALLA: feature\/x no está publicada/);
  assert.match(stderr, /git push -u origin feature\/x/);
});

test("--strict pasa después de git push -u, y vuelve a fallar con un commit sin pushear", (t) => {
  const { work } = makeRemoteAndClone(t);
  git(work, ["push", "-q", "-u", "origin", "feature/x"]);

  const published = run(work, ["--strict"]);
  assert.equal(published.code, 0, published.stderr);
  assert.match(published.stdout, /OK: feature\/x está publicada y al día/);

  fs.appendFileSync(path.join(work, "feature.txt"), "otro cambio\n");
  git(work, ["add", "feature.txt"]);
  git(work, ["commit", "-q", "-m", "otro"]);

  const pending = run(work, ["--strict"]);
  assert.equal(pending.code, 1, pending.stderr);
  assert.match(pending.stderr, /1 commit\(s\) sin pushear/);
});

test("--strict acepta una rama pusheada sin upstream configurado", (t) => {
  const { work } = makeRemoteAndClone(t);
  git(work, ["push", "-q", "origin", "feature/x"]); // sin -u
  const { code, stdout, stderr } = run(work, ["--strict"]);
  assert.equal(code, 0, stderr);
  assert.match(stdout, /publicada y al día \(origin\/feature\/x\)/);
});

test("--strict detecta upstream borrado en el remoto (gone)", (t) => {
  const { work } = makeRemoteAndClone(t);
  git(work, ["push", "-q", "-u", "origin", "feature/x"]);
  git(work, ["push", "-q", "origin", "--delete", "feature/x"]);
  const { code, stderr } = run(work, ["--strict"]);
  assert.equal(code, 1, stderr);
  assert.match(stderr, /ya no existe en el remoto/);
});

test("informe --json: cuenta publicadas, no publicadas y commits fuera de la base", (t) => {
  const { work } = makeRemoteAndClone(t);

  const before = JSON.parse(run(work, ["--json", "--base", "origin/main"]).stdout);
  assert.equal(before.total, 2);
  assert.equal(before.published, 1);
  assert.equal(before.unpublished, 1);
  assert.equal(before.withCommitsOutsideBase, 1);
  assert.equal(before.currentBranch, "feature/x");
  const row = before.rows.find((r) => r.name === "feature/x");
  assert.equal(row.state, "no-publicada");
  assert.equal(row.commitsOutsideBase, 1);

  git(work, ["push", "-q", "-u", "origin", "feature/x"]);
  const after = JSON.parse(run(work, ["--json", "--base", "origin/main"]).stdout);
  assert.equal(after.published, 2);
  assert.equal(after.unpublished, 0);
  assert.equal(after.rows.find((r) => r.name === "feature/x").state, "al-dia");
});

test("exit 2 si el directorio no es un repo git", (t) => {
  const dir = tmpdir(t, "branch-published-nogit-");
  const { code, stderr } = run(dir, ["--strict"]);
  assert.equal(code, 2, stderr);
  assert.match(stderr, /ERROR: no es un repo git/);
});
