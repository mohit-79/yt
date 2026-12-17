import { HardDriveDownload, Home, ListMusic, PlusCircle, Repeat, Search } from "lucide-react";
import type { ElementType } from "react";
import { twMerge } from "tailwind-merge";
import { buttonStyles } from "../components/Button";
import { useSidebarContext } from "../contexts/SidebarContext";
import type { ActiveTab } from "../types/media";

type SidebarProps = {
  activeTab: ActiveTab;
  offlineCount: number;
  totalCount: number;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenUpload: () => void;
  onPlayAllLoop: () => void;
};

export function Sidebar({
  activeTab,
  offlineCount,
  totalCount,
  onSelectTab,
  onOpenUpload,
  onPlayAllLoop,
}: SidebarProps) {
  const { isLargeOpen, isSmallOpen, close } = useSidebarContext();

  const handleNav = (tab: ActiveTab) => {
    onSelectTab(tab);
    close();
  };

  return (
    <>
      {/* Collapsed Mini Sidebar (desktop) */}
      <aside
        className={`hidden sticky top-14 overflow-y-auto scrollbar-hidden pb-4 flex-col ml-1 ${
          isLargeOpen ? "lg:hidden" : "lg:flex"
        }`}
      >
        <SmallSidebarItem
          Icon={Home}
          title="Home"
          active={activeTab === "home"}
          onClick={() => handleNav("home")}
        />
        <SmallSidebarItem
          Icon={Search}
          title="YouTube"
          active={activeTab === "search"}
          onClick={() => handleNav("search")}
        />
        <SmallSidebarItem
          Icon={ListMusic}
          title="Playlists"
          active={activeTab === "playlists"}
          onClick={() => handleNav("playlists")}
        />
        <SmallSidebarItem
          Icon={HardDriveDownload}
          title="Offline"
          active={activeTab === "offline"}
          onClick={() => handleNav("offline")}
        />
        <SmallSidebarItem Icon={PlusCircle} title="Add" active={false} onClick={onOpenUpload} />
      </aside>

      {isSmallOpen && (
        <div onClick={close} className="lg:hidden fixed inset-0 z-[45] bg-black/60" />
      )}

      {/* Expanded Sidebar */}
      <aside
        className={`w-56 lg:sticky fixed top-14 bottom-0 overflow-y-auto scrollbar-hidden pb-24 flex-col gap-1 px-2 bg-[#0f0f0f] border-r border-neutral-900 ${
          isLargeOpen ? "lg:flex" : "lg:hidden"
        } ${isSmallOpen ? "flex z-[46]" : "hidden"}`}
      >
        <LargeSidebarItem
          Icon={Home}
          title={`Home (${totalCount})`}
          isActive={activeTab === "home"}
          onClick={() => handleNav("home")}
        />
        <LargeSidebarItem
          Icon={Search}
          title="Search YouTube"
          isActive={activeTab === "search"}
          onClick={() => handleNav("search")}
        />
        <LargeSidebarItem
          Icon={ListMusic}
          title="Playlists"
          isActive={activeTab === "playlists"}
          onClick={() => handleNav("playlists")}
        />
        <LargeSidebarItem
          Icon={HardDriveDownload}
          title={`Offline (${offlineCount})`}
          isActive={activeTab === "offline"}
          onClick={() => handleNav("offline")}
        />

        <hr className="border-neutral-800 my-2" />

        <LargeSidebarItem Icon={PlusCircle} title="Upload / Add URL" onClick={onOpenUpload} />
        <LargeSidebarItem Icon={Repeat} title="Play All (Loop)" onClick={onPlayAllLoop} />
      </aside>
    </>
  );
}

function SmallSidebarItem({
  Icon,
  title,
  active,
  onClick,
}: {
  Icon: ElementType;
  title: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={twMerge(
        buttonStyles({ variant: "ghost" }),
        `py-4 px-1.5 flex flex-col items-center rounded-lg gap-1 ${
          active ? "text-white bg-[#272727]" : "text-neutral-400"
        }`
      )}
    >
      <Icon className="w-5 h-5" />
      <div className="text-[11px]">{title}</div>
    </button>
  );
}

function LargeSidebarItem({
  Icon,
  title,
  isActive = false,
  onClick,
}: {
  Icon: ElementType;
  title: string;
  isActive?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={twMerge(
        buttonStyles({ variant: "ghost" }),
        `w-full flex items-center rounded-lg gap-4 p-3 text-sm ${
          isActive ? "font-semibold bg-[#272727] text-white" : "text-neutral-300"
        }`
      )}
    >
      <Icon className="w-5 h-5 shrink-0" />
      <span className="truncate">{title}</span>
    </button>
  );
}
