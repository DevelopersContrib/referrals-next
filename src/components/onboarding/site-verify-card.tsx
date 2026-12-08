"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  verificationMetaTag,
  verificationSnippet,
} from "@/lib/domain-verify-snippet";

export function SiteVerifyCard({
  brandId,
  domain,
  token: tokenProp,
  verified,
  onVerified,
}: {
  brandId: number;
  domain: string;
  token: string | null;
  verified: boolean;
  onVerified: () => void;
}) {
  const [token, setToken] = useState(tokenProp || "");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<"script" | "meta" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showMeta, setShowMeta] = useState(false);

  useEffect(() => {
    if (token || verified) return;
    let cancelled = false;
    fetch(`/api/brands/${brandId}/verify`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (data.verified) onVerified();
        if (typeof data.token === "string") setToken(data.token);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [brandId, token, verified, onVerified]);

  const snippet = token ? verificationSnippet(token) : "";
  const meta = token ? verificationMetaTag(token) : "";

  async function copy(which: "script" | "meta") {
    const text = which === "script" ? snippet : meta;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      setError("Could not copy. Select the snippet and copy it yourself.");
    }
  }

  async function verify() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/brands/${brandId}/verify`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "We couldn't verify the site yet.");
        return;
      }
      onVerified();
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (verified) {
    return (
      <div className="mt-8 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
        <Check className="h-4 w-4" />
        {domain} is verified. You can launch a campaign.
      </div>
    );
  }

  return (
    <div className="mt-8 rounded-3xl border border-violet-200 bg-white p-6 shadow-sm">
      <p className="flex items-center gap-2 text-sm font-semibold text-gray-900">
        <ShieldCheck className="h-4 w-4 text-violet-600" />
        Prove you own {domain}
      </p>
      <p className="mt-2 text-sm leading-relaxed text-gray-600">
        Paste this snippet in the <code className="rounded bg-gray-100 px-1">&lt;head&gt;</code>{" "}
        of your homepage, publish the page, then click Verify. We check for the
        tag — we do not run scripts on your site.
      </p>

      <pre className="mt-4 overflow-x-auto rounded-xl bg-slate-950 p-4 text-xs leading-relaxed text-slate-100">
        {snippet}
      </pre>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => copy("script")}>
          {copied === "script" ? (
            <Check className="mr-1.5 h-3.5 w-3.5" />
          ) : (
            <Copy className="mr-1.5 h-3.5 w-3.5" />
          )}
          {copied === "script" ? "Copied" : "Copy snippet"}
        </Button>
        <Button type="button" size="sm" onClick={verify} disabled={busy}>
          {busy ? (
            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
          ) : (
            <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
          )}
          Verify site
        </Button>
        <button
          type="button"
          className="text-xs font-medium text-gray-500 underline-offset-2 hover:underline"
          onClick={() => setShowMeta((v) => !v)}
        >
          {showMeta ? "Hide meta tag" : "Can't add a script? Use a meta tag"}
        </button>
      </div>

      {showMeta && (
        <div className="mt-3">
          <pre className="overflow-x-auto rounded-xl bg-slate-950 p-4 text-xs text-slate-100">
            {meta}
          </pre>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-2"
            onClick={() => copy("meta")}
          >
            {copied === "meta" ? "Copied" : "Copy meta tag"}
          </Button>
        </div>
      )}

      {error && (
        <p className="mt-3 rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
