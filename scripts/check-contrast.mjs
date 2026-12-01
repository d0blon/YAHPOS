#!/usr/bin/env node
/**
 * WCAG 2.1 contrast gate for the YAHPOS design tokens.
 *
 * Parses the `:root` (light) and `.dark` blocks of src/app/globals.css and
 * checks every colour pair the UI actually composes. Exits 1 on any AA failure
 * so a token edit can never silently regress accessibility.
 *
 *   node scripts/check-contrast.mjs          # gate
 *   node scripts/check-contrast.mjs --all    # also print decorative pairs
 *
 * Run it after touching globals.css. No dependencies.
 */
import fs from "node:fs";
import path from "node:path";

const cssPath = path.join(process.cwd(), "src/app/globals.css");
const css = fs.readFileSync(cssPath, "utf8");

/** Extracts `--name: hsl(h, s%, l%)` declarations from one block. */
function parseBlock(selectorRe) {
  const match = selectorRe.exec(css);
  if (!match) throw new Error(`Block ${selectorRe} not found in globals.css`);
  const open = css.indexOf("{", match.index);
  let depth = 0;
  let end = open;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}") {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  const block = css.slice(open, end);
  const result = {};
  const re = /--([a-z0-9-]+):\s*hsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)/gi;
  let m;
  while ((m = re.exec(block))) {
    result[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
  }
  return result;
}

function hslToRgb([h, s, l]) {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = ln - c / 2;
  return [r + m, g + m, b + m];
}

const lin = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

function luminance(rgb) {
  const [r, g, b] = rgb.map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const la = luminance(hslToRgb(a));
  const lb = luminance(hslToRgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const AA_TEXT = 4.5;

/** [foreground, background, minimum ratio, description] per mode. */
const PAIRS = [
  ["foreground", "background", AA_TEXT, "body text on page"],
  ["foreground", "card", AA_TEXT, "body text on card"],
  ["muted-foreground", "background", AA_TEXT, "secondary text on page"],
  ["muted-foreground", "card", AA_TEXT, "secondary text on card"],
  ["muted-foreground", "muted", AA_TEXT, "text on muted surface"],
  ["primary-foreground", "primary", AA_TEXT, "primary button label"],
  ["secondary-foreground", "secondary", AA_TEXT, "secondary button label"],
  ["accent-foreground", "accent", AA_TEXT, "accent label"],
  ["destructive-foreground", "destructive", AA_TEXT, "destructive button label"],
  ["success-foreground", "success", AA_TEXT, "success button/badge label"],
  ["warning-foreground", "warning", AA_TEXT, "warning button/badge label"],
  ["info-foreground", "info", AA_TEXT, "info button/badge label"],
  ["destructive-subtle-foreground", "destructive-subtle", AA_TEXT, "destructive subtle badge"],
  ["success-subtle-foreground", "success-subtle", AA_TEXT, "success subtle badge"],
  ["warning-subtle-foreground", "warning-subtle", AA_TEXT, "warning subtle badge"],
  ["info-subtle-foreground", "info-subtle", AA_TEXT, "info subtle badge"],
  ["destructive-subtle-foreground", "background", AA_TEXT, "error message text on page"],
  ["success-subtle-foreground", "background", AA_TEXT, "success message text on page"],
  ["warning-subtle-foreground", "background", AA_TEXT, "warning message text on page"],
  ["info-subtle-foreground", "background", AA_TEXT, "info message text on page"],
];

const showAll = process.argv.includes("--all");
let failures = 0;
let checked = 0;

for (const [selectorRe, mode] of [
  [/(?:^|\n)\s*:root\s*\{/, "light"],
  [/(?:^|\n)\s*\.dark\s*\{/, "dark"],
]) {
  const tokens = parseBlock(selectorRe);
  console.log(`\n${mode.toUpperCase()}`);
  console.log("-".repeat(78));

  for (const [fg, bg, min, desc] of PAIRS) {
    if (!tokens[fg] || !tokens[bg]) {
      console.log(`SKIP  --${fg} on --${bg} (missing token)`);
      failures++;
      continue;
    }
    const ratio = contrast(tokens[fg], tokens[bg]);
    const ok = ratio >= min;
    checked++;
    if (!ok) failures++;
    if (ok && !showAll) {
      console.log(`PASS  ${ratio.toFixed(2).padStart(5)}:1  ${desc}`);
    } else {
      console.log(`${ok ? "PASS" : "FAIL"}  ${ratio.toFixed(2).padStart(5)}:1  ${desc}  (--${fg} on --${bg}, need ${min})`);
    }
  }
}

console.log("\n" + "=".repeat(78));
if (failures === 0) {
  console.log(`AA GATE PASSED — ${checked} colour pairs verified in light + dark.`);
  process.exit(0);
}
console.log(`AA GATE FAILED — ${failures} pair(s) below ${AA_TEXT}:1. Fix globals.css.`);
process.exit(1);
