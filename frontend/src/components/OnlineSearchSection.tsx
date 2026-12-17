import { Download, Loader2, Play, CheckCircle2, Smartphone } from "lucide-react";
import { formatDuration } from "../utils/formatDuration";
import type { OnlineSearchResult } from "../types/media";

type OnlineSearchSectionProps = {
  query: string;
  results: OnlineSearchResult[];
  isSearching: boolean;
  error: string | null;
  savingIds: Set<string>;
  savedYoutubeIds: Set<string>;
  onPlayOnline: (item: OnlineSearchResult) => void;
  onSaveOffline: (item: OnlineSearchResult) => void;
};

const VIEW_FORMATTER = Intl.NumberFormat(undefined, { notation: "compact" });

export function OnlineSearchSection({
  query,
  results,
  isSearching,
  error,
  savingIds,
  savedYoutubeIds,
  onPlayOnline,
  onSaveOffline,
}: OnlineSearchSectionProps) {
  if (isSearching) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 text-neutral-400">
        <Loader2 className="w-8 h-8 animate-spin text-red-500" />
        <p className="text-sm">Searching YouTube for &ldquo;{query}&rdquo;...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 text-sm text-red-300">
        {error}
      </div>
    );
  }

  if (results.length === 0) {
    return (
      <div className="py-12 text-center text-neutral-400 text-sm">
        Use the search bar above to find songs on YouTube, preview them online, or save audio (.m4a) for offline iPhone playback.
      </div>
    );
  }

  return (
    <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
      {results.map((item) => {
        const isSaving = savingIds.has(item.youtubeId);
        const isSaved = savedYoutubeIds.has(item.youtubeId);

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
                  disabled={isSaving || isSaved}
                  onClick={() => onSaveOffline(item)}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    isSaved
                      ? "bg-emerald-600/20 text-emerald-300 border border-emerald-500/30"
                      : "bg-red-600 hover:bg-red-500 text-white"
                  }`}
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Saving...
                    </>
                  ) : isSaved ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      In Library
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      Save Audio
                    </>
                  )}
                </button>
                <a
                  href={`shortcuts://run-shortcut?name=SaveToYTAudio&input=text&text=${encodeURIComponent(item.url)}`}
                  title="Run SaveToYTAudio Apple Shortcut on iPhone"
                  className="py-1.5 px-2.5 rounded-lg bg-[#272727] hover:bg-[#3a3a3a] text-xs font-medium text-neutral-200 flex items-center justify-center"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
