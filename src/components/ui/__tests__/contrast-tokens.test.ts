/**
 * WCAG 2.1 AA contrast gate for the design tokens.
 *
 * The tokens are declared once in `src/app/globals.css` (`:root` for light,
 * `.dark` for dark). This suite parses both blocks and verifies every colour
 * pair the UI actually composes, so a token tweak cannot silently regress
 * accessibility. Run it after touching globals.css:
 *
 *   npx jest src/components/ui/__tests__/contrast-tokens.test.ts
 *
 * Why a test instead of the standalone `scripts/check-contrast.mjs`: the suite
 * runs in CI with `npm test`, needs no extra npm script and fails the build
 * before a low-contrast token can ship.
 */
import fs from "node:fs";
import path from "node:path";

type Hsl = [number, number, number];

/** Extracts `--name: hsl(h, s%, l%)` declarations from one CSS block. */
function parseBlock(css: string, selectorRe: RegExp): Record<string, Hsl> {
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
  const tokens: Record<string, Hsl> = {};
  const re = /--([a-z0-9-]+):\s*hsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(block))) {
    tokens[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
  }
  return tokens;
}

function hslToRgb([h, s, l]: Hsl): [number, number, number] {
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

const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

function luminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Hsl, b: Hsl): number {
  const la = luminance(hslToRgb(a));
  const lb = luminance(hslToRgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const AA_TEXT = 4.5;

/** [foreground, background, description] — every pair the UI composes. */
const PAIRS: Array<[string, string, string]> = [
  ["foreground", "background", "body text on page"],
  ["foreground", "card", "body text on card"],
  ["muted-foreground", "background", "secondary text on page"],
  ["muted-foreground", "card", "secondary text on card"],
  ["muted-foreground", "muted", "text on muted surface"],
  ["primary-foreground", "primary", "primary button label"],
  ["secondary-foreground", "secondary", "secondary button label"],
  ["accent-foreground", "accent", "accent label"],
  ["destructive-foreground", "destructive", "destructive button label"],
  ["success-foreground", "success", "success button/badge label"],
  ["warning-foreground", "warning", "warning button/badge label"],
  ["info-foreground", "info", "info button/badge label"],
  ["destructive-subtle-foreground", "destructive-subtle", "destructive subtle badge"],
  ["success-subtle-foreground", "success-subtle", "success subtle badge"],
  ["warning-subtle-foreground", "warning-subtle", "warning subtle badge"],
  ["info-subtle-foreground", "info-subtle", "info subtle badge"],
  ["destructive-subtle-foreground", "background", "error message text on page"],
  ["success-subtle-foreground", "background", "success message text on page"],
  ["warning-subtle-foreground", "background", "warning message text on page"],
  ["info-subtle-foreground", "background", "info message text on page"],
];

const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");

describe.each([
  [/(?:^|\n)\s*:root\s*\{/, "light"],
  [/(?:^|\n)\s*\.dark\s*\{/, "dark"],
] as const)("token contrast (%s)", (selector, mode) => {
  const tokens = parseBlock(css, selector as RegExp);

  it("declares every semantic token used by the UI", () => {
    const required = new Set(PAIRS.flatMap(([fg, bg]) => [fg, bg]));
    const missing = [...required].filter((name) => !tokens[name]);
    expect(missing).toEqual([]);
  });

  it.each(PAIRS)("AA: %s on %s (%s)", (fg, bg, description) => {
    const ratio = contrast(tokens[fg], tokens[bg]);
    if (ratio < AA_TEXT) {
      throw new Error(
        `${mode}: --${fg} on --${bg} (${description}) = ${ratio.toFixed(2)}:1, need >= ${AA_TEXT}:1`
      );
    }
    expect(Number(ratio.toFixed(2))).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it(`${mode}: checked all ${PAIRS.length} pairs`, () => {
    expect(Object.keys(tokens).length).toBeGreaterThan(0);
  });
});
