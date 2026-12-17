import { Pause, Play, SkipForward, ChevronUp } from "lucide-react";
import type { PwaPlayerState } from "pwa-audio-player";

type MiniPlayerProps = {
  state: PwaPlayerState;
  onToggle: () => void;
  onNext: () => void;
  onExpand: () => void;
};

export function MiniPlayer({ state, onToggle, onNext, onExpand }: MiniPlayerProps) {
  const track = state.currentTrack;
  if (!track) return null;

  const artworkSrc =
    typeof track.artwork === "string"
      ? track.artwork
      : Array.isArray(track.artwork) && track.artwork[0]?.src
        ? track.artwork[0].src
        : "";

  const progress = state.duration > 0 ? Math.min(100, (state.currentTime / state.duration) * 100) : 0;

  return (
    <div className="fixed left-0 right-0 bottom-[calc(58px+env(safe-area-inset-bottom))] md:bottom-0 z-30 bg-[#18181b]/95 backdrop-blur border-t border-neutral-800">
      {/* Thin YouTube-style progress indicator */}
      <div className="h-[2px] w-full bg-neutral-800">
        <div className="h-full bg-red-600 transition-all duration-200" style={{ width: `${progress}%` }} />
      </div>

      <div className="flex items-center gap-3 px-3 py-2 max-w-screen-2xl mx-auto">
        <button
          type="button"
          onClick={onExpand}
          className="flex items-center gap-3 flex-1 min-w-0 text-left"
        >
          {artworkSrc && (
            <img
              src={artworkSrc}
              alt={track.title}
              className="w-14 h-9 rounded object-cover shrink-0 bg-neutral-800"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-[#f1f1f1] truncate">{track.title}</div>
            <div className="text-xs text-[#aaaaaa] truncate flex items-center gap-1.5">
              <span>{track.artist || "Offline Audio"}</span>
              {state.isHolding && (
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300">
                  Silent Hold
                </span>
              )}
              {state.isNextPrecached && (
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300">
                  Next Ready
                </span>
              )}
            </div>
          </div>
          <ChevronUp className="w-4 h-4 text-neutral-400 hidden sm:block shrink-0" />
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggle}
            aria-label={state.isPlaying ? "Pause" : "Play"}
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-neutral-800 text-white"
          >
            {state.isPlaying ? (
              <Pause className="w-5 h-5" fill="currentColor" />
            ) : (
              <Play className="w-5 h-5" fill="currentColor" />
            )}
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Next track"
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-neutral-800 text-white"
          >
            <SkipForward className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
