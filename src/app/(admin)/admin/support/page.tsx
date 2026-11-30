"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { LifeBuoy, Mail, Clock, User, Search, ShieldAlert, Trash2 } from "lucide-react";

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
};

const STATUS_FILTERS = new Set([
  "open",
  "waiting_on_staff",
  "waiting_on_contractor",
  "resolved",
  "closed",
  "spam",
]);

export default function AdminSupportPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [spamCount, setSpamCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [source, setSource] = useState("");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());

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

  async function search() {
    setLoading(true);
    setError("");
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
    if (selected.size === tickets.length) setSelected(new Set());
    else setSelected(new Set(tickets.map((t) => t.id)));
  }

  async function bulk(action: "mark_spam" | "delete_spam" | "scan_spam") {
    if (action !== "scan_spam" && selected.size === 0) return;
    if (action === "delete_spam") {
      const ok = window.confirm(
        `Delete ${selected.size} spam ticket(s) from the database? This cannot be undone.`,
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
          ids: action === "scan_spam" && selected.size === 0 ? undefined : [...selected],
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

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <LifeBuoy className="h-7 w-7 text-[#ff646c]" />
          Support
        </h1>
        <p className="text-gray-400 mt-1 text-sm">
          AI-first contact + inbound email · <code className="text-gray-500">site=referrals</code>
        </p>
      </div>

      <div className="flex flex-wrap gap-3 items-end">
        <div className="min-w-[140px]">
          <label className="text-xs text-gray-500 block mb-1">Status</label>
          <select
            value={status}
            onChange={(e) => changeStatus(e.target.value)}
            className="w-full rounded-lg border border-white/10 bg-[#292A2D] text-gray-200 px-3 py-2 text-sm"
          >
            <option value="">Queue (hide spam)</option>
            <option value="open">Open</option>
            <option value="waiting_on_staff">Waiting on staff</option>
            <option value="waiting_on_contractor">Waiting on customer</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
            <option value="spam">Spam</option>
          </select>
        </div>
        <div className="min-w-[160px]">
          <label className="text-xs text-gray-500 block mb-1">Source</label>
          <select
            value={source}
            onChange={(e) => {
              setLoading(true);
              setSource(e.target.value);
            }}
            className="w-full rounded-lg border border-white/10 bg-[#292A2D] text-gray-200 px-3 py-2 text-sm"
          >
            <option value="">All</option>
            <option value="contact_form">Contact form</option>
            <option value="inbound_email">Inbound email</option>
          </select>
        </div>
        <div className="flex-1 min-w-[200px] flex gap-2">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="RF-1234, email, subject…"
            onKeyDown={(e) => e.key === "Enter" && search()}
            className="flex-1 rounded-lg border border-white/10 bg-[#292A2D] px-3 py-2 text-sm text-white"
          />
          <button
            type="button"
            onClick={search}
            className="px-3 py-2 rounded-lg bg-[#D63A40] text-white hover:bg-[#B83239]"
          >
            <Search className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => bulk("scan_spam")}
          disabled={working || loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-950/30 px-3 py-2 text-sm text-amber-200 hover:bg-amber-950/50 disabled:opacity-50"
        >
          <ShieldAlert className="h-4 w-4" />
          {selected.size ? `Scan selected (${selected.size})` : "Mark likely spam"}
        </button>
        <button
          type="button"
          onClick={() => bulk("mark_spam")}
          disabled={working || selected.size === 0}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-sm text-gray-200 hover:bg-white/5 disabled:opacity-50"
        >
          Mark as spam
        </button>
        {showingSpam && (
          <button
            type="button"
            onClick={() => bulk("delete_spam")}
            disabled={working || selected.size === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2 text-sm text-red-200 hover:bg-red-950/50 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" />
            Delete selected
          </button>
        )}
        <Link
          href="/admin/support?status=spam"
          className="ml-auto text-sm text-amber-300 hover:underline"
        >
          {spamCount} spam
        </Link>
      </div>

      {loading && <p className="text-gray-400">Loading…</p>}
      {working && <p className="text-amber-300 text-sm">Updating…</p>}
      {error && <p className="text-red-400">{error}</p>}

      {!loading && tickets.length === 0 && (
        <div className="rounded-xl border border-white/10 bg-[#292A2D] p-6 text-gray-400">
          {showingSpam
            ? "No spam tickets. Likely spam is marked automatically; you can also select tickets and Mark as spam."
            : "No tickets in this queue. Spam is hidden here — open the Spam filter to review and delete it."}
        </div>
      )}

      {tickets.length > 0 && (
        <label className="flex items-center gap-2 text-sm text-gray-400">
          <input
            type="checkbox"
            checked={selected.size === tickets.length && tickets.length > 0}
            onChange={toggleAll}
          />
          Select all on this page ({selected.size} selected)
        </label>
      )}

      <div className="grid gap-4">
        {tickets.map((t) => (
          <div
            key={t.id}
            className="rounded-xl border border-white/10 bg-[#292A2D] p-5 hover:border-[#ff646c]/40 transition-colors"
          >
            <div className="flex gap-3">
              <input
                type="checkbox"
                className="mt-1"
                checked={selected.has(t.id)}
                onChange={() => toggle(t.id)}
                aria-label={`Select ${t.public_id}`}
              />
              <Link href={`/admin/support/${t.id}`} className="min-w-0 flex-1 block">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm text-[#ff646c]">{t.public_id}</span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded ${
                          t.status === "spam"
                            ? "bg-amber-950/60 text-amber-200"
                            : "bg-white/5 text-gray-300"
                        }`}
                      >
                        {t.status}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded bg-white/5 text-gray-400">
                        {t.source}
                      </span>
                      {t.ai_handling && (
                        <span className="text-xs px-2 py-0.5 rounded bg-[#926efb]/20 text-[#926efb]">
                          AI
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg font-semibold text-white mt-2">{t.subject}</h2>
                  </div>
                  <div className="text-xs text-gray-500 flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {new Date(t.last_message_at).toLocaleString()}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-4 text-sm text-gray-400">
                  <span className="flex items-center gap-1.5">
                    <User className="h-4 w-4" />
                    {t.requester_name || "Guest"}
                  </span>
                  {t.requester_email && (
                    <span className="flex items-center gap-1.5">
                      <Mail className="h-4 w-4" />
                      {t.requester_email}
                    </span>
                  )}
                </div>
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
