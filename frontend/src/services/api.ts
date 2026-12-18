import { apiUrl, resolveMediaUrl } from '../config';
import type { LibraryTrack, OnlineSearchResult, Playlist, SongRequest } from '../types/media';

function normalizeTrack(track: LibraryTrack): LibraryTrack {
  return {
    ...track,
    audioUrl: resolveMediaUrl(track.audioUrl),
    coverUrl: resolveMediaUrl(track.coverUrl),
  };
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) message = String(body.detail);
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export async function fetchServerLibrary(): Promise<LibraryTrack[]> {
  const res = await fetch(apiUrl('/api/library'), { cache: 'no-store' });
  const data = await parseJsonOrThrow<{ tracks: LibraryTrack[] }>(res);
  return (data.tracks || []).map(normalizeTrack);
}

export async function deleteServerTrack(trackId: string): Promise<void> {
  const res = await fetch(apiUrl(`/api/library/${encodeURIComponent(trackId)}`), {
    method: 'DELETE',
  });
  await parseJsonOrThrow<{ deleted: string }>(res);
}

export async function searchYouTubeOnline(query: string): Promise<OnlineSearchResult[]> {
  const res = await fetch(apiUrl(`/api/search?q=${encodeURIComponent(query)}`), {
    cache: 'no-store',
  });
  const data = await parseJsonOrThrow<{ results: OnlineSearchResult[] }>(res);
  return data.results || [];
}

export async function fetchYouTubeToLibrary(payload: {
  url: string;
  title?: string;
  artist?: string;
}): Promise<LibraryTrack> {
  const localExtractor =
    typeof localStorage !== 'undefined'
      ? (localStorage.getItem('yt_local_extractor_url') || '').trim().replace(/\/+$/, '')
      : '';

  if (localExtractor) {
    const res = await fetch(`${localExtractor}/extract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        uploadTarget: apiUrl('/api/upload').startsWith('http')
          ? apiUrl('/api/upload')
          : `${window.location.origin}/api/upload`,
      }),
    });
    const data = await parseJsonOrThrow<{ track: LibraryTrack }>(res);
    return normalizeTrack(data.track);
  }

  const res = await fetch(apiUrl('/api/fetch'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ track: LibraryTrack }>(res);
  return normalizeTrack(data.track);
}

export async function uploadMediaToLibrary(formData: FormData): Promise<LibraryTrack> {
  const res = await fetch(apiUrl('/api/upload'), {
    method: 'POST',
    body: formData,
  });
  const data = await parseJsonOrThrow<{ track: LibraryTrack }>(res);
  return normalizeTrack(data.track);
}

export async function requestSongToAdmin(item: OnlineSearchResult): Promise<SongRequest> {
  const res = await fetch(apiUrl('/api/requests'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(item),
  });
  const data = await parseJsonOrThrow<{ request: SongRequest }>(res);
  return data.request;
}

export async function fetchSongRequests(status?: string): Promise<SongRequest[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await fetch(apiUrl(`/api/requests${qs}`), { cache: 'no-store' });
  const data = await parseJsonOrThrow<{ requests: SongRequest[] }>(res);
  return data.requests || [];
}

function adminHeaders(): Record<string, string> {
  const pin =
    typeof localStorage !== 'undefined' ? localStorage.getItem('yt_admin_pin') || '' : '';
  return pin ? { 'X-Admin-Pin': pin } : {};
}

export async function approveAllRequests(): Promise<number> {
  const res = await fetch(apiUrl('/api/requests/approve-all'), {
    method: 'POST',
    headers: adminHeaders(),
  });
  const data = await parseJsonOrThrow<{ updated: number }>(res);
  return data.updated || 0;
}

export async function updateRequestStatus(
  id: string,
  status: 'pending' | 'approved' | 'done' | 'rejected'
): Promise<void> {
  const res = await fetch(apiUrl(`/api/requests/${encodeURIComponent(id)}/status`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...adminHeaders() },
    body: JSON.stringify({ status }),
  });
  await parseJsonOrThrow<{ id: string; status: string }>(res);
}

export async function deleteSongRequest(id: string): Promise<void> {
  const res = await fetch(apiUrl(`/api/requests/${encodeURIComponent(id)}`), {
    method: 'DELETE',
    headers: adminHeaders(),
  });
  await parseJsonOrThrow<{ deleted: string }>(res);
}

export async function fetchSharedPlaylists(): Promise<Playlist[]> {
  const res = await fetch(apiUrl('/api/playlists'), { cache: 'no-store' });
  const data = await parseJsonOrThrow<{ playlists: Playlist[] }>(res);
  return data.playlists || [];
}

export async function saveSharedPlaylist(playlist: Playlist): Promise<Playlist> {
  const res = await fetch(apiUrl('/api/playlists'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...adminHeaders() },
    body: JSON.stringify(playlist),
  });
  const data = await parseJsonOrThrow<{ playlist: Playlist }>(res);
  return data.playlist;
}

export async function deleteSharedPlaylist(id: string): Promise<void> {
  const res = await fetch(apiUrl(`/api/playlists/${encodeURIComponent(id)}`), {
    method: 'DELETE',
    headers: adminHeaders(),
  });
  await parseJsonOrThrow<{ deleted: string }>(res);
}
