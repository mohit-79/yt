import { Loader2, Play, CheckCircle2, Send, HardDrive } from "lucide-react";
import { formatDuration } from "../utils/formatDuration";
import type { LibraryTrack, OnlineSearchResult } from "../types/media";

type OnlineSearchSectionProps = {
  query: string;
  offlineMatches: LibraryTrack[];
  cachedIds: Set<string>;
  results: OnlineSearchResult[];
  isSearching: boolean;
  error: string | null;
  savingIds: Set<string>;
  savedYoutubeIds: Set<string>;
  requestedYoutubeIds: Set<string>;
  onPlayOfflineTrack: (track: LibraryTrack) => void;
  onPlayOnline: (item: OnlineSearchResult) => void;
  onRequestSong: (item: OnlineSearchResult) => void;
};

const VIEW_FORMATTER = Intl.NumberFormat(undefined, { notation: "compact" });

export function OnlineSearchSection({
  query,
  offlineMatches,
  cachedIds,
  results,
  isSearching,
  error,
  savingIds,
  savedYoutubeIds,
  requestedYoutubeIds,
  onPlayOfflineTrack,
  onPlayOnline,
  onRequestSong,
}: OnlineSearchSectionProps) {
  return (
    <div className="flex flex-col gap-6">
      {offlineMatches.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-emerald-300 flex items-center gap-2 mb-3">
            <HardDrive className="w-4 h-4" />
            In Your Library / Offline ({offlineMatches.length})
          </h2>
          <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(260px,1fr))]">
            {offlineMatches.map((track) => {
              const isCached = cachedIds.has(track.id);
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => onPlayOfflineTrack(track)}
                  className="flex items-center gap-3 p-2.5 rounded-xl bg-[#18181b] hover:bg-[#222226] border border-emerald-500/30 text-left transition-colors"
                >
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    className="w-16 h-10 rounded-lg object-cover bg-neutral-900 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white truncate">{track.title}</div>
                    <div className="text-xs text-neutral-400 truncate">
                      {track.artist} • {isCached ? "Offline Ready (Screen-Off)" : "Library Audio"}
                    </div>
                  </div>
                  <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Play className="w-3.5 h-3.5" fill="currentColor" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {isSearching && (
        <div className="py-12 flex flex-col items-center justify-center gap-3 text-neutral-400">
          <Loader2 className="w-8 h-8 animate-spin text-red-500" />
          <p className="text-sm">Searching YouTube for &ldquo;{query}&rdquo;...</p>
        </div>
      )}

      {!isSearching && error && offlineMatches.length === 0 && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 text-sm text-red-300">
          {error}
        </div>
      )}

      {!isSearching && !error && results.length === 0 && offlineMatches.length === 0 && (
        <div className="py-12 text-center text-neutral-400 text-sm">
          Use the search bar above to search offline songs or YouTube.
        </div>
      )}

      {!isSearching && results.length > 0 && (
        <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
      {results.map((item) => {
        const isSaving = savingIds.has(item.youtubeId);
        const isSaved = savedYoutubeIds.has(item.youtubeId);
        const isRequested = requestedYoutubeIds.has(item.youtubeId);

        return (
          <div
            key={item.youtubeId}
            className="flex flex-col gap-2.5 rounded-xl bg-[#18181b] p-2 border border-neutral-800/80"
          >
            <button
              type="button"
              onClick={() => onPlayOnline(item)}
              className="relative aspect-video w-full overflow-hidden rounded-lg bg-neutral-900 group"
            >
              <img
                src={item.thumbnailUrl}
                alt={item.title}
                loading="lazy"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <div className="w-11 h-11 rounded-full bg-red-600 text-white flex items-center justify-center">
                  <Play className="w-5 h-5" fill="currentColor" />
                </div>
              </div>
              {item.duration > 0 && (
                <div className="absolute bottom-1.5 right-1.5 bg-black/80 text-white text-xs px-1.5 py-0.5 rounded">
                  {formatDuration(item.duration)}
                </div>
              )}
            </button>

            <div className="px-1 flex-1 flex flex-col justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#f1f1f1] line-clamp-2">{item.title}</h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  {item.channel}
                  {item.viewCount > 0 ? ` • ${VIEW_FORMATTER.format(item.viewCount)} views` : ""}
                </p>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onPlayOnline(item)}
                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#272727] hover:bg-[#3a3a3a] text-xs font-medium text-white flex items-center justify-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" />
                  Play
                </button>
                <button
                  type="button"
                  disabled={isSaving || isSaved || isRequested}
                  onClick={() => onRequestSong(item)}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    isSaved
                      ? "bg-emerald-600/20 text-emerald-300 border border-emerald-500/30"
                      : isRequested
                        ? "bg-amber-600/20 text-amber-300 border border-amber-500/30"
                        : "bg-red-600 hover:bg-red-500 text-white"
                  }`}
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Sending...
                    </>
                  ) : isSaved ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      In Library
                    </>
                  ) : isRequested ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Requested
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      Request Mohit
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        );
      })}
        </div>
      )}
    </div>
  );
}
