"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, ScrollText } from "lucide-react";
import { AnimatedDropdown } from "@/components/ui/AnimatedDropdown";

interface AuditEntry {
  id: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  ipAddress: string;
  createdAt: string;
}

const ACTION_OPTIONS = [
  { value: "all", label: "All Actions" },
  { value: "ADMIN_CREATED", label: "Admin Created" },
  { value: "ADMIN_UPDATED", label: "Admin Updated" },
  { value: "SECTOR_CREATED", label: "Sector Created" },
  { value: "SECTOR_UPDATED", label: "Sector Updated" },
  { value: "SECTOR_DELETED", label: "Sector Deleted" },
  { value: "BUSINESS_KYC_APPROVED", label: "KYC Approved" },
  { value: "BUSINESS_KYC_REJECTED", label: "KYC Rejected" },
];

export default function AdminAuditLogsPage() {
  const [actionFilter, setActionFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/v1/admin/audit-logs?action=${actionFilter}&page=${page}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (res.ok && json.success) {
        setLogs(json.data.logs);
        setTotalPages(json.data.pagination.totalPages);
      }
    } finally {
      setLoading(false);
    }
  }, [actionFilter, page]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-300 pb-5">
        <div>
          <span className="inline-block border border-[#09090b] bg-[#b3fc00] px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#09090b]">
            COMPLIANCE TRAIL
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-zinc-950 sm:text-3xl">
            Audit Logs
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Immutable trail of every administrative action executed on the
            platform.
          </p>
        </div>

        <div className="w-60">
          <AnimatedDropdown
            options={ACTION_OPTIONS}
            value={actionFilter}
            onChange={(val) => {
              setActionFilter(val);
              setPage(1);
            }}
          />
        </div>
      </div>

      <div className="overflow-hidden border border-[#09090b] bg-white">
        {loading ? (
          <div className="flex items-center justify-center py-16 font-mono text-xs font-bold uppercase tracking-wider text-zinc-600">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#09090b]" />
            Loading audit trail...
          </div>
        ) : logs.length === 0 ? (
          <div className="p-12 text-center">
            <ScrollText className="mx-auto mb-2.5 h-8 w-8 text-zinc-400" />
            <p className="text-xs font-bold text-zinc-600">
              No audit records match this filter.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b-2 border-[#b3fc00] bg-[#09090b] font-mono text-[10px] font-extrabold uppercase tracking-wider text-zinc-300">
                <tr>
                  <th className="px-4 py-3.5">Timestamp</th>
                  <th className="px-4 py-3.5">Actor</th>
                  <th className="px-4 py-3.5">Action</th>
                  <th className="px-4 py-3.5">Summary</th>
                  <th className="px-4 py-3.5">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {logs.map((log) => (
                  <tr
                    key={log.id}
                    className="transition-colors hover:bg-[#f7ffe6]/60"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-zinc-600">
                      {new Date(log.createdAt).toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-xs font-extrabold text-zinc-950">
                        {log.actorEmail}
                      </p>
                      <p className="font-mono text-[10px] font-bold uppercase text-zinc-500">
                        {log.actorRole}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="border border-[#09090b] bg-[#f7ffe6] px-2 py-0.5 font-mono text-[10px] font-extrabold uppercase text-[#121900]">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-zinc-800">
                      {log.summary}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] font-bold text-zinc-600">
                      {log.targetCollection}:{log.targetId.slice(-6)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-[#09090b] bg-[#f5f6f2] px-4 py-3 font-mono text-xs text-zinc-700">
          <span>
            PAGE <strong className="text-zinc-950">{page}</strong> OF{" "}
            <strong className="text-zinc-950">{totalPages}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-3 py-1.5 text-[11px] font-extrabold uppercase text-zinc-950 hover:bg-[#b3fc00] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 border border-[#09090b] bg-white px-3 py-1.5 text-[11px] font-extrabold uppercase text-zinc-950 hover:bg-[#b3fc00] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
