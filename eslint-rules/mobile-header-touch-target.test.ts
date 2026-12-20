import { Linter } from "eslint";
import { describe, expect, it } from "vitest";
import { mobileHeaderTouchTarget } from "./mobile-header-touch-target.mjs";

function lintTsx(
  code: string,
  filename = "src/components/marketing/public-mobile-nav.tsx",
) {
  const linter = new Linter({ configType: "flat" });
  return linter.verify(
    code,
    [
      {
        files: ["**/*.tsx", "**/*.jsx"],
        languageOptions: {
          ecmaVersion: "latest",
          sourceType: "module",
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        plugins: {
          local: {
            rules: { "mobile-header-touch-target": mobileHeaderTouchTarget },
          },
        },
        rules: { "local/mobile-header-touch-target": "error" },
      },
    ],
    filename,
  );
}

describe("local/mobile-header-touch-target", () => {
  it("flags mobile nav rows that rely on py-2 or py-3 without an explicit 44px touch-target class", () => {
    const messages = lintTsx(`
      export function Nav() {
        return (
          <nav>
            <Link href="/pricing" className="rounded-lg px-3 py-2 text-sm">Pricing</Link>
            <button className="rounded-lg px-3 py-3 text-sm">About</button>
          </nav>
        );
      }
    `);
    expect(messages).toHaveLength(2);
    expect(messages.map((m) => m.messageId)).toEqual([
      "missingTouchTarget",
      "missingTouchTarget",
    ]);
  });

  it("allows explicit min-h-11 / size-11 and MOBILE_*_TOUCH_TARGET_CLASS in public-mobile-nav.tsx", () => {
    const messages = lintTsx(`
      export function Nav() {
        return (
          <nav>
            <button className={cn("flex lg:hidden", MOBILE_ICON_TOUCH_TARGET_CLASS)}>Menu</button>
            <Link href="/pricing" className={cn("flex items-center py-3", MOBILE_TOUCH_TARGET_CLASS)}>Pricing</Link>
            <a href="/help" className="flex min-h-11 items-center">Help</a>
          </nav>
        );
      }
    `);
    expect(messages).toHaveLength(0);
  });

  it("flags raw mobile elements in src/app/(public)/layout.tsx while ignoring desktop and footer links", () => {
    const messages = lintTsx(
      `
      export function Layout() {
        return (
          <header>
            <nav className="hidden lg:flex">
              <Link href="/pricing" className="text-sm">Pricing</Link>
            </nav>
            <button className="lg:hidden">Menu</button>
            <div className="bg-white lg:hidden">
              <Link href="/features" className="px-3 py-2 text-sm">Features</Link>
            </div>
            <footer>
              <Link href="/about" className="text-sm">About</Link>
            </footer>
          </header>
        );
      }
      `,
      "src/app/(public)/layout.tsx",
    );
    expect(messages).toHaveLength(2);
    expect(messages.map((m) => m.messageId)).toEqual([
      "missingTouchTarget",
      "missingTouchTarget",
    ]);
  });
});
