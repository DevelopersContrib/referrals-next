import type { Metadata } from "next";
import Link from "next/link";
import { memberFromUnsubscribeLink } from "@/lib/unsubscribe-member";

export const metadata: Metadata = {
  title: "Unsubscribe",
  robots: { index: false, follow: false },
};

type Search = { m?: string; e?: string; t?: string; done?: string };

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const sp = await searchParams;
  const done = sp.done === "1";
  const valid = !done && (await memberFromUnsubscribeLink(sp).catch(() => null)) != null;
  const query = new URLSearchParams({ m: sp.m || "", e: sp.e || "", t: sp.t || "" });

  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <h1
        className="text-3xl font-bold text-gray-900"
        style={{ fontFamily: "var(--font-dosis), sans-serif" }}
      >
        {done ? "You're unsubscribed" : valid ? "Stop these emails?" : "This link isn't valid"}
      </h1>
      <p className="mt-3 text-base leading-relaxed text-gray-600">
        {done
          ? "We won't send you any more tips or reminders. You'll still get emails about your account, like receipts and password resets."
          : valid
            ? `We'll stop sending tips and reminders to ${sp.e}. You'll still get emails about your account.`
            : "Please use the unsubscribe link in the latest email we sent you, or contact support and we'll take you off the list."}
      </p>
      {valid ? (
        <form method="post" action={`/api/unsubscribe?${query}`} className="mt-7">
          <button
            type="submit"
            className="min-h-12 rounded-xl bg-[#d63a40] px-6 text-base font-semibold text-white transition hover:bg-[#c2343a]"
          >
            Unsubscribe
          </button>
        </form>
      ) : (
        <Link
          href={done ? "/" : "/support"}
          className="mt-7 inline-block font-semibold text-[#d63a40] underline-offset-4 hover:underline"
        >
          {done ? "Back to Referrals.com" : "Contact support"}
        </Link>
      )}
    </div>
  );
}
