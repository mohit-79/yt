import { useRef, useState } from "react";
import {
  ChevronDown,
  Clock,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  ListOrdered,
  ListPlus,
  ShieldCheck,
} from "lucide-react";
import { platform, type PlayMode, type PwaPlayerState } from "pwa-audio-player";

type NowPlayingModalProps = {
  open: boolean;
  state: PwaPlayerState;
  sleepRemainingSec: number;
  sleepEndOfTrack: boolean;
  onClose: () => void;
  onToggle: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onCycleMode: () => void;
  onSetSleepMinutes: (min: number) => void;
  onToggleSleepEndOfTrack: () => void;
  onAddToPlaylist: () => void;
};

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

const MODE_LABEL: Record<PlayMode, string> = {
  loop: "Loop All",
  shuffle: "Shuffle",
  single: "Repeat One",
  sequence: "Play Once",
};

export function NowPlayingModal({
  open,
  state,
  sleepRemainingSec,
  sleepEndOfTrack,
  onClose,
  onToggle,
  onPrev,
  onNext,
  onSeek,
  onCycleMode,
  onSetSleepMinutes,
  onToggleSleepEndOfTrack,
  onAddToPlaylist,
}: NowPlayingModalProps) {
  const [scrubVal, setScrubVal] = useState<number | null>(null);
  const seekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (!open || !state.currentTrack) return null;

  const track = state.currentTrack;
  const artworkSrc =
    typeof track.artwork === "string"
      ? track.artwork
      : Array.isArray(track.artwork) && track.artwork[0]?.src
        ? track.artwork[0].src
        : "";

  const ModeIcon =
    state.playMode === "single"
      ? Repeat1
      : state.playMode === "shuffle"
        ? Shuffle
        : state.playMode === "sequence"
          ? ListOrdered
          : Repeat;

  return (
    <div className="fixed inset-0 z-50 bg-[#0b0b0d] text-[#f1f1f1] flex flex-col safe-top safe-bottom overflow-y-auto">
      {/* Top Bar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-900">
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-full hover:bg-neutral-800 text-neutral-200"
          aria-label="Minimize player"
        >
          <ChevronDown className="w-6 h-6" />
        </button>
        <div className="text-center">
          <div className="text-xs uppercase tracking-wider text-neutral-400">Audio-Only Mode</div>
          <div className="text-xs text-emerald-400 flex items-center justify-center gap-1 mt-0.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            {platform.isIOS ? "iOS Lockscreen Hold Active" : "Background Audio Ready"}
          </div>
        </div>
        <button
          type="button"
          onClick={onAddToPlaylist}
          className="p-2 rounded-full hover:bg-neutral-800 text-neutral-200"
          aria-label="Add to playlist"
          title="Add to playlist"
        >
          <ListPlus className="w-5 h-5" />
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-6 max-w-lg mx-auto w-full gap-6">
        <div className="w-full max-w-[320px] aspect-square rounded-2xl overflow-hidden shadow-2xl bg-neutral-900 border border-neutral-800">
          {artworkSrc && (
            <img src={artworkSrc} alt={track.title} className="w-full h-full object-cover" />
          )}
        </div>

        <div className="w-full text-center">
          <h2 className="text-xl font-bold leading-snug line-clamp-2">{track.title}</h2>
          <p className="text-sm text-neutral-400 mt-1">{track.artist || "Offline Library"}</p>
          <div className="flex items-center justify-center gap-2 mt-2 text-[11px] text-neutral-400">
            <span className="px-2 py-0.5 rounded-full bg-neutral-800">
              Track {state.queueIndex + 1} / {Math.max(1, state.queue.length)}
            </span>
            {state.isNextPrecached && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                Next Track Precached
              </span>
            )}
          </div>
        </div>

        {/* Scrub Bar */}
        <div className="w-full">
          <input
            type="range"
            min={0}
            max={Math.max(1, Math.floor(state.duration || 0))}
            value={
              scrubVal !== null
                ? scrubVal
                : Math.min(state.currentTime || 0, state.duration || 0)
            }
            onChange={(e) => {
              const nextSec = Number(e.target.value);
              setScrubVal(nextSec);
              if (seekTimerRef.current) clearTimeout(seekTimerRef.current);
              seekTimerRef.current = setTimeout(() => {
                onSeek(nextSec);
                setScrubVal(null);
              }, 150);
            }}
            className="w-full accent-red-600 h-1.5 bg-neutral-800 rounded-lg cursor-pointer"
          />
          <div className="flex justify-between text-xs text-neutral-400 mt-1.5 tabular-nums">
            <span>{fmtTime(scrubVal !== null ? scrubVal : state.currentTime)}</span>
            <span>{fmtTime(state.duration)}</span>
          </div>
        </div>

        {/* Primary Playback Controls */}
        <div className="flex items-center justify-between w-full max-w-xs">
          <button
            type="button"
            onClick={onCycleMode}
            className="flex flex-col items-center gap-1 p-2 rounded-xl hover:bg-neutral-800 text-neutral-300"
            title={MODE_LABEL[state.playMode]}
          >
            <ModeIcon className="w-5 h-5 text-red-500" />
            <span className="text-[10px]">{MODE_LABEL[state.playMode]}</span>
          </button>

          <button
            type="button"
            onClick={onPrev}
            className="p-3 rounded-full hover:bg-neutral-800 text-white"
            aria-label="Previous"
          >
            <SkipBack className="w-7 h-7" fill="currentColor" />
          </button>

          <button
            type="button"
            onClick={onToggle}
            className="w-16 h-16 rounded-full bg-white text-black flex items-center justify-center shadow-lg hover:scale-105 transition-transform"
            aria-label={state.isPlaying ? "Pause" : "Play"}
          >
            {state.isPlaying ? (
              <Pause className="w-7 h-7" fill="currentColor" />
            ) : (
              <Play className="w-7 h-7 ml-0.5" fill="currentColor" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            className="p-3 rounded-full hover:bg-neutral-800 text-white"
            aria-label="Next"
          >
            <SkipForward className="w-7 h-7" fill="currentColor" />
          </button>

          <div className="w-12" />
        </div>

        {/* Sleep Timer Presets */}
        <div className="w-full rounded-xl bg-neutral-900/80 border border-neutral-800 p-3">
          <div className="flex items-center justify-between text-xs text-neutral-300 mb-2">
            <span className="flex items-center gap-1.5 font-medium">
              <Clock className="w-3.5 h-3.5 text-neutral-400" />
              Sleep Timer
            </span>
            <span className="text-amber-300">
              {sleepEndOfTrack
                ? "Stops after this song"
                : sleepRemainingSec > 0
                  ? `${fmtTime(sleepRemainingSec)} left`
                  : "Off (Continuous)"}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: "Off", mins: 0 },
              { label: "15m", mins: 15 },
              { label: "30m", mins: 30 },
              { label: "60m", mins: 60 },
              { label: "120m", mins: 120 },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => onSetSleepMinutes(preset.mins)}
                className="px-2.5 py-1 rounded-lg bg-[#272727] hover:bg-[#3a3a3a] text-xs text-neutral-200"
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              onClick={onToggleSleepEndOfTrack}
              className={`px-2.5 py-1 rounded-lg text-xs ${
                sleepEndOfTrack
                  ? "bg-red-600 text-white"
                  : "bg-[#272727] hover:bg-[#3a3a3a] text-neutral-200"
              }`}
            >
              End of song
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
