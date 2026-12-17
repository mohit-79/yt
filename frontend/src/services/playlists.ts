import type { Playlist } from "../types/media";

const PLAYLISTS_KEY = "yt_audio_playlists_v1";

export function loadPlaylists(): Playlist[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(PLAYLISTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePlaylists(playlists: Playlist[]): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(playlists));
  } catch {
    // ignore storage quota errors
  }
}

export function makePlaylist(name: string, initialTrackIds: string[] = []): Playlist {
  const now = Date.now();
  return {
    id: `pl_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim() || "New Playlist",
    trackIds: Array.from(new Set(initialTrackIds)),
    createdAt: now,
    updatedAt: now,
  };
}

export function reorderArray<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length
  ) {
    return list;
  }
  const copy = [...list];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}
