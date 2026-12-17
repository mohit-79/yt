import { HardDriveDownload, Home, ListMusic, PlusCircle, Search } from "lucide-react";
import type { ActiveTab } from "../types/media";

type MobileBottomNavProps = {
  activeTab: ActiveTab;
  offlineCount: number;
  playlistCount: number;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenUpload: () => void;
};

export function MobileBottomNav({
  activeTab,
  offlineCount,
  playlistCount,
  onSelectTab,
  onOpenUpload,
}: MobileBottomNavProps) {
  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0f0f0f]/95 backdrop-blur border-t border-neutral-800 safe-bottom">
      <div className="grid grid-cols-5 h-[58px]">
        <button
          type="button"
          onClick={() => onSelectTab("home")}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] ${
            activeTab === "home" ? "text-white font-semibold" : "text-neutral-400"
          }`}
        >
          <Home className="w-5 h-5" />
          <span>Home</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("search")}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] ${
            activeTab === "search" ? "text-white font-semibold" : "text-neutral-400"
          }`}
        >
          <Search className="w-5 h-5" />
          <span>YouTube</span>
        </button>

        <button
          type="button"
          onClick={onOpenUpload}
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] text-neutral-300"
        >
          <PlusCircle className="w-6 h-6 text-red-500" />
          <span>Add</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("playlists")}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] ${
            activeTab === "playlists" ? "text-white font-semibold" : "text-neutral-400"
          }`}
        >
          <ListMusic className="w-5 h-5" />
          <span>Playlists{playlistCount > 0 ? ` (${playlistCount})` : ""}</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("offline")}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] ${
            activeTab === "offline" ? "text-white font-semibold" : "text-neutral-400"
          }`}
        >
          <HardDriveDownload className="w-5 h-5" />
          <span>Offline ({offlineCount})</span>
        </button>
      </div>
    </nav>
  );
}
