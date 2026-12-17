import { apiUrl, resolveMediaUrl } from '../config';
import type { LibraryTrack, OnlineSearchResult } from '../types/media';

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
