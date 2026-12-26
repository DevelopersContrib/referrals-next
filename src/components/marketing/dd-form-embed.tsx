"use client";

import { useEffect, useRef } from "react";

const DD_DOMAIN = "referrals.com";
const DD_SCRIPT = "https://www.domaindirectory.com/widget/dd-forms.js";

export type DdFormType = "offer" | "partner" | "staffing" | "inquire";

export function DdFormEmbed({
  formType,
  title,
}: {
  formType: DdFormType;
  title: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const hosted = `https://www.domaindirectory.com/forms/${formType}/${DD_DOMAIN}`;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.innerHTML = "";
    const mount = document.createElement("div");
    mount.setAttribute("data-dd-form", formType);
    mount.setAttribute("data-dd-domain", DD_DOMAIN);
    host.appendChild(mount);

    const script = document.createElement("script");
    script.src = `${DD_SCRIPT}?v=${Date.now()}`;
    script.defer = true;
    document.body.appendChild(script);
    return () => {
      script.remove();
    };
  }, [formType]);

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-white shadow-xl shadow-black/20">
      <div className="border-b border-slate-100 px-5 py-4">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#D63A40]">
          DomainDirectory form
        </p>
        <h2 className="mt-1 text-lg font-semibold text-slate-900">{title}</h2>
      </div>
      <div ref={hostRef} className="min-h-[640px] bg-white p-3 sm:p-4" />
      <p className="border-t border-slate-100 px-5 py-3 text-sm text-slate-500">
        Prefer a full page?{" "}
        <a
          href={hosted}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-[#D63A40] underline-offset-2 hover:underline"
        >
          Open the DomainDirectory {formType} form
        </a>
        .
      </p>
    </div>
  );
}
