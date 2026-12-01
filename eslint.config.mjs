import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    ".next/**",
    ".obsidian/**",
    ".worktrees/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "public/sw.js",
    "public/workbox-*.js",
    "*.js",
    "scripts/**",
    "scratch/**",
    "tests/**",
    ".gemini/**",
    // Artefactos generados (no son código del proyecto)
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "graphify-out/**"
  ]),
]);

export default eslintConfig;
