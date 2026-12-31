"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, MessageSquare, Send } from "lucide-react";

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  text: string;
  createdAt: string;
}

interface BookingChatBoxProps {
  bookingId: string;
  title?: string;
}

export function BookingChatBox({
  bookingId,
  title = "Booking Conversation",
}: BookingChatBoxProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const loadMessages = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch(`/api/v1/bookings/${bookingId}/messages`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (res.ok && json.success) {
          setMessages(json.data.messages);
          setCurrentUserId(json.data.currentUserId);
          setIsReadOnly(json.data.isReadOnly);
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [bookingId]
  );

  useEffect(() => {
    loadMessages(false);
    const interval = setInterval(() => loadMessages(true), 8000);
    return () => clearInterval(interval);
  }, [loadMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    if (!text.trim() || sending || isReadOnly) return;

    setSending(true);
    setError("");
    try {
      const res = await fetch(`/api/v1/bookings/${bookingId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || "Could not send message.");
        return;
      }
      setMessages((prev) => [...prev, json.data.message]);
      setText("");
    } catch {
      setError("Network error while sending message.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="border-2 border-[#09090b] bg-[#f5f6f2]">
      {/* Obsidian Header */}
      <div className="flex items-center justify-between border-b-2 border-[#b3fc00] bg-[#09090b] px-4 py-2.5 text-white">
        <span className="flex items-center gap-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-white">
          <MessageSquare className="h-3.5 w-3.5 text-[#b3fc00]" />
          {title}
        </span>
        {isReadOnly ? (
          <span className="border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-zinc-400">
            Archived
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#b3fc00]">
            <span className="h-1.5 w-1.5 bg-[#b3fc00]" />
            Live Thread
          </span>
        )}
      </div>

      {/* Messages Feed */}
      <div className="max-h-64 space-y-3 overflow-y-auto p-4">
        {loading ? (
          <div className="flex items-center justify-center py-6 font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-600">
            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin text-[#09090b]" />
            Loading messages...
          </div>
        ) : messages.length === 0 ? (
          <p className="border border-dashed border-zinc-300 bg-white py-6 text-center text-xs font-medium text-zinc-500">
            No messages yet. Coordinate arrival timing or site instructions here.
          </p>
        ) : (
          messages.map((m) => {
            const isMine = m.senderId === currentUserId;
            return (
              <div
                key={m.id}
                className={`flex flex-col ${
                  isMine ? "items-end" : "items-start"
                }`}
              >
                <span className="mb-1 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  {isMine
                    ? "You"
                    : `${m.senderName} (${m.senderRole.replace(/_/g, " ")})`}
                </span>
                <div
                  className={`max-w-[84%] border px-3.5 py-2 text-xs leading-relaxed ${
                    isMine
                      ? "border-[#09090b] bg-[#b3fc00] font-semibold text-[#09090b]"
                      : "border-[#09090b] bg-white text-zinc-900"
                  }`}
                >
                  {m.text}
                </div>
                <span className="mt-1 font-mono text-[9px] font-semibold text-zinc-400">
                  {new Date(m.createdAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {error && (
        <p className="border-t border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700">
          {error}
        </p>
      )}

      {!isReadOnly && (
        <form
          onSubmit={handleSend}
          className="flex items-center gap-2 border-t border-[#09090b] bg-white p-2.5"
        >
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write a message..."
            className="flex-1 border border-zinc-300 bg-[#f5f6f2] px-3 py-2 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-[#09090b] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#b3fc00]"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className="inline-flex items-center gap-1.5 border border-[#09090b] bg-[#b3fc00] px-3.5 py-2 font-mono text-[11px] font-extrabold uppercase tracking-wider text-[#09090b] transition-colors hover:bg-[#a1e300] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {sending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            Send
          </button>
        </form>
      )}
    </div>
  );
}
