import Link from "next/link";
import { DdFormEmbed, type DdFormType } from "@/components/marketing/dd-form-embed";

export type VentureCard = {
  title: string;
  body: string;
};

export function VenturePage({
  eyebrow,
  title,
  lead,
  cards,
  formType,
  formTitle,
  primaryHref,
  primaryLabel,
  secondaryHref,
  secondaryLabel,
}: {
  eyebrow: string;
  title: string;
  lead: string;
  cards: VentureCard[];
  formType: DdFormType;
  formTitle: string;
  primaryHref: string;
  primaryLabel: string;
  secondaryHref: string;
  secondaryLabel: string;
}) {
  return (
    <div className="bg-[#16181c] text-white">
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,92,98,0.28),transparent_42%),radial-gradient(circle_at_80%_20%,rgba(146,110,251,0.22),transparent_36%)]" />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:px-8 lg:py-24">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#ff8b90]">
              {eyebrow}
            </p>
            <h1
              className="mt-4 max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl"
              style={{ fontFamily: "var(--font-dosis), sans-serif" }}
            >
              {title}
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
              {lead}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href={primaryHref}
                className="inline-flex min-h-11 items-center rounded-xl bg-[#ff5c62] px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-[#ff5c62]/25 transition hover:bg-[#e14b52]"
              >
                {primaryLabel}
              </Link>
              <Link
                href={secondaryHref}
                className="inline-flex min-h-11 items-center rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                {secondaryLabel}
              </Link>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            {cards.map((card) => (
              <article
                key={card.title}
                className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm"
              >
                <h2 className="text-lg font-semibold text-white">{card.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">{card.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-white/5 bg-[#111316] py-16">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.85fr_1.15fr] lg:px-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#ff8b90]">
              Send it through DomainDirectory
            </p>
            <h2
              className="mt-3 text-3xl font-bold"
              style={{ fontFamily: "var(--font-dosis), sans-serif" }}
            >
              {formTitle}
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-300">
              This page uses the DomainDirectory embed from{" "}
              <a
                href="https://www.domaindirectory.com/developer"
                className="text-white underline-offset-2 hover:underline"
              >
                domaindirectory.com/developer
              </a>
              . The widget posts into the DomainDirectory database for referrals.com.
            </p>
          </div>
          <DdFormEmbed formType={formType} title={formTitle} />
        </div>
      </section>
    </div>
  );
}
