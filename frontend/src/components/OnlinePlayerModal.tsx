import { Download, Loader2, X } from "lucide-react";
import type { OnlineSearchResult } from "../types/media";

type OnlinePlayerModalProps = {
  item: OnlineSearchResult | null;
  isSaving: boolean;
  onClose: () => void;
  onSaveOffline: (item: OnlineSearchResult) => void;
};

export function OnlinePlayerModal({
  item,
  isSaving,
  onClose,
  onSaveOffline,
}: OnlinePlayerModalProps) {
  if (!item) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-[#18181b] border border-neutral-800 overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-800">
          <div className="min-w-0 pr-3">
            <h3 className="text-sm font-semibold text-white truncate">{item.title}</h3>
            <p className="text-xs text-neutral-400 truncate">
              Online Preview (screen-on only) • {item.channel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-neutral-800 text-neutral-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="aspect-video w-full bg-black">
          <iframe
            className="w-full h-full"
            src={`https://www.youtube.com/embed/${encodeURIComponent(item.youtubeId)}?autoplay=1&playsinline=1`}
            title={item.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>

        <div className="p-3 flex items-center justify-between gap-3 bg-[#121214]">
          <p className="text-xs text-neutral-400">
            For low-power screen-off playback, save the audio track to your offline library.
          </p>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => onSaveOffline(item)}
            className="shrink-0 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-medium flex items-center gap-1.5"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            {isSaving ? "Extracting .m4a..." : "Save Offline Audio"}
          </button>
        </div>
      </div>
    </div>
  );
}
