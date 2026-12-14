import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const ROOT = resolve(process.cwd());

// vercel/next.js#99114 (fixed in #100158, backported in #100277 to Next.js 16.4.3):
// Google Fonts intermittently serves extensionless `/l/font?kit=...&skey=...&v=...`
// URLs with HTTP 200. Next.js < 16.4.3 fails Turbopack builds with
// `next/font/google queries have exactly one entry` (embedded `&` splits the query)
// and crashes webpack builds looking for a `.woff2` filename suffix.
const MIN_FIXED_NEXT: readonly [number, number, number] = [16, 4, 3];

function parseMajorMinorPatch(spec: string): [number, number, number] {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(spec);
  if (!match) {
    throw new Error(`Unable to parse Next.js semver from "${spec}"`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function isAtLeast(
  actual: readonly [number, number, number],
  min: readonly [number, number, number],
): boolean {
  for (let i = 0; i < 3; i++) {
    if (actual[i] !== min[i]) return actual[i] > min[i];
  }
  return true;
}

describe("next/font/google extensionless /l/font URL support (next.js#99114)", () => {
  it("pins and installs Next.js >= 16.4.3 with the Turbopack query-encoding fix", () => {
    const appPkg = JSON.parse(
      readFileSync(resolve(ROOT, "package.json"), "utf8"),
    ) as { dependencies?: Record<string, string> };
    const installedPkg = JSON.parse(
      readFileSync(resolve(ROOT, "node_modules/next/package.json"), "utf8"),
    ) as { version: string };

    const declared = appPkg.dependencies?.next ?? "";
    expect(isAtLeast(parseMajorMinorPatch(declared), MIN_FIXED_NEXT)).toBe(true);
    expect(
      isAtLeast(parseMajorMinorPatch(installedPkg.version), MIN_FIXED_NEXT),
    ).toBe(true);
  });

  it("extracts extensionless /l/font?kit=...&skey=...&v=... URLs with format-derived ext", () => {
    const { findFontFilesInCss } = require(
      "next/dist/compiled/@next/font/dist/google/find-font-files-in-css",
    ) as {
      findFontFilesInCss: (
        css: string,
        subsetsToPreload?: string[],
      ) => Array<{
        googleFontFileUrl: string;
        preloadFontFile: boolean;
        ext?: string;
      }>;
    };

    const extensionlessUrl =
      "https://fonts.gstatic.com/l/font?kit=zYXzKVElMYYaJe8bpLHnCwDKr932-G7dytD-Dmu1syxTKYbSB4ZhRNU&skey=abc123def456&v=v23";
    const css = [
      "/* latin */",
      "@font-face {",
      "  font-family: 'IBM Plex Sans';",
      "  font-style: normal;",
      "  font-weight: 400;",
      "  font-display: swap;",
      `  src: url(${extensionlessUrl}) format('woff2');`,
      "}",
    ].join("\n");

    expect(findFontFilesInCss(css, ["latin"])).toEqual([
      {
        googleFontFileUrl: extensionlessUrl,
        preloadFontFile: true,
        ext: "woff2",
      },
    ]);
  });
});
