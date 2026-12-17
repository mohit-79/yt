import { useState, type FormEvent } from "react";
import { Check, ListPlus, Plus, X } from "lucide-react";
import { Button } from "./Button";
import type { LibraryTrack, Playlist } from "../types/media";

type AddToPlaylistModalProps = {
  track: LibraryTrack | null;
  playlists: Playlist[];
  onClose: () => void;
  onToggleTrackInPlaylist: (playlistId: string, trackId: string) => void;
  onCreatePlaylistWithTrack: (name: string, trackId: string) => void;
};

export function AddToPlaylistModal({
  track,
  playlists,
  onClose,
  onToggleTrackInPlaylist,
  onCreatePlaylistWithTrack,
}: AddToPlaylistModalProps) {
  const [newName, setNewName] = useState("");

  if (!track) return null;

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onCreatePlaylistWithTrack(newName.trim(), track.id);
    setNewName("");
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-[#18181b] border border-neutral-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-800">
          <div className="min-w-0 pr-2">
            <h2 className="font-semibold text-sm text-white flex items-center gap-2">
              <ListPlus className="w-4 h-4 text-red-500 shrink-0" />
              Save to Playlist
            </h2>
            <p className="text-xs text-neutral-400 truncate mt-0.5">{track.title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-neutral-800 text-neutral-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="max-h-64 overflow-y-auto p-3 flex flex-col gap-1.5">
          {playlists.length === 0 ? (
            <p className="text-xs text-neutral-400 text-center py-4">
              No playlists yet. Create one below!
            </p>
          ) : (
            playlists.map((pl) => {
              const inList = pl.trackIds.includes(track.id);
              return (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onToggleTrackInPlaylist(pl.id, track.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left text-sm transition-colors ${
                    inList
                      ? "bg-red-600/20 border border-red-500/40 text-white"
                      : "bg-[#222226] hover:bg-[#2c2c32] text-neutral-200"
                  }`}
                >
                  <div className="min-w-0 pr-2">
                    <div className="font-medium truncate">{pl.name}</div>
                    <div className="text-[11px] text-neutral-400">
                      {pl.trackIds.length} {pl.trackIds.length === 1 ? "song" : "songs"}
                    </div>
                  </div>
                  <div
                    className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                      inList ? "bg-red-600 text-white" : "border border-neutral-600"
                    }`}
                  >
                    {inList && <Check className="w-3.5 h-3.5" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <form
          onSubmit={handleCreate}
          className="p-3 border-t border-neutral-800 bg-[#121214] flex gap-2"
        >
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New playlist name..."
            className="flex-1 rounded-lg bg-[#0f0f0f] border border-neutral-700 px-3 py-2 text-sm text-white focus:border-red-500 outline-none"
          />
          <Button type="submit" variant="accent" className="px-3 flex items-center gap-1 text-xs">
            <Plus className="w-4 h-4" />
            Create
          </Button>
        </form>
      </div>
    </div>
  );
}
