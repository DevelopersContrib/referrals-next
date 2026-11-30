import { NextResponse } from "next/server";
import { adminApiGuard, requirePlatformAdminApi } from "@/lib/require-platform-admin";
import {
  listPanelTickets,
  markPanelTicketsSpam,
  deletePanelSpamTickets,
  deletePanelTickets,
  bulkUpdatePanelTickets,
  scanPanelTicketsForSpam,
} from "@/lib/support-tickets";

export async function GET(req: Request) {
  const denied = await adminApiGuard();
  if (denied) return denied;

  const sp = new URL(req.url).searchParams;
  const { tickets, spamCount } = await listPanelTickets({
    status: sp.get("status") || undefined,
    source: sp.get("source") || undefined,
    q: sp.get("q") || undefined,
  });
  return NextResponse.json({ tickets, spamCount });
}

export async function POST(req: Request) {
  const gate = await requirePlatformAdminApi();
  if (!gate.ok) {
    return NextResponse.json(
      { error: gate.status === 401 ? "Unauthorized" : "Forbidden" },
      { status: gate.status },
    );
  }

  try {
    const body = (await req.json()) as {
      action?: string;
      ids?: unknown;
      status?: string;
      priority?: string;
    };
    if (body.action === "mark_spam") {
      const result = await markPanelTicketsSpam(body.ids);
      return NextResponse.json(result);
    }
    if (body.action === "delete_spam") {
      const result = await deletePanelSpamTickets(body.ids);
      return NextResponse.json(result);
    }
    if (body.action === "delete") {
      const result = await deletePanelTickets(body.ids);
      return NextResponse.json(result);
    }
    if (body.action === "set_status" || body.action === "bulk_update") {
      const result = await bulkUpdatePanelTickets(body.ids, {
        status: body.status,
        priority: body.priority,
      });
      return NextResponse.json(result);
    }
    if (body.action === "scan_spam") {
      const result = await scanPanelTicketsForSpam(body.ids);
      return NextResponse.json(result);
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Could not update tickets" }, { status: 500 });
  }
}
