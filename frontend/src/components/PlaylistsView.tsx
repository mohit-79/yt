import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  GripVertical,
  ListMusic,
  Play,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "./Button";
import { formatDuration } from "../utils/formatDuration";
import type { LibraryTrack, Playlist } from "../types/media";

type PlaylistsViewProps = {
  playlists: Playlist[];
  tracksById: Map<string, LibraryTrack>;
  activeTrackId?: string | number;
  onCreatePlaylist: (name: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onReorderPlaylist: (playlistId: string, fromIndex: number, toIndex: number) => void;
  onPlayPlaylist: (tracks: LibraryTrack[], startIndex?: number) => void;
};

export function PlaylistsView({
  playlists,
  tracksById,
  activeTrackId,
  onCreatePlaylist,
  onDeletePlaylist,
  onRemoveTrackFromPlaylist,
  onReorderPlaylist,
  onPlayPlaylist,
}: PlaylistsViewProps) {
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);

  const selectedPlaylist = playlists.find((p) => p.id === selectedPlaylistId) || null;

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onCreatePlaylist(newName.trim());
    setNewName("");
  };

  // Detail View for a single playlist with touch + mouse drag-and-drop reordering
  if (selectedPlaylist) {
    const resolvedTracks = selectedPlaylist.trackIds
      .map((id) => tracksById.get(id))
      .filter((t): t is LibraryTrack => Boolean(t));

    return (
      <div className="pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setSelectedPlaylistId(null)}
              aria-label="Back to playlists"
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-white truncate">{selectedPlaylist.name}</h1>
              <p className="text-xs text-neutral-400">
                {resolvedTracks.length} {resolvedTracks.length === 1 ? "song" : "songs"} • Drag{" "}
                <GripVertical className="w-3 h-3 inline" /> to reorder
              </p>
            </div>
          </div>

          {resolvedTracks.length > 0 && (
            <Button
              type="button"
              variant="accent"
              onClick={() => onPlayPlaylist(resolvedTracks, 0)}
              className="px-4 py-2 text-xs sm:text-sm rounded-full flex items-center gap-1.5"
            >
              <Play className="w-4 h-4" fill="currentColor" />
              Play All (Loop)
            </Button>
          )}
        </div>

        {resolvedTracks.length === 0 ? (
          <div className="py-14 px-4 text-center rounded-2xl border border-dashed border-neutral-800 bg-[#141416]">
            <p className="text-sm text-neutral-300 font-medium mb-1">This playlist is empty</p>
            <p className="text-xs text-neutral-500">
              Tap the <strong>Add to Playlist</strong> icon on any song from Home or Now Playing.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {resolvedTracks.map((track, idx) => {
              const isPlayingHere = activeTrackId === track.id;
              const isDragging = draggingIndex === idx;

              return (
                <div
                  key={track.id}
                  data-track-index={idx}
                  className={`flex items-center gap-2.5 p-2 rounded-xl border transition-colors ${
                    isDragging
                      ? "bg-[#2a2a32] border-red-500/70 scale-[1.01] shadow-lg"
                      : isPlayingHere
                        ? "bg-[#222226] border-red-500/40"
                        : "bg-[#18181b] border-neutral-800/80 hover:bg-[#202024]"
                  }`}
                >
                  {/* Touch & Mouse Drag Handle */}
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label="Drag to reorder"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDraggingIndex(idx);
                    }}
                    onPointerMove={(e) => {
                      if (draggingIndex === null) return;
                      const el = document.elementFromPoint(e.clientX, e.clientY);
                      const row = el?.closest("[data-track-index]") as HTMLElement | null;
                      if (!row) return;
                      const targetIdx = Number(row.dataset.trackIndex);
                      if (!Number.isNaN(targetIdx) && targetIdx !== draggingIndex) {
                        onReorderPlaylist(selectedPlaylist.id, draggingIndex, targetIdx);
                        setDraggingIndex(targetIdx);
                      }
                    }}
                    onPointerUp={() => setDraggingIndex(null)}
                    onPointerCancel={() => setDraggingIndex(null)}
                    className="p-2 text-neutral-400 hover:text-white cursor-grab active:cursor-grabbing touch-none select-none shrink-0"
                  >
                    <GripVertical className="w-5 h-5" />
                  </div>

                  <button
                    type="button"
                    onClick={() => onPlayPlaylist(resolvedTracks, idx)}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left"
                  >
                    <img
                      src={track.coverUrl}
                      alt={track.title}
                      className="w-14 h-9 rounded object-cover bg-neutral-900 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-white truncate">{track.title}</div>
                      <div className="text-xs text-neutral-400 truncate">
                        {track.artist}
                        {track.duration > 0 ? ` • ${formatDuration(track.duration)}` : ""}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemoveTrackFromPlaylist(selectedPlaylist.id, track.id)}
                    title="Remove from playlist"
                    className="p-2 rounded-full text-neutral-400 hover:text-red-400 hover:bg-red-500/10 shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // All Playlists List View
  return (
    <div className="pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h1 className="text-lg font-bold text-white flex items-center gap-2">
          <ListMusic className="w-5 h-5 text-red-500" />
          Playlists ({playlists.length})
        </h1>
      </div>

      <form onSubmit={handleCreate} className="flex gap-2 mb-5 max-w-md">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Create a new playlist (e.g. Sleep, Morning)..."
          className="flex-1 rounded-xl bg-[#18181b] border border-neutral-700 px-3.5 py-2 text-sm text-white focus:border-red-500 outline-none"
        />
        <Button type="submit" variant="accent" className="px-4 text-sm flex items-center gap-1.5">
          <Plus className="w-4 h-4" />
          New
        </Button>
      </form>

      {playlists.length === 0 ? (
        <div className="py-16 px-4 text-center rounded-2xl border border-dashed border-neutral-800 bg-[#141416]">
          <p className="text-base font-medium text-white mb-1">No playlists yet</p>
          <p className="text-sm text-neutral-400 max-w-md mx-auto">
            Create as many playlists as you want above, then add songs and drag to reorder them.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(260px,1fr))]">
          {playlists.map((pl) => {
            const resolved = pl.trackIds
              .map((id) => tracksById.get(id))
              .filter((t): t is LibraryTrack => Boolean(t));
            const cover = resolved[0]?.coverUrl;

            return (
              <div
                key={pl.id}
                className="rounded-xl bg-[#18181b] border border-neutral-800/80 overflow-hidden flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setSelectedPlaylistId(pl.id)}
                  className="relative aspect-video w-full bg-neutral-900 text-left group overflow-hidden"
                >
                  {cover ? (
                    <img
                      src={cover}
                      alt={pl.name}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-neutral-600">
                      <ListMusic className="w-10 h-10" />
                    </div>
                  )}
                  <div className="absolute bottom-2 right-2 bg-black/80 text-white text-xs px-2 py-0.5 rounded">
                    {resolved.length} {resolved.length === 1 ? "song" : "songs"}
                  </div>
                </button>

                <div className="p-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedPlaylistId(pl.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="font-semibold text-sm text-white truncate">{pl.name}</div>
                    <div className="text-xs text-neutral-400">Tap to view &amp; reorder</div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {resolved.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onPlayPlaylist(resolved, 0)}
                        title="Play playlist in loop"
                        className="p-2 rounded-full bg-red-600 hover:bg-red-500 text-white"
                      >
                        <Play className="w-3.5 h-3.5" fill="currentColor" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeletePlaylist(pl.id)}
                      title="Delete playlist"
                      className="p-2 rounded-full text-neutral-400 hover:text-red-400 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-4 h-4" />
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
