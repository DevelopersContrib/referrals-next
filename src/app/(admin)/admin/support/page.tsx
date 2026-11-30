"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  LifeBuoy,
  Mail,
  Search,
  ShieldAlert,
  Trash2,
  CheckSquare,
  Square,
  Sparkles,
  Clock3,
  ChevronRight,
  Inbox,
} from "lucide-react";

type Ticket = {
  id: number;
  public_id: string;
  requester_name: string | null;
  requester_email: string | null;
  subject: string;
  status: string;
  source: string;
  ai_handling: boolean;
  last_message_at: string;
  priority?: string | null;
};

const STATUS_FILTERS = new Set([
  "open",
  "waiting_on_staff",
  "waiting_on_contractor",
  "resolved",
  "closed",
  "spam",
]);

const STATUS_TABS: { value: string; label: string }[] = [
  { value: "", label: "Inbox" },
  { value: "waiting_on_staff", label: "Needs reply" },
  { value: "waiting_on_contractor", label: "Awaiting customer" },
  { value: "open", label: "Open" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
  { value: "spam", label: "Spam" },
];

const BULK_STATUSES = [
  { value: "waiting_on_staff", label: "Needs reply" },
  { value: "waiting_on_contractor", label: "Awaiting customer" },
  { value: "open", label: "Open" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
  { value: "spam", label: "Spam" },
];

function statusTone(status: string) {
  switch (status) {
    case "waiting_on_staff":
      return "bg-red-100 text-red-800 border-red-200";
    case "waiting_on_contractor":
      return "bg-amber-100 text-amber-900 border-amber-200";
    case "open":
      return "bg-sky-100 text-sky-900 border-sky-200";
    case "resolved":
      return "bg-emerald-100 text-emerald-900 border-emerald-200";
    case "closed":
      return "bg-slate-100 text-slate-700 border-slate-200";
    case "spam":
      return "bg-orange-100 text-orange-900 border-orange-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

function statusLabel(status: string) {
  return (
    BULK_STATUSES.find((s) => s.value === status)?.label ||
    status.replace(/_/g, " ")
  );
}

function sourceLabel(source: string) {
  if (source === "contact_form") return "Contact form";
  if (source === "inbound_email") return "Email";
  if (source === "member_dashboard") return "Dashboard";
  return source.replace(/_/g, " ");
}

function relativeTime(iso: string) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "—";
  const diff = Date.now() - t;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 14) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

export default function AdminSupportPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [spamCount, setSpamCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [source, setSource] = useState(searchParams.get("source") || "");
  const [q, setQ] = useState(searchParams.get("q") || "");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkStatus, setBulkStatus] = useState("resolved");
  const [aiOnly, setAiOnly] = useState(false);

  const urlStatus = searchParams.get("status") || "";
  const status = STATUS_FILTERS.has(urlStatus) ? urlStatus : "";
  const showingSpam = status === "spam";

  async function fetchTickets(): Promise<{
    tickets?: Ticket[];
    spamCount?: number;
    error?: string;
  }> {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (source) params.set("source", source);
    if (q.trim()) params.set("q", q.trim());
    const r = await fetch(`/api/admin/support/tickets?${params}`);
    return r.json();
  }

  function applyTickets(data: {
    tickets?: Ticket[];
    spamCount?: number;
    error?: string;
  }) {
    if (data.error) {
      setError(data.error);
    } else {
      setError("");
      setTickets(data.tickets || []);
      setSpamCount(data.spamCount ?? 0);
      setSelected(new Set());
    }
    setLoading(false);
  }

  useEffect(() => {
    let cancelled = false;
    fetchTickets()
      .then((data) => {
        if (!cancelled) applyTickets(data);
      })
      .catch(() => {
        if (cancelled) return;
        setError("Failed to load tickets");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload when filters change
  }, [status, source]);

  const visibleTickets = useMemo(() => {
    if (!aiOnly) return tickets;
    return tickets.filter((t) => t.ai_handling);
  }, [tickets, aiOnly]);

  const needsReply = tickets.filter((t) => t.status === "waiting_on_staff").length;
  const awaiting = tickets.filter(
    (t) => t.status === "waiting_on_contractor",
  ).length;
  const aiActive = tickets.filter((t) => t.ai_handling).length;

  async function search() {
    setLoading(true);
    setError("");
    const params = new URLSearchParams(searchParams.toString());
    if (q.trim()) params.set("q", q.trim());
    else params.delete("q");
    if (source) params.set("source", source);
    else params.delete("source");
    const qs = params.toString();
    router.replace(qs ? `/admin/support?${qs}` : "/admin/support", {
      scroll: false,
    });
    try {
      applyTickets(await fetchTickets());
    } catch {
      setError("Failed to load tickets");
      setLoading(false);
    }
  }

  function changeStatus(next: string) {
    setLoading(true);
    const params = new URLSearchParams(searchParams.toString());
    if (next) params.set("status", next);
    else params.delete("status");
    const qs = params.toString();
    router.replace(qs ? `/admin/support?${qs}` : "/admin/support", {
      scroll: false,
    });
  }

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (
      selected.size === visibleTickets.length &&
      visibleTickets.length > 0
    ) {
      setSelected(new Set());
    } else {
      setSelected(new Set(visibleTickets.map((t) => t.id)));
    }
  }

  async function runBulk(
    action:
      | "mark_spam"
      | "delete_spam"
      | "delete"
      | "scan_spam"
      | "set_status",
    extra?: { status?: string },
  ) {
    if (action !== "scan_spam" && selected.size === 0) return;
    if (action === "delete" || action === "delete_spam") {
      const ok = window.confirm(
        `Permanently delete ${selected.size} ticket(s)? This cannot be undone.`,
      );
      if (!ok) return;
    }
    setWorking(true);
    setError("");
    try {
      const r = await fetch("/api/admin/support/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ids:
            action === "scan_spam" && selected.size === 0
              ? undefined
              : [...selected],
          ...(extra || {}),
        }),
      });
      const data = await r.json();
      if (!r.ok || data.error) {
        setError(data.error || "Bulk action failed");
      } else {
        applyTickets(await fetchTickets());
      }
    } catch {
      setError("Bulk action failed");
    } finally {
      setWorking(false);
    }
  }

  const allSelected =
    visibleTickets.length > 0 && selected.size === visibleTickets.length;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <LifeBuoy className="h-7 w-7 text-[#D63A40]" />
            Support inbox
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Search, filter, and triage customer tickets.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="min-w-[96px] rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-center">
            <p className="text-xl font-bold tabular-nums text-red-800">
              {loading ? "—" : needsReply}
            </p>
            <p className="text-[11px] font-medium text-red-700">Needs you</p>
          </div>
          <div className="min-w-[96px] rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-center">
            <p className="text-xl font-bold tabular-nums text-amber-900">
              {loading ? "—" : awaiting}
            </p>
            <p className="text-[11px] font-medium text-amber-800">Waiting</p>
          </div>
          <div className="min-w-[96px] rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-center">
            <p className="text-xl font-bold tabular-nums text-violet-900">
              {loading ? "—" : aiActive}
            </p>
            <p className="text-[11px] font-medium text-violet-800">AI active</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
        {STATUS_TABS.map((tab) => {
          const active = status === tab.value;
          return (
            <button
              key={tab.value || "inbox"}
              type="button"
              onClick={() => changeStatus(tab.value)}
              className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                active
                  ? "bg-slate-900 text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              {tab.label}
              {tab.value === "spam" && spamCount > 0 ? (
                <span className="ml-1.5 tabular-nums opacity-80">{spamCount}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[160px]">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Source
            </label>
            <select
              value={source}
              onChange={(e) => {
                setLoading(true);
                setSource(e.target.value);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-[#D63A40] focus:ring-2 focus:ring-[#D63A40]/20"
            >
              <option value="">All sources</option>
              <option value="contact_form">Contact form</option>
              <option value="inbound_email">Inbound email</option>
              <option value="member_dashboard">Member dashboard</option>
            </select>
          </div>
          <div className="min-w-[240px] flex-1">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Search
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="RF-1234, email, subject, name…"
                  onKeyDown={(e) => e.key === "Enter" && search()}
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-[#D63A40] focus:ring-2 focus:ring-[#D63A40]/20"
                />
              </div>
              <button
                type="button"
                onClick={search}
                className="rounded-lg bg-[#D63A40] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#B83239]"
              >
                Search
              </button>
            </div>
          </div>
          <label className="mb-0.5 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={aiOnly}
              onChange={(e) => setAiOnly(e.target.checked)}
              className="rounded border-slate-300"
            />
            <Sparkles className="h-3.5 w-3.5 text-violet-600" />
            AI active only
          </label>
        </div>
      </div>

      <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-md">
        <button
          type="button"
          onClick={toggleAll}
          disabled={visibleTickets.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40"
        >
          {allSelected ? (
            <CheckSquare className="h-4 w-4 text-[#D63A40]" />
          ) : (
            <Square className="h-4 w-4" />
          )}
          {selected.size ? `${selected.size} selected` : "Select all"}
        </button>

        <div className="hidden h-6 w-px bg-slate-200 sm:block" />

        <select
          value={bulkStatus}
          onChange={(e) => setBulkStatus(e.target.value)}
          disabled={selected.size === 0 || working}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:opacity-40"
        >
          {BULK_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => runBulk("set_status", { status: bulkStatus })}
          disabled={working || selected.size === 0}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40"
        >
          Apply status
        </button>

        <button
          type="button"
          onClick={() => runBulk("mark_spam")}
          disabled={working || selected.size === 0}
          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-40"
        >
          Mark spam
        </button>
        <button
          type="button"
          onClick={() => runBulk("scan_spam")}
          disabled={working || loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-40"
        >
          <ShieldAlert className="h-4 w-4" />
          {selected.size ? "Scan selected" : "Scan likely spam"}
        </button>
        <button
          type="button"
          onClick={() => runBulk(showingSpam ? "delete_spam" : "delete")}
          disabled={working || selected.size === 0}
          className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-800 hover:bg-red-100 disabled:opacity-40"
        >
          <Trash2 className="h-4 w-4" />
          Delete
        </button>

        <Link
          href="/admin/support?status=spam"
          className="ml-auto text-sm font-medium text-amber-800 hover:underline"
        >
          {spamCount} in spam
        </Link>
      </div>

      {loading && <p className="text-sm text-slate-600">Loading tickets…</p>}
      {working && (
        <p className="text-sm font-medium text-amber-800">
          Updating selected tickets…
        </p>
      )}
      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {!loading && visibleTickets.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <Inbox className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-4 text-base font-semibold text-slate-800">
            {showingSpam
              ? "No spam tickets here"
              : aiOnly
                ? "No AI-active tickets in this view"
                : "Inbox is clear for this filter"}
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
            Try another status tab, clear AI-only, or search by ticket id / email.
          </p>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {visibleTickets.map((t) => {
          const checked = selected.has(t.id);
          return (
            <div
              key={t.id}
              className={`group flex items-stretch border-b border-slate-100 last:border-b-0 ${
                checked ? "bg-rose-50" : "hover:bg-slate-50"
              }`}
            >
              <label className="flex w-12 shrink-0 cursor-pointer items-center justify-center">
                <input
                  type="checkbox"
                  className="size-4 rounded border-slate-300"
                  checked={checked}
                  onChange={() => toggle(t.id)}
                  aria-label={`Select ${t.public_id}`}
                />
              </label>
              <Link
                href={`/admin/support/${t.id}`}
                className="min-w-0 flex-1 px-2 py-3.5 pr-4 sm:px-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold tracking-wide text-[#D63A40]">
                        {t.public_id}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusTone(t.status)}`}
                      >
                        {statusLabel(t.status)}
                      </span>
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {sourceLabel(t.source)}
                      </span>
                      {t.ai_handling && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-800">
                          <Sparkles className="h-3 w-3" />
                          AI
                        </span>
                      )}
                      {t.priority === "high" && (
                        <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                          High
                        </span>
                      )}
                    </div>
                    <h2 className="mt-1.5 truncate text-[15px] font-semibold text-slate-900 group-hover:text-[#D63A40]">
                      {t.subject || "(no subject)"}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate">
                          {t.requester_name || "Guest"}
                          {t.requester_email ? ` · ${t.requester_email}` : ""}
                        </span>
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-xs font-medium text-slate-500">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock3 className="h-3.5 w-3.5" />
                      {relativeTime(t.last_message_at)}
                    </span>
                    <ChevronRight className="h-4 w-4 text-slate-300 transition group-hover:text-slate-500" />
                  </div>
                </div>
              </Link>
            </div>
          );
        })}
      </div>

      {!loading && visibleTickets.length > 0 && (
        <p className="text-center text-xs font-medium text-slate-500">
          Showing {visibleTickets.length}
          {aiOnly ? " AI-active" : ""} ticket
          {visibleTickets.length === 1 ? "" : "s"}
          {status ? ` · ${statusLabel(status)}` : " · all non-spam"}
        </p>
      )}
    </div>
  );
}
