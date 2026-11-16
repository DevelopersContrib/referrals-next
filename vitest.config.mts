import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Mirrors the tsconfig "paths", so tests can import modules that use "@/..." imports.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/(.*)$/, replacement: here("./src/$1") },
      { find: "@contrib/mail", replacement: here("./modules/mail/src/index.ts") },
      { find: "@contrib/support-autoresponder", replacement: here("./modules/support-autoresponder/src/index.ts") },
      { find: "@contrib/engagement", replacement: here("./modules/engagement/src/index.ts") },
    ],
  },
});
