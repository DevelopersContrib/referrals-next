"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Send,
  CheckCircle,
  Sparkles,
  Mail,
  Bot,
  UserRound,
  Shield,
  StickyNote,
} from "lucide-react";
import {
  formatSupportMessageBody,
  supportAuthorLabel,
} from "@/lib/support-message-format";

type Message = {
  id: number;
  author_type: string;
  body: string;
  is_internal: boolean;
  created_at: string;
};

type Ticket = {
  id: number;
  public_id: string;
  subject: string;
  status: string;
  source: string;
  ai_handling: boolean;
  requester_name: string | null;
  requester_email: string | null;
  messages: Message[];
};

function statusTone(status: string) {
  switch (status) {
    case "waiting_on_staff":
      return "bg-red-100 text-red-800 border-red-200";
    case "waiting_on_contractor":
      return "bg-amber-100 text-amber-900 border-amber-200";
    case "resolved":
      return "bg-emerald-100 text-emerald-900 border-emerald-200";
    case "spam":
      return "bg-orange-100 text-orange-900 border-orange-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

function AuthorIcon({
  authorType,
  isInternal,
}: {
  authorType: string;
  isInternal: boolean;
}) {
  if (isInternal) return <StickyNote className="h-3.5 w-3.5" />;
  if (authorType === "agent") return <Bot className="h-3.5 w-3.5" />;
  if (authorType === "staff" || authorType === "system")
    return <Shield className="h-3.5 w-3.5" />;
  return <UserRound className="h-3.5 w-3.5" />;
}

export default function AdminSupportTicketPage() {
  const params = useParams();
  const id = params.id as string;
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [tips, setTips] = useState<string[]>([]);
  const [internalNote, setInternalNote] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/admin/support/tickets/${id}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.error) setError(data.error);
        else setTicket(data.ticket);
      })
      .catch(() => {
        if (!cancelled) setError("Failed to load ticket");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function sendReply() {
    if (!reply.trim()) return;
    setSending(true);
    setError("");
    try {
      const r = await fetch(`/api/admin/support/tickets/${id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: reply, is_internal: internalNote }),
      });
      const data = await r.json();
      if (data.error) setError(data.error);
      else {
        setReply("");
        setTips([]);
        setTicket(data.ticket);
      }
    } catch {
      setError("Failed to send reply");
    } finally {
      setSending(false);
    }
  }

  async function aiDraft() {
    setDrafting(true);
    setError("");
    try {
      const r = await fetch(`/api/admin/support/tickets/${id}/ai-draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await r.json();
      if (data.error) setError(data.error);
      else {
        if (data.draft) setReply(data.draft);
        setTips(data.tips || []);
      }
    } catch {
      setError("AI draft failed");
    } finally {
      setDrafting(false);
    }
  }

  async function setStatus(next: string) {
    const r = await fetch(`/api/admin/support/tickets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    const data = await r.json();
    if (data.ticket) setTicket(data.ticket);
  }

  if (loading) return <p className="text-slate-600">Loading…</p>;
  if (!ticket)
    return <p className="text-red-700">{error || "Ticket not found"}</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link
        href="/admin/support"
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#D63A40]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to inbox
      </Link>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-[#D63A40]">
                {ticket.public_id}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusTone(ticket.status)}`}
              >
                {ticket.status.replace(/_/g, " ")}
              </span>
              {ticket.ai_handling && (
                <span className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 text-[11px] font-semibold text-violet-800">
                  <Sparkles className="h-3 w-3" />
                  AI active
                </span>
              )}
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                {ticket.source.replace(/_/g, " ")}
              </span>
            </div>
            <h1 className="mt-2 text-xl font-bold text-slate-900">
              {ticket.subject}
            </h1>
            <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-slate-600">
              <Mail className="h-3.5 w-3.5 text-slate-400" />
              {ticket.requester_name || "Guest"}
              {ticket.requester_email ? ` · ${ticket.requester_email}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={ticket.status}
              onChange={(e) => setStatus(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="open">Open</option>
              <option value="waiting_on_staff">Waiting on staff</option>
              <option value="waiting_on_contractor">Waiting on customer</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
              <option value="spam">Spam</option>
            </select>
            <button
              type="button"
              onClick={() => setStatus("spam")}
              className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100"
            >
              Mark as spam
            </button>
            <button
              type="button"
              onClick={() => setStatus("resolved")}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              <CheckCircle className="h-4 w-4" />
              Resolve
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {ticket.messages.map((m) => {
          const fromStaff =
            !m.is_internal &&
            (m.author_type === "staff" || m.author_type === "agent");
          const body = formatSupportMessageBody(m.body);
          return (
            <div
              key={m.id}
              className={`rounded-xl border p-4 shadow-sm ${
                m.is_internal
                  ? "border-amber-200 bg-amber-50"
                  : fromStaff
                    ? "ml-4 border-rose-200 bg-rose-50 sm:ml-10"
                    : "mr-4 border-slate-200 bg-white sm:mr-10"
              }`}
            >
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <AuthorIcon
                    authorType={m.author_type}
                    isInternal={m.is_internal}
                  />
                  {supportAuthorLabel(m.author_type, m.is_internal)}
                </span>
                <span className="font-medium tabular-nums text-slate-500">
                  {new Date(m.created_at).toLocaleString()}
                </span>
              </div>
              <div className="whitespace-pre-wrap text-[15px] leading-relaxed text-slate-900">
                {body || "(empty message)"}
              </div>
            </div>
          );
        })}
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={internalNote}
              onChange={(e) => setInternalNote(e.target.checked)}
              className="rounded border-slate-300"
            />
            Internal note only
          </label>
          {!internalNote && (
            <button
              type="button"
              onClick={aiDraft}
              disabled={drafting}
              className="inline-flex items-center gap-1 text-sm font-medium text-violet-700 hover:underline disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {drafting ? "Drafting…" : "AI draft reply"}
            </button>
          )}
        </div>
        {tips.length > 0 && (
          <ul className="list-disc space-y-1 pl-4 text-xs text-slate-500">
            {tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
        <textarea
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          placeholder={
            internalNote
              ? "Internal note…"
              : "Write a clear, professional reply…"
          }
          rows={6}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm leading-relaxed text-slate-900 outline-none placeholder:text-slate-400 focus:border-[#D63A40] focus:ring-2 focus:ring-[#D63A40]/20"
        />
        <button
          type="button"
          onClick={sendReply}
          disabled={sending || !reply.trim()}
          className="inline-flex items-center gap-2 rounded-lg bg-[#D63A40] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#B83239] disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          {internalNote ? "Add note" : "Send reply"}
        </button>
      </div>

      {error && <p className="text-sm font-medium text-red-700">{error}</p>}
    </div>
  );
}
