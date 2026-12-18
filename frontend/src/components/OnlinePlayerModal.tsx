import { useState } from "react";
import { CheckCircle2, Loader2, Maximize2, Minimize2, Send, X } from "lucide-react";
import type { OnlineSearchResult } from "../types/media";

type OnlinePlayerModalProps = {
  item: OnlineSearchResult | null;
  isSaving: boolean;
  isRequested: boolean;
  onClose: () => void;
  onRequestSong: (item: OnlineSearchResult) => void;
};

export function OnlinePlayerModal({
  item,
  isSaving,
  isRequested,
  onClose,
  onRequestSong,
}: OnlinePlayerModalProps) {
  const [isPip, setIsPip] = useState(true);

  if (!item) return null;

  return (
    <div
      className={
        isPip
          ? "fixed right-3 bottom-[calc(70px+env(safe-area-inset-bottom))] md:bottom-4 z-40 w-[290px] sm:w-[340px] rounded-2xl bg-[#18181b] border border-neutral-700 overflow-hidden shadow-2xl"
          : "fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
      }
    >
      <div
        className={
          isPip
            ? "w-full"
            : "w-full max-w-2xl rounded-2xl bg-[#18181b] border border-neutral-800 overflow-hidden shadow-2xl"
        }
      >
        <div className="flex items-center justify-between px-3 py-2 border-b border-neutral-800">
          <div className="min-w-0 pr-2">
            <h3 className="text-xs sm:text-sm font-semibold text-white truncate">{item.title}</h3>
            {!isPip && (
              <p className="text-xs text-neutral-400 truncate">
                Online Preview (screen-on only) • {item.channel}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setIsPip((v) => !v)}
              title={isPip ? "Expand player" : "Minimize to PiP"}
              className="p-1.5 rounded-full hover:bg-neutral-800 text-neutral-300"
            >
              {isPip ? <Maximize2 className="w-4 h-4" /> : <Minimize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="p-1.5 rounded-full hover:bg-neutral-800 text-neutral-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="aspect-video w-full bg-black">
          <iframe
            key={item.youtubeId}
            className="w-full h-full"
            src={`https://www.youtube.com/embed/${encodeURIComponent(item.youtubeId)}?autoplay=1&playsinline=1&rel=0&enablejsapi=1`}
            title={item.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>

        <div className="p-2.5 flex items-center justify-between gap-2 bg-[#121214]">
          {!isPip && (
            <p className="text-xs text-neutral-400">
              Request this song to add it to the offline audio library.
            </p>
          )}
          <button
            type="button"
            disabled={isSaving || isRequested}
            onClick={() => onRequestSong(item)}
            className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
              isPip ? "w-full justify-center" : ""
            } ${
              isRequested
                ? "bg-amber-600/20 text-amber-300 border border-amber-500/30"
                : "bg-red-600 hover:bg-red-500 text-white"
            }`}
          >
            {isSaving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Sending...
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
}
