import { readFileSync } from "node:fs";
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import prettierRecommended from "eslint-plugin-prettier/recommended";
import globals from "globals";
import tseslint from "typescript-eslint";

// Use the same project rules for JavaScript and TypeScript with ESLint's flat config.
const { rules } = JSON.parse(readFileSync(new URL("./.eslintrc", import.meta.url), "utf8"));

export default defineConfig(
  globalIgnores([
    ".verify/**",
    ".venv/**",
    "dist/**",
    "playwright-report/**",
    "test-results/**",
    "tests/fixtures/**",
  ]),
  {
    files: ["**/*.mjs"],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
    rules,
  },
  {
    files: ["tests/**/*.mjs", "scripts/**/*.mjs"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["src/**/*.ts"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    rules,
  },
  // The recommended preset also turns off conflicting rules via eslint-config-prettier.
  {
    files: ["*.config.mjs", "__tests__/**/*.mjs"],
    extends: [prettierRecommended],
  },
);
