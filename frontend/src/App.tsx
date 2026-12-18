import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DownloadCloud, Loader2, Play, RefreshCw, HardDrive, PlusCircle, CheckCircle2, X } from "lucide-react";
import { SidebarProvider } from "./contexts/SidebarContext";
import { PageHeader } from "./layouts/PageHeader";
import { Sidebar } from "./layouts/Sidebar";
import { CategoryPills } from "./components/CategoryPills";
import { TrackCard } from "./components/TrackCard";
import { MiniPlayer } from "./components/MiniPlayer";
import { NowPlayingModal } from "./components/NowPlayingModal";
import { UploadModal } from "./components/UploadModal";
import { OnlineSearchSection } from "./components/OnlineSearchSection";
import { OnlinePlayerModal } from "./components/OnlinePlayerModal";
import { MobileBottomNav } from "./components/MobileBottomNav";
import { PlaylistsView } from "./components/PlaylistsView";
import { AddToPlaylistModal } from "./components/AddToPlaylistModal";
import { AdminRequestsView } from "./components/AdminRequestsView";
import { Button } from "./components/Button";
import { IS_ADMIN_HOST } from "./config";
import { readLastPlayed, useYouTubeAudioPlayer } from "./hooks/useYouTubeAudioPlayer";
import { fuzzySearchTracks } from "./utils/fuzzySearch";
import {
  deleteServerTrack,
  deleteSharedPlaylist,
  fetchServerLibrary,
  fetchSharedPlaylists,
  requestSongToAdmin,
  saveSharedPlaylist,
  searchYouTubeOnline,
} from "./services/api";
import {
  cacheTrackOffline,
  getCachedTrackIds,
  getOfflineStats,
  readLibrarySnapshot,
  removeTrackOffline,
  writeLibrarySnapshot,
} from "./services/offlineLibrary";
import {
  loadPlaylists,
  makePlaylist,
  reorderArray,
  savePlaylists,
} from "./services/playlists";
import type { ActiveTab, LibraryTrack, OnlineSearchResult, Playlist } from "./types/media";

const CATEGORIES = ["All", "Offline Ready", "YouTube", "Uploaded"];

