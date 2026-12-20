import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { localPlugin } from "./eslint-rules/index.mjs";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{ts,tsx}", "scripts/**/*.ts"],
    plugins: { local: localPlugin },
    rules: {
      "local/mobile-header-touch-target": "error",
      "local/no-direct-notfound-cancel-write": "error",
      "local/no-duplicate-vnoc-helpers": "error",
      "local/no-inline-domain-slug": "error",
      "local/no-inline-paypal-plan-guard": "error",
      "local/no-outbound-href-fallback": "error",
      "local/prisma-require-orderby": "error",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
