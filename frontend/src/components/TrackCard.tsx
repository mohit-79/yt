import { CheckCircle2, Download, ListPlus, Music2, Play, Trash2 } from "lucide-react";
import { formatDuration } from "../utils/formatDuration";
import { formatTimeAgo } from "../utils/formatTimeAgo";
import type { LibraryTrack } from "../types/media";

type TrackCardProps = {
  track: LibraryTrack;
  isOffline: boolean;
  isCaching: boolean;
  cacheProgress?: number;
  isActive: boolean;
  isPlaying: boolean;
  onPlay: (track: LibraryTrack) => void;
  onToggleOffline: (track: LibraryTrack) => void;
  onAddToPlaylist: (track: LibraryTrack) => void;
  onDeleteFromServer?: (track: LibraryTrack) => void;
};

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TrackCard({
  track,
  isOffline,
  isCaching,
  cacheProgress = 0,
  isActive,
  isPlaying,
  onPlay,
  onToggleOffline,
  onAddToPlaylist,
  onDeleteFromServer,
}: TrackCardProps) {
  const sizeLabel = formatFileSize(track.fileSize);

  return (
    <div
      className={`flex flex-col gap-2.5 rounded-xl p-1.5 transition-colors ${
        isActive ? "bg-[#222226] ring-1 ring-red-500/60" : "hover:bg-[#1a1a1d]"
      }`}
    >
      <button
        type="button"
        onClick={() => onPlay(track)}
        className="relative aspect-video w-full overflow-hidden rounded-xl bg-neutral-900 text-left group"
      >
        <img
          src={track.coverUrl}
          alt={track.title}
          loading="lazy"
          className="block w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
        />

        {/* Subtle play indicator */}
        <div
          className={`absolute inset-0 flex items-center justify-center bg-black/35 transition-opacity ${
            isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
          }`}
        >
          <div className="w-12 h-12 rounded-full bg-black/75 border border-white/20 flex items-center justify-center">
            <Play className={`w-5 h-5 text-white ${isActive && isPlaying ? "animate-pulse" : ""}`} fill="currentColor" />
          </div>
        </div>

        {/* Offline / Source badge */}
        <div className="absolute top-2 left-2 flex items-center gap-1.5">
          {isOffline ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/90 px-2 py-0.5 text-[11px] font-medium text-white shadow">
              <CheckCircle2 className="w-3 h-3" />
              Offline
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 text-[11px] font-medium text-neutral-200">
              Server Only
            </span>
          )}
        </div>

        {track.duration > 0 && (
          <div className="absolute bottom-1.5 right-1.5 bg-black/80 text-white text-xs font-medium px-1.5 py-0.5 rounded">
            {formatDuration(track.duration)}
          </div>
        )}
      </button>

      <div className="flex gap-2.5 items-start px-0.5">
        <div className="w-9 h-9 rounded-full bg-[#272727] flex items-center justify-center shrink-0 text-neutral-200">
          <Music2 className="w-4 h-4" />
        </div>

        <div className="flex-1 min-w-0">
          <button
            type="button"
            onClick={() => onPlay(track)}
            className="text-left font-semibold text-sm leading-snug text-[#f1f1f1] line-clamp-2 hover:text-white"
          >
            {track.title}
          </button>
          <div className="text-xs text-[#aaaaaa] mt-0.5 truncate">
            {track.artist || "Offline Audio"}
          </div>
          <div className="text-xs text-[#888888] flex items-center gap-1.5 mt-0.5">
            <span>{track.source === "youtube" ? "YouTube Audio" : "Uploaded"}</span>
            {sizeLabel && <span>• {sizeLabel}</span>}
            {track.createdAt > 0 && <span>• {formatTimeAgo(new Date(track.createdAt))}</span>}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={isCaching}
            onClick={() => onToggleOffline(track)}
            title={isOffline ? "Remove from iPhone offline cache" : "Save to iPhone offline cache"}
            className={`p-2 rounded-full transition-colors ${
              isOffline
                ? "text-emerald-400 hover:bg-emerald-500/15"
                : "text-neutral-300 hover:bg-[#272727]"
            }`}
          >
            {isCaching ? (
              <div className="relative w-7 h-7 flex items-center justify-center">
                <svg className="w-7 h-7 -rotate-90" viewBox="0 0 28 28">
                  <circle
                    cx="14"
                    cy="14"
                    r="11"
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity="0.2"
                    strokeWidth="2.5"
                  />
                  <circle
                    cx="14"
                    cy="14"
                    r="11"
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 11}
                    strokeDashoffset={2 * Math.PI * 11 * (1 - Math.min(100, cacheProgress) / 100)}
                  />
                </svg>
                <span className="absolute text-[8px] font-bold text-emerald-300 tabular-nums">
                  {cacheProgress}%
                </span>
              </div>
            ) : isOffline ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <Download className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onAddToPlaylist(track)}
            title="Add to playlist"
            className="p-2 rounded-full text-neutral-300 hover:bg-[#272727] transition-colors"
          >
            <ListPlus className="w-4 h-4" />
          </button>

          {onDeleteFromServer && (
            <button
              type="button"
              onClick={() => onDeleteFromServer(track)}
              title="Delete from laptop server"
              className="p-2 rounded-full text-neutral-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
