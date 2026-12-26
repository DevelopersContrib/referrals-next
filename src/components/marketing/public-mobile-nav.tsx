"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export type PublicNavItem = {
  href: string;
  label: string;
};

export const PRIMARY_NAV_ITEMS: readonly PublicNavItem[] = [
  { href: "/", label: "Home" },
  { href: "/features", label: "Features" },
  { href: "/campaign-templates", label: "Campaign Templates" },
  { href: "/pricing", label: "Pricing" },
];

export const ABOUT_NAV_ITEMS: readonly PublicNavItem[] = [
  { href: "/blog", label: "Blog" },
  { href: "/support", label: "Support" },
  { href: "/developer/docs", label: "Developer Docs" },
  { href: "/contact", label: "Contact" },
  { href: "/forum", label: "Forum" },
  { href: "/feedback", label: "Feedback" },
];

export const PARTNER_NAV_ITEMS: readonly PublicNavItem[] = [
  { href: "/partners", label: "Partner With Us" },
  { href: "/affiliate", label: "Become An Affiliate" },
  { href: "/join", label: "Join" },
  { href: "/build", label: "Build" },
  { href: "/invest", label: "Invest" },
  { href: "/refer", label: "Refer" },
];

/** Explicit 44px minimum height contract for interactive mobile header controls. */
export const MOBILE_TOUCH_TARGET_CLASS = "min-h-11";
export const MOBILE_ICON_TOUCH_TARGET_CLASS = "size-11";

export function MobileMenuToggle({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle: () => void;
}) {
  return (
    /* size-11 is the 44px touch target; the 24px icon stays centred in it and
       the negative margin absorbs the extra width so the header looks unchanged. */
    <button
      type="button"
      onClick={onToggle}
      className={cn(
        "-mr-2.5 flex items-center justify-center rounded-lg lg:hidden",
        MOBILE_ICON_TOUCH_TARGET_CLASS,
      )}
      aria-label="Toggle menu"
      aria-expanded={open}
    >
      {open ? (
        <svg
          className="h-6 w-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M6 18L18 6M6 6l12 12"
          />
        </svg>
      ) : (
        <svg
          className="h-6 w-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M4 6h16M4 12h16M4 18h16"
          />
        </svg>
      )}
    </button>
  );
}

export function MobileNavLink({
  href,
  onClick,
  variant = "primary",
  children,
}: {
  href: string;
  onClick: () => void;
  variant?: "primary" | "sub";
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={cn(
        "flex items-center rounded-lg px-3 py-3 text-sm hover:bg-rose-50 hover:text-brand",
        MOBILE_TOUCH_TARGET_CLASS,
        variant === "sub" ? "text-gray-500" : "text-gray-600",
      )}
    >
      {children}
    </Link>
  );
}

export function MobileNavAccordion({
  label,
  open,
  onToggle,
  items,
  onNavigate,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  items: readonly PublicNavItem[];
  onNavigate: () => void;
}) {
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={cn(
          "flex items-center justify-between rounded-lg px-3 py-3 text-sm text-gray-600 hover:bg-rose-50 hover:text-brand",
          MOBILE_TOUCH_TARGET_CLASS,
        )}
      >
        {label}
        <svg
          className={cn("h-4 w-4 transition-transform", open && "rotate-180")}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M19 9l-7 7-7-7"
          />
        </svg>
      </button>
      {open && (
        <div className="ml-4 flex flex-col gap-1">
          {items.map((item) => (
            <MobileNavLink
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              variant="sub"
            >
              {item.label}
            </MobileNavLink>
          ))}
        </div>
      )}
    </>
  );
}

const ACTION_TONE_CLASS = {
  primary: "bg-primary text-white hover:bg-[#b83239]",
  outline: "border border-rose-200 text-gray-700 hover:bg-rose-50",
} as const;

export function MobileNavActionLink({
  href,
  onClick,
  tone,
  children,
}: {
  href: string;
  onClick: () => void;
  tone: keyof typeof ACTION_TONE_CLASS;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={cn(
        "flex items-center justify-center rounded-lg px-4 py-3 text-center text-sm font-medium",
        MOBILE_TOUCH_TARGET_CLASS,
        ACTION_TONE_CLASS[tone],
      )}
    >
      {children}
    </Link>
  );
}

export function MobileNavActionButton({
  onClick,
  tone,
  children,
}: {
  onClick: () => void;
  tone: keyof typeof ACTION_TONE_CLASS;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex items-center justify-center rounded-lg px-4 py-3 text-center text-sm font-medium",
        MOBILE_TOUCH_TARGET_CLASS,
        ACTION_TONE_CLASS[tone],
      )}
    >
      {children}
    </button>
  );
}

export function PublicMobileNav({
  open,
  onClose,
  isLoggedIn,
  displayName,
  initials,
  onSignOut,
  defaultAboutOpen = false,
  defaultPartnerOpen = false,
}: {
  open: boolean;
  onClose: () => void;
  isLoggedIn: boolean;
  displayName: string;
  initials: string;
  onSignOut: () => void;
  defaultAboutOpen?: boolean;
  defaultPartnerOpen?: boolean;
}) {
  const [aboutOpen, setAboutOpen] = useState(defaultAboutOpen);
  const [partnerOpen, setPartnerOpen] = useState(defaultPartnerOpen);

  if (!open) return null;

  return (
    <div className="border-t border-rose-100 bg-white lg:hidden">
      <nav className="mx-auto max-w-7xl px-4 py-4 sm:px-6">
        <div className="flex flex-col gap-1">
          {PRIMARY_NAV_ITEMS.map((item) => (
            <MobileNavLink key={item.href} href={item.href} onClick={onClose}>
              {item.label}
            </MobileNavLink>
          ))}

          <MobileNavAccordion
            label="About"
            open={aboutOpen}
            onToggle={() => setAboutOpen((prev) => !prev)}
            items={ABOUT_NAV_ITEMS}
            onNavigate={onClose}
          />

          <MobileNavAccordion
            label="Partner"
            open={partnerOpen}
            onToggle={() => setPartnerOpen((prev) => !prev)}
            items={PARTNER_NAV_ITEMS}
            onNavigate={onClose}
          />
        </div>

        <div className="mt-4 flex flex-col gap-2 border-t border-rose-100 pt-4">
          {isLoggedIn ? (
            <>
              <div className="flex items-center gap-3 rounded-lg border border-emerald-200/70 bg-emerald-50/60 px-3 py-2">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FF5C62] to-[#926efb] text-sm font-bold text-white">
                  {initials}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-gray-800">
                    {displayName}
                  </p>
                  <p className="text-xs font-medium text-emerald-700">
                    Signed in
                  </p>
                </div>
              </div>
              <MobileNavActionLink
                href="/dashboard"
                onClick={onClose}
                tone="primary"
              >
                Go to dashboard
              </MobileNavActionLink>
              <MobileNavActionButton
                tone="outline"
                onClick={() => {
                  onClose();
                  onSignOut();
                }}
              >
                Sign out
              </MobileNavActionButton>
            </>
          ) : (
            <>
              <MobileNavActionLink href="/signin" onClick={onClose} tone="outline">
                Login
              </MobileNavActionLink>
              <MobileNavActionLink href="/signup" onClick={onClose} tone="primary">
                Sign Up
              </MobileNavActionLink>
            </>
          )}
        </div>
      </nav>
    </div>
  );
}
