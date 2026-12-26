import { NextRequest, NextResponse } from "next/server";
import { memberFromUnsubscribeLink, unsubscribeMember } from "@/lib/unsubscribe-member";

/**
 * Unsubscribe from product tips and onboarding emails.
 * POST does it (the page's button, or a mail app's one-click unsubscribe).
 * GET only opens the page, so link scanners can't unsubscribe anyone.
 */
function pageUrl(req: NextRequest, done?: boolean) {
  const url = new URL("/unsubscribe", req.nextUrl.origin);
  if (done) url.searchParams.set("done", "1");
  else url.search = req.nextUrl.search;
  return url;
}

export function GET(req: NextRequest) {
  return NextResponse.redirect(pageUrl(req), 302);
}

export async function POST(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  try {
    const memberId = await memberFromUnsubscribeLink({
      m: sp.get("m"),
      e: sp.get("e"),
      t: sp.get("t"),
    });
    if (!memberId) {
      return NextResponse.json({ error: "This link isn't valid." }, { status: 400 });
    }
    await unsubscribeMember(memberId);
    return NextResponse.redirect(pageUrl(req, true), 303);
  } catch (err) {
    console.error("[unsubscribe] failed:", err);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