export default function App() {
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>("home");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");

  const [tracks, setTracks] = useState<LibraryTrack[]>(() => readLibrarySnapshot());
  const [cachedIds, setCachedIds] = useState<Set<string>>(() => new Set());
  const [cachingIds, setCachingIds] = useState<Set<string>>(() => new Set());
  const [cachingProgress, setCachingProgress] = useState<Record<string, number>>({});
  const [isRefreshingLibrary, setIsRefreshingLibrary] = useState(false);
  const [isBulkCaching, setIsBulkCaching] = useState(false);
  const [isOfflineNetwork, setIsOfflineNetwork] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [offlineStats, setOfflineStats] = useState({
    cachedCount: 0,
    audioMB: 0,
    quotaUsageMB: 0,
    quotaTotalMB: 0,
  });

  // Modals & Playlists
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isNowPlayingOpen, setIsNowPlayingOpen] = useState(false);
  const [onlinePreview, setOnlinePreview] = useState<OnlineSearchResult | null>(null);
  const [showCacheDetails, setShowCacheDetails] = useState(false);
  const [isClearingCache, setIsClearingCache] = useState(false);
  const [showUpdateNotice, setShowUpdateNotice] = useState(() => {
    if (typeof localStorage === "undefined") return false;
    const key = "yt_seen_update_v5";
    if (localStorage.getItem(key) === "1") return false;
    localStorage.setItem(key, "1");
    return true;
  });
  const [playlists, setPlaylists] = useState<Playlist[]>(() => loadPlaylists());
  const [playlistTargetTrack, setPlaylistTargetTrack] = useState<LibraryTrack | null>(null);

  // Online YouTube Search
  const [onlineResults, setOnlineResults] = useState<OnlineSearchResult[]>([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [onlineSearchError, setOnlineSearchError] = useState<string | null>(null);
  const [savingOnlineIds, setSavingOnlineIds] = useState<Set<string>>(() => new Set());
  const [requestedYoutubeIds, setRequestedYoutubeIds] = useState<Set<string>>(() => new Set());

  const {
    state: playerState,
    playTrack,
    resumeTrack,
    playAllLoop,
    toggle,
    next,
    prev,
    seek,
    cyclePlayMode,
    setSleepMinutes,
    toggleSleepEndOfTrack,
    sleepRemainingSec,
    sleepEndOfTrack,
  } = useYouTubeAudioPlayer();

  const refreshCacheState = useCallback(async () => {
    const [ids, stats] = await Promise.all([getCachedTrackIds(), getOfflineStats()]);
    setCachedIds(ids);
    setOfflineStats(stats);
  }, []);

  const refreshLibrary = useCallback(async () => {
    setIsRefreshingLibrary(true);
    let loadedTracks: LibraryTrack[] = [];
    let online = false;
    try {
      const [serverTracks, sharedPls] = await Promise.all([
        fetchServerLibrary(),
        fetchSharedPlaylists().catch(() => [] as Playlist[]),
      ]);
      loadedTracks = serverTracks;
      setTracks(serverTracks);
      writeLibrarySnapshot(serverTracks);
      if (sharedPls.length > 0) {
        setPlaylists((prev) => {
          const sharedIds = new Set(sharedPls.map((p) => p.id));
          const localOnly = prev.filter((p) => !sharedIds.has(p.id));
          const merged = [...sharedPls, ...localOnly];
          savePlaylists(merged);
          return merged;
        });
      }
      setIsOfflineNetwork(false);
      online = true;
    } catch {
      const snapshot = readLibrarySnapshot();
      loadedTracks = snapshot;
      setTracks(snapshot);
      setIsOfflineNetwork(true);
    } finally {
      await refreshCacheState();
      setIsRefreshingLibrary(false);
    }

    // Auto-download any newly added songs in the background when online
    if (online && loadedTracks.length > 0) {
      const ids = await getCachedTrackIds();
      const missing = loadedTracks.filter((t) => !ids.has(t.id));
      for (const track of missing) {
        setCachingIds((prev) => new Set(prev).add(track.id));
        try {
          await cacheTrackOffline(track, (pct) => {
            setCachingProgress((prev) => ({ ...prev, [track.id]: pct }));
          });
        } finally {
          setCachingIds((prev) => {
            const nextSet = new Set(prev);
            nextSet.delete(track.id);
            return nextSet;
          });
        }
      }
      if (missing.length > 0) {
        await refreshCacheState();
      }
    }
  }, [refreshCacheState]);

  useEffect(() => {
    void refreshLibrary();

    const onOnline = () => {
      setIsOfflineNetwork(false);
      void refreshLibrary();
    };
    const onOffline = () => setIsOfflineNetwork(true);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refreshLibrary]);

  const tracksById = useMemo(() => {
    const map = new Map<string, LibraryTrack>();
    for (const t of tracks) map.set(t.id, t);
    return map;
  }, [tracks]);

  const updatePlaylists = useCallback((updater: (prev: Playlist[]) => Playlist[]) => {
    setPlaylists((prev) => {
      const next = updater(prev);
      savePlaylists(next);
      return next;
    });
  }, []);

  const handleCreatePlaylist = (name: string) => {
    const created = makePlaylist(name);
    updatePlaylists((prev) => [created, ...prev]);
    if (IS_ADMIN_HOST) {
      void saveSharedPlaylist(created).catch(() => {});
    }
  };

  const handleCreatePlaylistWithTrack = (name: string, trackId: string) => {
    const created = makePlaylist(name, [trackId]);
    updatePlaylists((prev) => [created, ...prev]);
    if (IS_ADMIN_HOST) {
      void saveSharedPlaylist(created).catch(() => {});
    }
  };

  const handleDeletePlaylist = (playlistId: string) => {
    updatePlaylists((prev) => prev.filter((p) => p.id !== playlistId));
    if (IS_ADMIN_HOST) {
      void deleteSharedPlaylist(playlistId).catch(() => {});
    }
  };

  const handleToggleTrackInPlaylist = (playlistId: string, trackId: string) => {
    let updatedItem: Playlist | null = null;
    updatePlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId) return p;
        const exists = p.trackIds.includes(trackId);
        updatedItem = {
          ...p,
          trackIds: exists ? p.trackIds.filter((id) => id !== trackId) : [...p.trackIds, trackId],
          updatedAt: Date.now(),
        };
        return updatedItem;
      })
    );
    if (IS_ADMIN_HOST && updatedItem) {
      void saveSharedPlaylist(updatedItem).catch(() => {});
    }
  };

  const handleRemoveTrackFromPlaylist = (playlistId: string, trackId: string) => {
    let updatedItem: Playlist | null = null;
    updatePlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId) return p;
        updatedItem = {
          ...p,
          trackIds: p.trackIds.filter((id) => id !== trackId),
          updatedAt: Date.now(),
        };
        return updatedItem;
      })
    );
    if (IS_ADMIN_HOST && updatedItem) {
      void saveSharedPlaylist(updatedItem).catch(() => {});
    }
  };

  const handleReorderPlaylist = (playlistId: string, fromIndex: number, toIndex: number) => {
    let updatedItem: Playlist | null = null;
    updatePlaylists((prev) =>
      prev.map((p) => {
        if (p.id !== playlistId) return p;
        updatedItem = {
          ...p,
          trackIds: reorderArray(p.trackIds, fromIndex, toIndex),
          updatedAt: Date.now(),
        };
        return updatedItem;
      })
    );
    if (IS_ADMIN_HOST && updatedItem) {
      void saveSharedPlaylist(updatedItem).catch(() => {});
    }
  };

  const handlePlayPlaylist = (playlistTracks: LibraryTrack[], startIndex = 0) => {
    if (playlistTracks.length === 0) return;
    const target = playlistTracks[startIndex] || playlistTracks[0];
    playTrack(target, playlistTracks);
  };

  const lastPlayed = useMemo(() => readLastPlayed(), []);
  const resumeCandidate = useMemo(() => {
    if (playerState.currentTrack || !lastPlayed) return null;
    const tr = tracksById.get(lastPlayed.trackId);
    if (!tr) return null;
    return { track: tr, time: lastPlayed.currentTime };
  }, [playerState.currentTrack, lastPlayed, tracksById]);

  const savedYoutubeIds = useMemo(() => {
    const set = new Set<string>();
    for (const t of tracks) {
      if (t.youtubeId) set.add(t.youtubeId);
    }
    return set;
  }, [tracks]);

  const filteredHomeTracks = useMemo(() => {
    const base = tracks.filter((t) => {
      if (activeTab === "offline" && !cachedIds.has(t.id)) return false;
      if (activeTab === "home") {
        if (selectedCategory === "Offline Ready" && !cachedIds.has(t.id)) return false;
        if (selectedCategory === "YouTube" && t.source !== "youtube") return false;
        if (selectedCategory === "Uploaded" && t.source !== "upload") return false;
      }
      return true;
    });
    if (!searchQuery.trim()) return base;
    return fuzzySearchTracks(base, searchQuery);
  }, [tracks, cachedIds, activeTab, selectedCategory, searchQuery]);

  const uncachedTracks = useMemo(
    () => tracks.filter((t) => !cachedIds.has(t.id)),
    [tracks, cachedIds]
  );

  const handleToggleOffline = async (track: LibraryTrack) => {
    setCachingIds((prev) => new Set(prev).add(track.id));
    try {
      if (cachedIds.has(track.id)) {
        await removeTrackOffline(track);
      } else {
        await cacheTrackOffline(track, (pct) => {
          setCachingProgress((prev) => ({ ...prev, [track.id]: pct }));
        });
      }
      await refreshCacheState();
    } finally {
      setCachingIds((prev) => {
        const nextSet = new Set(prev);
        nextSet.delete(track.id);
        return nextSet;
      });
    }
  };

  const handleDownloadAllOffline = async () => {
    if (uncachedTracks.length === 0 || isBulkCaching) return;
    setIsBulkCaching(true);
    try {
      for (const track of uncachedTracks) {
        setCachingIds((prev) => new Set(prev).add(track.id));
        await cacheTrackOffline(track, (pct) => {
          setCachingProgress((prev) => ({ ...prev, [track.id]: pct }));
        });
        setCachingIds((prev) => {
          const nextSet = new Set(prev);
          nextSet.delete(track.id);
          return nextSet;
        });
      }
      await refreshCacheState();
    } finally {
      setIsBulkCaching(false);
    }
  };

  const handleDeleteFromServer = async (track: LibraryTrack) => {
    try {
      await deleteServerTrack(track.id);
      await removeTrackOffline(track);
      const nextList = tracks.filter((t) => t.id !== track.id);
      setTracks(nextList);
      writeLibrarySnapshot(nextList);
      await refreshCacheState();
    } catch {
      // ignore if offline
    }
  };

  const handleClearOfflineCache = async () => {
    if (isClearingCache) return;
    if (typeof window !== "undefined" && !window.confirm("Clear all offline cached songs from this device?")) {
      return;
    }
    setIsClearingCache(true);
    try {
      const { audioCache } = await import("./services/offlineLibrary");
      await audioCache.clear();
      if (typeof caches !== "undefined") {
        await caches.delete("yt-cover-cache-v1").catch(() => {});
      }
      await refreshCacheState();
    } finally {
      setIsClearingCache(false);
    }
  };

  const handleTrackAdded = async (track: LibraryTrack, autoCache: boolean) => {
    setSelectedCategory("All");
    setTracks((prev) => {
      const nextList = [track, ...prev.filter((t) => t.id !== track.id)];
      writeLibrarySnapshot(nextList);
      return nextList;
    });

    if (autoCache) {
      setCachingIds((prev) => new Set(prev).add(track.id));
      try {
        await cacheTrackOffline(track);
      } finally {
        setCachingIds((prev) => {
          const nextSet = new Set(prev);
          nextSet.delete(track.id);
          return nextSet;
        });
      }
    }
    await refreshCacheState();

    // Sync with server in background while keeping the newly added track visible
    try {
      const serverTracks = await fetchServerLibrary();
      setTracks((prev) => {
        const merged = serverTracks.some((t) => t.id === track.id)
          ? serverTracks
          : [track, ...serverTracks];
        writeLibrarySnapshot(merged);
        return merged.length >= prev.length ? merged : [track, ...prev.filter((t) => t.id !== track.id)];
      });
    } catch {
      // ignore transient network errors
    }
  };

  const handleOnlineSearch = async (query: string) => {
    setActiveTab("search");
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setOnlineResults([]);
      setOnlineSearchError(null);
      setIsSearchingOnline(false);
      return;
    }
    setIsSearchingOnline(true);
    setOnlineSearchError(null);
    try {
      const results = await searchYouTubeOnline(query);
      setOnlineResults(results);
    } catch (err) {
      setOnlineSearchError(
        err instanceof Error ? err.message : "Could not reach server for YouTube search."
      );
    } finally {
      setIsSearchingOnline(false);
    }
  };

  const handleRequestOnlineTrack = async (item: OnlineSearchResult) => {
    setSavingOnlineIds((prev) => new Set(prev).add(item.youtubeId));
    try {
      await requestSongToAdmin(item);
      setRequestedYoutubeIds((prev) => new Set(prev).add(item.youtubeId));
    } catch (err) {
      setOnlineSearchError(err instanceof Error ? err.message : "Failed to send request");
    } finally {
      setSavingOnlineIds((prev) => {
        const nextSet = new Set(prev);
        nextSet.delete(item.youtubeId);
        return nextSet;
      });
    }
  };

  const handlePlayAllOfflineLoop = () => {
    const offlineList = tracks.filter((t) => cachedIds.has(t.id));
    const queue = offlineList.length > 0 ? offlineList : filteredHomeTracks;
    if (queue.length === 0) return;
    playAllLoop(queue);
    setIsNowPlayingOpen(true);
  };

  const handlePlayTrackCard = (track: LibraryTrack) => {
    const queue = filteredHomeTracks.length > 0 ? filteredHomeTracks : tracks;
    playTrack(track, queue);
  };

  const handleSelectTab = (tab: ActiveTab) => {
    if (tab === "home" || tab === "offline") {
      setSearchQuery("");
    }
    setActiveTab(tab);
    if (tab === "search") {
      searchInputRef.current?.focus();
    }
  };

  return (
    <SidebarProvider>
      <div className="min-h-screen flex flex-col bg-[#0f0f0f] text-[#f1f1f1]">
        <PageHeader
          searchQuery={searchQuery}
          isOfflineNetwork={isOfflineNetwork}
          inputRef={searchInputRef}
          onSearchQueryChange={setSearchQuery}
          onSubmitOnlineSearch={handleOnlineSearch}
          onOpenUpload={() => setIsUploadOpen(true)}
          onPlayAllLoop={handlePlayAllOfflineLoop}
          onGoHome={() => handleSelectTab("home")}
        />

        <div className="flex flex-1 min-h-0">
          <Sidebar
            activeTab={activeTab}
            offlineCount={cachedIds.size}
            totalCount={tracks.length}
            onSelectTab={handleSelectTab}
            onOpenUpload={() => setIsUploadOpen(true)}
            onPlayAllLoop={handlePlayAllOfflineLoop}
          />

          <main className="flex-1 min-w-0 px-3 sm:px-6 pb-36 md:pb-24">
            {showUpdateNotice && (
              <div className="mt-3 mb-1 flex items-center justify-between gap-2 rounded-xl bg-emerald-600/20 border border-emerald-500/40 px-3.5 py-2.5 text-xs text-emerald-200">
                <span>
                  <strong>cleanest update</strong> — Debounced seeking &amp; stateless SW range slicing active.
                </span>
                <button
                  type="button"
                  onClick={() => setShowUpdateNotice(false)}
                  className="p-1 rounded-full hover:bg-emerald-500/20 text-emerald-200 shrink-0"
                  aria-label="Dismiss update notice"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {IS_ADMIN_HOST && activeTab === "home" && <AdminRequestsView />}

            {/* HOME / OFFLINE TABS */}
            {!IS_ADMIN_HOST && (activeTab === "home" || activeTab === "offline") && (
              <>
                {activeTab === "home" && (
                  <div className="py-3">
                    <CategoryPills
                      categories={CATEGORIES}
                      selectedCategory={selectedCategory}
                      onSelect={setSelectedCategory}
                    />
                  </div>
                )}

                {searchQuery.trim() && (
                  <div className="mb-3 flex items-center justify-between rounded-lg bg-neutral-900 border border-neutral-800 px-3 py-2 text-xs text-neutral-300">
                    <span>
                      Filtering by &ldquo;{searchQuery.trim()}&rdquo; ({filteredHomeTracks.length} of{" "}
                      {tracks.length} shown)
                    </span>
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="inline-flex items-center gap-1 text-red-400 hover:text-red-300 font-medium"
                    >
                      <X className="w-3.5 h-3.5" />
                      Show all songs
                    </button>
                  </div>
                )}

                {/* Quick Action Bar */}
                <div className="mt-2 mb-4 rounded-xl bg-[#18181b] border border-neutral-800/80 p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs sm:text-sm">
                    <HardDrive className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <span className="font-medium text-white">
                        {cachedIds.size} of {tracks.length} songs cached offline
                      </span>
                      <span className="text-neutral-400 ml-2">
                        ({offlineStats.audioMB} MB on phone)
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {uncachedTracks.length > 0 && !isOfflineNetwork && (
                      <Button
                        type="button"
                        onClick={handleDownloadAllOffline}
                        disabled={isBulkCaching}
                        className="text-xs px-3 py-1.5 flex items-center gap-1.5"
                      >
                        {isBulkCaching ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <DownloadCloud className="w-3.5 h-3.5 text-emerald-400" />
                        )}
                        {isBulkCaching
                          ? "Caching..."
                          : `Save All to iPhone (${uncachedTracks.length})`}
                      </Button>
                    )}

                    <Button
                      type="button"
                      onClick={() => void refreshLibrary()}
                      disabled={isRefreshingLibrary}
                      className="text-xs px-3 py-1.5 flex items-center gap-1.5"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isRefreshingLibrary ? "animate-spin" : ""}`}
                      />
                      Sync
                    </Button>

                    {resumeCandidate && (
                      <Button
                        type="button"
                        onClick={() =>
                          resumeTrack(resumeCandidate.track, tracks, resumeCandidate.time)
                        }
                        className="text-xs px-3 py-1.5 flex items-center gap-1.5 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30"
                      >
                        <Play className="w-3.5 h-3.5" fill="currentColor" />
                        Resume: {resumeCandidate.track.title.slice(0, 22)}
                      </Button>
                    )}

                    {tracks.length > 0 && (
                      <Button
                        type="button"
                        variant="accent"
                        onClick={handlePlayAllOfflineLoop}
                        className="text-xs px-3 py-1.5 flex items-center gap-1.5"
                      >
                        <Play className="w-3.5 h-3.5" fill="currentColor" />
                        Play All (Loop)
                      </Button>
                    )}
                  </div>
                </div>

                {activeTab === "offline" && (
                  <div className="mb-4 flex flex-col gap-2.5">
                    <div className="rounded-xl bg-emerald-950/30 border border-emerald-800/40 p-3 text-xs text-emerald-200 flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <div>
                        <strong>iPhone Continuous Playback Tip:</strong> On iOS Safari, tap Share →
                        &ldquo;Add to Home Screen&rdquo;. Open from the Home Screen icon, tap{' '}
                        <strong>Play All (Loop)</strong>, and lock the screen—tracks are pre-cached
                        for minimal battery use.
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        onClick={() => setShowCacheDetails((v) => !v)}
                        className="text-xs px-3 py-1.5"
                      >
                        {showCacheDetails ? "Hide Cache Info" : "View Cache"}
                      </Button>
                      <Button
                        type="button"
                        onClick={() => void handleClearOfflineCache()}
                        disabled={isClearingCache || cachedIds.size === 0}
                        className="text-xs px-3 py-1.5 bg-red-600/20 hover:bg-red-600/35 text-red-300 border border-red-500/30 disabled:opacity-40"
                      >
                        {isClearingCache ? "Clearing..." : "Clear Cache"}
                      </Button>
                    </div>

                    {showCacheDetails && (
                      <div className="rounded-xl bg-[#18181b] border border-neutral-800 p-3 text-xs text-neutral-300 grid grid-cols-2 sm:grid-cols-3 gap-2">
                        <div>
                          <div className="text-neutral-500">Cached Tracks</div>
                          <div className="font-semibold text-white">{offlineStats.cachedCount}</div>
                        </div>
                        <div>
                          <div className="text-neutral-500">Audio Cache</div>
                          <div className="font-semibold text-white">{offlineStats.audioMB} MB</div>
                        </div>
                        <div>
                          <div className="text-neutral-500">Browser Quota</div>
                          <div className="font-semibold text-white">
                            {offlineStats.quotaUsageMB} / {offlineStats.quotaTotalMB || "?"} MB
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {filteredHomeTracks.length === 0 ? (
                  <div className="py-16 px-4 text-center rounded-2xl border border-dashed border-neutral-800 bg-[#141416]">
                    <p className="text-base font-medium text-white mb-1">
                      {activeTab === "offline"
                        ? "No songs cached offline on this device yet"
                        : "Your audio library is empty"}
                    </p>
                    <p className="text-sm text-neutral-400 max-w-md mx-auto mb-4">
                      Upload songs/videos from your laptop or search YouTube to extract lightweight
                      offline audio (.m4a) with cover art.
                    </p>
                    <div className="flex justify-center gap-2">
                      <Button
                        type="button"
                        variant="accent"
                        onClick={() => setIsUploadOpen(true)}
                        className="px-4 py-2 text-sm flex items-center gap-1.5"
                      >
                        <PlusCircle className="w-4 h-4" />
                        Upload or Paste YouTube Link
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
                    {filteredHomeTracks.map((track) => (
                      <TrackCard
                        key={track.id}
                        track={track}
                        isOffline={cachedIds.has(track.id)}
                        isCaching={cachingIds.has(track.id)}
                        cacheProgress={cachingProgress[track.id] ?? 0}
                        isActive={playerState.currentTrack?.id === track.id}
                        isPlaying={playerState.isPlaying}
                        onPlay={handlePlayTrackCard}
                        onToggleOffline={handleToggleOffline}
                        onAddToPlaylist={(t) => setPlaylistTargetTrack(t)}
                        onDeleteFromServer={isOfflineNetwork ? undefined : handleDeleteFromServer}
                      />
                    ))}
                  </div>
                )}
              </>
            )}

            {/* PLAYLISTS TAB */}
            {activeTab === "playlists" && (
              <PlaylistsView
                playlists={playlists}
                tracksById={tracksById}
                activeTrackId={playerState.currentTrack?.id}
                onCreatePlaylist={handleCreatePlaylist}
                onDeletePlaylist={handleDeletePlaylist}
                onRemoveTrackFromPlaylist={handleRemoveTrackFromPlaylist}
                onReorderPlaylist={handleReorderPlaylist}
                onPlayPlaylist={handlePlayPlaylist}
              />
            )}

            {/* ONLINE YOUTUBE SEARCH TAB */}
            {activeTab === "search" && (
              <div className="pt-4">
                <div className="flex items-center justify-between mb-4">
                  <h1 className="text-base sm:text-lg font-semibold text-white">
                    YouTube Online Search
                  </h1>
                  <span className="text-xs text-neutral-400">
                    Preview online or save .m4a audio offline
                  </span>
                </div>

                <OnlineSearchSection
                  query={searchQuery}
                  offlineMatches={filteredHomeTracks}
                  cachedIds={cachedIds}
                  results={onlineResults}
                  isSearching={isSearchingOnline}
                  error={onlineSearchError}
                  savingIds={savingOnlineIds}
                  savedYoutubeIds={savedYoutubeIds}
                  requestedYoutubeIds={requestedYoutubeIds}
                  onPlayOfflineTrack={(track) => playTrack(track, filteredHomeTracks)}
                  onPlayOnline={(item) => {
                    const localMatch = tracks.find((t) => t.youtubeId === item.youtubeId);
                    if (localMatch) {
                      playTrack(localMatch, tracks);
                      return;
                    }
                    setOnlinePreview(item);
                  }}
                  onRequestSong={(item) => void handleRequestOnlineTrack(item)}
                />
              </div>
            )}
          </main>
        </div>

        <MiniPlayer
          state={playerState}
          onToggle={toggle}
          onNext={() => void next()}
          onExpand={() => setIsNowPlayingOpen(true)}
        />

        <MobileBottomNav
          activeTab={activeTab}
          offlineCount={cachedIds.size}
          playlistCount={playlists.length}
          onSelectTab={handleSelectTab}
          onOpenUpload={() => setIsUploadOpen(true)}
        />

        <NowPlayingModal
          open={isNowPlayingOpen}
          state={playerState}
          sleepRemainingSec={sleepRemainingSec}
          sleepEndOfTrack={sleepEndOfTrack}
          onClose={() => setIsNowPlayingOpen(false)}
          onToggle={toggle}
          onPrev={() => void prev()}
          onNext={() => void next()}
          onSeek={seek}
          onCycleMode={cyclePlayMode}
          onSetSleepMinutes={setSleepMinutes}
          onToggleSleepEndOfTrack={toggleSleepEndOfTrack}
          onAddToPlaylist={() => {
            const cur = playerState.currentTrack;
            if (!cur) return;
            const found = tracksById.get(String(cur.id));
            if (found) setPlaylistTargetTrack(found);
          }}
        />

        <AddToPlaylistModal
          track={playlistTargetTrack}
          playlists={playlists}
          onClose={() => setPlaylistTargetTrack(null)}
          onToggleTrackInPlaylist={handleToggleTrackInPlaylist}
          onCreatePlaylistWithTrack={handleCreatePlaylistWithTrack}
        />

        <UploadModal
          open={isUploadOpen}
          onClose={() => setIsUploadOpen(false)}
          onTrackAdded={handleTrackAdded}
        />

        <OnlinePlayerModal
          item={onlinePreview}
          isSaving={Boolean(onlinePreview && savingOnlineIds.has(onlinePreview.youtubeId))}
          isRequested={Boolean(onlinePreview && requestedYoutubeIds.has(onlinePreview.youtubeId))}
          onClose={() => setOnlinePreview(null)}
          onRequestSong={(item) => void handleRequestOnlineTrack(item)}
        />
      </div>
    </SidebarProvider>
  );
}
