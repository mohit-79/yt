import { useCallback, useEffect, useState } from "react";
import { Check, CheckCheck, RefreshCw, RotateCcw, Terminal, Trash2, X } from "lucide-react";
import { Button } from "./Button";
import {
  approveAllRequests,
  deleteSongRequest,
  fetchSongRequests,
  updateRequestStatus,
} from "../services/api";
import { formatDuration } from "../utils/formatDuration";
import type { SongRequest } from "../types/media";

export function AdminRequestsView() {
  const [requests, setRequests] = useState<SongRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [adminPin, setAdminPin] = useState(() =>
    typeof localStorage !== "undefined" ? localStorage.getItem("yt_admin_pin") || "" : ""
  );
  const [pinError, setPinError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchSongRequests();
      setRequests(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const pendingCount = requests.filter((r) => r.status === "pending").length;
  const approvedCount = requests.filter((r) => r.status === "approved").length;
  const doneCount = requests.filter((r) => r.status === "done").length;

  const handleApproveAll = async () => {
    setPinError(null);
    try {
      await approveAllRequests();
      await load();
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "Invalid Admin PIN");
    }
  };

  const handleStatus = async (id: string, status: "approved" | "rejected" | "done") => {
    setPinError(null);
    try {
      await updateRequestStatus(id, status);
      await load();
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "Invalid Admin PIN");
    }
  };

  const handleDelete = async (id: string) => {
    setPinError(null);
    try {
      await deleteSongRequest(id);
      await load();
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "Invalid Admin PIN");
    }
  };

  return (
    <div className="pt-4 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-xl font-bold text-white">Mohit Admin — Song Requests</h1>
          <p className="text-xs text-neutral-400 mt-0.5">
            Pending: <strong className="text-amber-300">{pendingCount}</strong> • Approved (ready for
            laptop): <strong className="text-blue-300">{approvedCount}</strong> • Done:{" "}
            <strong className="text-emerald-300">{doneCount}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="text-xs px-3 py-1.5 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          {pendingCount > 0 && (
            <Button
              type="button"
              variant="accent"
              onClick={() => void handleApproveAll()}
              className="text-xs px-3.5 py-1.5 flex items-center gap-1.5"
            >
              <CheckCheck className="w-4 h-4" />
              Approve All ({pendingCount})
            </Button>
          )}
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-[#18181b] border border-neutral-800 p-3">
        <label className="text-xs text-neutral-400">Admin PIN:</label>
        <input
          type="password"
          value={adminPin}
          onChange={(e) => {
            setAdminPin(e.target.value);
            localStorage.setItem("yt_admin_pin", e.target.value);
            setPinError(null);
          }}
          placeholder="Enter Admin PIN"
          className="rounded-lg bg-[#0f0f0f] border border-neutral-700 px-3 py-1.5 text-xs text-white focus:border-red-500 outline-none"
        />
        {pinError && <span className="text-xs text-red-400">{pinError}</span>}
      </div>

      <div className="mb-5 rounded-xl bg-[#18181b] border border-neutral-800 p-3 text-xs text-neutral-300 flex items-start gap-2.5">
        <Terminal className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <div>
          After clicking <strong>Approve All</strong>, run{" "}
          <code className="px-1.5 py-0.5 rounded bg-black text-emerald-300">.\admin_sync.bat</code>{" "}
          on your laptop—it automatically downloads every approved song via{" "}
          <code>yt-dlp</code> + <code>ffmpeg</code>, uploads it to <code>yt.harjani.me</code>, and
          marks it Done.
        </div>
      </div>

      {requests.length === 0 ? (
        <div className="py-16 text-center rounded-2xl border border-dashed border-neutral-800 bg-[#141416] text-sm text-neutral-400">
          No song requests yet. Anyone searching on <strong>yt.harjani.me</strong> can tap{" "}
          <strong>Request Mohit</strong>.
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {requests.map((req) => (
            <div
              key={req.id}
              className="flex flex-wrap sm:flex-nowrap items-center gap-3 p-2.5 rounded-xl bg-[#18181b] border border-neutral-800"
            >
              <img
                src={req.thumbnail_url}
                alt={req.title}
                className="w-20 h-12 rounded-lg object-cover bg-neutral-900 shrink-0"
              />

              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-white truncate">{req.title}</div>
                <div className="text-xs text-neutral-400 truncate">
                  {req.channel}
                  {req.duration > 0 ? ` • ${formatDuration(req.duration)}` : ""}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                    req.status === "done"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : req.status === "approved"
                        ? "bg-blue-500/20 text-blue-300"
                        : req.status === "rejected"
                          ? "bg-red-500/20 text-red-300"
                          : "bg-amber-500/20 text-amber-300"
                  }`}
                >
                  {req.status}
                </span>

                {req.status === "pending" && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleStatus(req.id, "approved")}
                      title="Approve"
                      className="p-2 rounded-full bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/40"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStatus(req.id, "rejected")}
                      title="Reject"
                      className="p-2 rounded-full bg-red-600/20 text-red-300 hover:bg-red-600/40"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </>
                )}

                {(req.status === "done" || req.status === "rejected") && (
                  <button
                    type="button"
                    onClick={() => void handleStatus(req.id, "approved")}
                    title="Re-request (mark approved for laptop sync)"
                    className="p-2 rounded-full bg-blue-600/20 text-blue-300 hover:bg-blue-600/40"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleDelete(req.id)}
                  title="Delete request"
                  className="p-2 rounded-full text-neutral-400 hover:text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
