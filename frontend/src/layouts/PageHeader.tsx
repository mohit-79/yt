import { useRef, type FormEvent } from "react";
import { Menu, Play, Search, Upload, WifiOff, X } from "lucide-react";
import { Button } from "../components/Button";
import { useSidebarContext } from "../contexts/SidebarContext";

type PageHeaderProps = {
  searchQuery: string;
  isOfflineNetwork: boolean;
  inputRef?: React.RefObject<HTMLInputElement>;
  onSearchQueryChange: (q: string) => void;
  onSubmitOnlineSearch: (q: string) => void;
  onOpenUpload: () => void;
  onPlayAllLoop: () => void;
  onGoHome: () => void;
};

export function PageHeader({
  searchQuery,
  isOfflineNetwork,
  inputRef,
  onSearchQueryChange,
  onSubmitOnlineSearch,
  onOpenUpload,
  onPlayAllLoop,
  onGoHome,
}: PageHeaderProps) {
  const localInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = inputRef || localInputRef;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      onSubmitOnlineSearch(searchQuery.trim());
      searchInputRef.current?.blur();
    }
  };

  return (
    <header className="sticky top-0 z-20 bg-[#0f0f0f]/95 backdrop-blur border-b border-neutral-900 safe-top">
      <div className="flex flex-col md:flex-row md:items-center gap-2.5 md:gap-6 py-2.5 px-3 md:px-4">
        {/* Top Row on Mobile / Left + Right Wrapper */}
        <div className="flex items-center justify-between gap-2 md:contents">
          <PageHeaderFirstSection onGoHome={onGoHome} />

          <div className="flex flex-shrink-0 items-center gap-1.5 md:order-3">
            {isOfflineNetwork && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 text-xs text-amber-300">
                <WifiOff className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Offline</span>
              </span>
            )}

            <Button
              onClick={onPlayAllLoop}
              variant="accent"
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs md:text-sm rounded-full"
              title="Play all offline songs in continuous loop"
            >
              <Play className="w-3.5 h-3.5" fill="currentColor" />
              <span>Loop All</span>
            </Button>

            <Button
              onClick={onOpenUpload}
              size="icon"
              variant="ghost"
              className="flex"
              title="Upload file or add YouTube URL"
              aria-label="Upload"
            >
              <Upload className="w-5 h-5" />
            </Button>
          </div>
        </div>

        {/* Always-Visible Full-Size Search Bar (Mobile + Desktop) */}
        <form
          onSubmit={handleSubmit}
          className="flex w-full md:flex-grow md:max-w-[620px] md:mx-auto md:order-2"
        >
          <div className="relative flex flex-grow items-center">
            <input
              ref={searchInputRef}
              type="search"
              enterKeyHint="search"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Search YouTube or filter offline songs..."
              className="rounded-l-full bg-[#121212] border border-[#303030] py-2.5 pl-4 pr-9 text-base text-white w-full focus:border-blue-500 outline-none placeholder:text-neutral-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  onSearchQueryChange("");
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute right-2 p-1 rounded-full text-neutral-400 hover:text-white hover:bg-neutral-800"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <Button
            type="submit"
            onClick={() => {
              if (!searchQuery.trim()) {
                searchInputRef.current?.focus();
              }
            }}
            className="py-2.5 px-4 rounded-r-full bg-[#222222] hover:bg-[#303030] border border-[#303030] border-l-0 flex-shrink-0 flex items-center justify-center"
            title="Search YouTube"
            aria-label="Search YouTube"
          >
            <Search className="w-5 h-5" />
          </Button>
        </form>
      </div>
    </header>
  );
}

type PageHeaderFirstSectionProps = {
  hidden?: boolean;
  onGoHome: () => void;
};

export function PageHeaderFirstSection({ hidden = false, onGoHome }: PageHeaderFirstSectionProps) {
  const { toggle } = useSidebarContext();

  return (
    <div className={`gap-2.5 items-center flex-shrink-0 md:order-1 ${hidden ? "hidden" : "flex"}`}>
      <Button onClick={toggle} variant="ghost" size="icon" className="hidden md:flex">
        <Menu className="w-5 h-5" />
      </Button>
      <button type="button" onClick={onGoHome} className="flex items-center gap-2 text-left">
        <span className="inline-flex items-center justify-center w-8 h-6 rounded-md bg-red-600 text-white">
          <Play className="w-3.5 h-3.5" fill="currentColor" />
        </span>
        <span className="font-bold text-base tracking-tight text-white">
          YouTube <span className="text-xs font-normal text-neutral-400">Audio</span>
        </span>
      </button>
    </div>
  );
}
