import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => React.createElement("a", { href, ...rest }, children),
}));

import {
  ABOUT_NAV_ITEMS,
  MobileMenuToggle,
  PARTNER_NAV_ITEMS,
  PRIMARY_NAV_ITEMS,
  PublicMobileNav,
} from "./public-mobile-nav";

const EXPLICIT_44PX_CLASS =
  /\b(?:min-h-(?:11|12|14|16|\[4[4-9]px\])|h-(?:11|12|14|16|\[4[4-9]px\])|size-(?:11|12|14|16|\[4[4-9]px\]))\b/;

function extractInteractiveElements(html: string): Array<{ tag: string; className: string }> {
  const matches = [...html.matchAll(/<(a|button)\b([^>]*)>/g)];
  return matches.map((m) => {
    const classMatch = m[2].match(/\bclass="([^"]*)"/);
    return { tag: m[1], className: classMatch?.[1] ?? "" };
  });
}

describe("public mobile header 44px touch-target contract", () => {
  it("gives the mobile menu toggle button an explicit 44px touch target", () => {
    const html = renderToStaticMarkup(
      React.createElement(MobileMenuToggle, { open: false, onToggle: () => {} }),
    );
    const controls = extractInteractiveElements(html);
    expect(controls).toHaveLength(1);
    expect(controls[0].tag).toBe("button");
    expect(controls[0].className).toMatch(EXPLICIT_44PX_CLASS);
  });

  it("gives every mobile nav row an explicit 44px touch target when signed out (all accordions open)", () => {
    const html = renderToStaticMarkup(
      React.createElement(PublicMobileNav, {
        open: true,
        onClose: () => {},
        isLoggedIn: false,
        displayName: "",
        initials: "U",
        onSignOut: () => {},
        defaultAboutOpen: true,
        defaultPartnerOpen: true,
      }),
    );
    const controls = extractInteractiveElements(html);
    const expectedCount =
      PRIMARY_NAV_ITEMS.length +
      2 + // About + Partner accordion triggers
      ABOUT_NAV_ITEMS.length +
      PARTNER_NAV_ITEMS.length +
      2; // Login + Sign Up
    expect(controls).toHaveLength(expectedCount);
    for (const control of controls) {
      expect(control.className).toMatch(EXPLICIT_44PX_CLASS);
    }
  });

  it("gives every mobile nav row an explicit 44px touch target when signed in (all accordions open)", () => {
    const html = renderToStaticMarkup(
      React.createElement(PublicMobileNav, {
        open: true,
        onClose: () => {},
        isLoggedIn: true,
        displayName: "Samwise",
        initials: "S",
        onSignOut: () => {},
        defaultAboutOpen: true,
        defaultPartnerOpen: true,
      }),
    );
    const controls = extractInteractiveElements(html);
    const expectedCount =
      PRIMARY_NAV_ITEMS.length +
      2 + // About + Partner accordion triggers
      ABOUT_NAV_ITEMS.length +
      PARTNER_NAV_ITEMS.length +
      2; // Go to dashboard + Sign out
    expect(controls).toHaveLength(expectedCount);
    for (const control of controls) {
      expect(control.className).toMatch(EXPLICIT_44PX_CLASS);
    }
  });
});
