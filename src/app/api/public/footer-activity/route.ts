import { NextResponse } from "next/server";
import { getFooterActivity } from "@/lib/footer-activity";

export const dynamic = "force-dynamic";

/** Public footer cards — recent campaigns + live stats. No auth. */
export async function GET() {
  const data = await getFooterActivity();
  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
    },
  });
}
