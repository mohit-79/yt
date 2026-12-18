import { AudioCacheStorage, queryStorageQuota } from 'pwa-audio-player';
import { resolveMediaUrl } from '../config';
import type { LibraryTrack } from '../types/media';

const AUDIO_CACHE_NAME = 'pwa-audio-cache-v1';
const COVER_CACHE_NAME = 'yt-cover-cache-v1';
const SNAPSHOT_KEY = 'yt_audio_library_snapshot_v1';

export const audioCache = new AudioCacheStorage({
  cacheName: AUDIO_CACHE_NAME,
  metaStorageKey: 'yt_audio_cached_meta_v1',
  playCountsStorageKey: 'yt_audio_play_counts_v1',
  isAudioUrl: (url: string) =>
    /\.(m4a|mp3|aac|wav|m3u8)(\?.*)?$/i.test(url) ||
    url.includes('/audio.m4a') ||
    url.includes('/index.m3u8'),
});

export function readLibrarySnapshot(): LibraryTrack[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((track: LibraryTrack) => ({
      ...track,
      audioUrl: resolveMediaUrl(track.audioUrl),
      coverUrl: resolveMediaUrl(track.coverUrl),
    }));
  } catch {
    return [];
  }
}

export function writeLibrarySnapshot(tracks: LibraryTrack[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(tracks));
  } catch {
    // ignore storage quota errors on metadata
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore
  }
  return false;
}

export async function cacheTrackOffline(
  track: LibraryTrack,
  onProgress?: (percent: number) => void
): Promise<boolean> {
  await requestPersistentStorage();
  onProgress?.(0);

  let ok = false;
  try {
    if (track.audioUrl.endsWith('/index.m3u8') && typeof caches !== 'undefined') {
      const cache = await caches.open(AUDIO_CACHE_NAME);
      const m3u8Res = await fetch(track.audioUrl);
      if (!m3u8Res.ok) return false;
      const m3u8Text = await m3u8Res.clone().text();
      await cache.put(track.audioUrl, m3u8Res);

      const baseUrl = track.audioUrl.slice(0, track.audioUrl.lastIndexOf('/') + 1);
      const segments = m3u8Text
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'));

      for (let i = 0; i < segments.length; i++) {
        const segUrl = `${baseUrl}${segments[i]}`;
        const segRes = await fetch(segUrl);
        if (!segRes.ok) return false;
        await cache.put(segUrl, segRes);
        onProgress?.(Math.min(99, Math.round(((i + 1) / segments.length) * 100)));
      }

      const metaMap = audioCache.readMeta();
      metaMap[track.audioUrl] = {
        id: track.id,
        name: track.title,
        artist: track.artist,
        cover: track.coverUrl,
        time: Date.now(),
        playCount: audioCache.getPlayCount(track.id),
      };
      audioCache.writeMeta(metaMap);
      onProgress?.(100);
      ok = true;
    } else {
      const res = await fetch(track.audioUrl);
      if (!res.ok) return false;

    const total = Number(res.headers.get('Content-Length') || track.fileSize || 0);
    let finalResponse: Response;

    if (res.body && total > 0) {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          onProgress?.(Math.min(99, Math.round((received / total) * 100)));
        }
      }

      const blob = new Blob(chunks as BlobPart[], {
        type: res.headers.get('Content-Type') || 'audio/mp4',
      });
      const headers = new Headers(res.headers);
      headers.set('Content-Length', String(blob.size));
      finalResponse = new Response(blob, {
        status: 200,
        statusText: 'OK',
        headers,
      });
    } else {
      finalResponse = res;
    }

    if (typeof caches !== 'undefined') {
      const cache = await caches.open(AUDIO_CACHE_NAME);
      await cache.put(track.audioUrl, finalResponse);
      const metaMap = audioCache.readMeta();
      metaMap[track.audioUrl] = {
        id: track.id,
        name: track.title,
        artist: track.artist,
        cover: track.coverUrl,
        time: Date.now(),
        playCount: audioCache.getPlayCount(track.id),
      };
      audioCache.writeMeta(metaMap);
      onProgress?.(100);
      ok = true;
    }
    }
  } catch {
    ok = false;
  }

  if (ok && typeof caches !== 'undefined' && track.coverUrl) {
    try {
      const coverRes = await fetch(track.coverUrl);
      if (coverRes.ok) {
        const coverCache = await caches.open(COVER_CACHE_NAME);
        await coverCache.put(track.coverUrl, coverRes);
      }
    } catch {
      // cover caching failure is non-fatal
    }
  }

  // Ensure track exists in offline snapshot even if offline later
  if (ok) {
    const snapshot = readLibrarySnapshot();
    const without = snapshot.filter((t) => t.id !== track.id);
    writeLibrarySnapshot([track, ...without]);
  }

  return ok;
}

export async function removeTrackOffline(track: LibraryTrack): Promise<void> {
  await audioCache.delete([track.audioUrl, `id:${track.id}`]);
  if (typeof caches !== 'undefined' && track.coverUrl) {
    try {
      const coverCache = await caches.open(COVER_CACHE_NAME);
      await coverCache.delete(track.coverUrl);
    } catch {
      // ignore
    }
  }
}

export async function getCachedTrackIds(): Promise<Set<string>> {
  const cached = new Set<string>();
  try {
    const { list } = await audioCache.scan({ sortBy: 'time', sortOrder: 'desc' });
    for (const item of list) {
      if (item.id) cached.add(String(item.id));
      for (const u of item.urls) {
        const match = u.match(/\/media\/([^/]+)\/audio\.m4a/);
        if (match?.[1]) cached.add(match[1]);
      }
    }
  } catch {
    // ignore scan errors
  }
  return cached;
}

export async function getOfflineStats(): Promise<{
  cachedCount: number;
  audioMB: number;
  quotaUsageMB: number;
  quotaTotalMB: number;
}> {
  let cachedCount = 0;
  let audioMB = 0;
  try {
    const { list, totalBytes } = await audioCache.scan({ sortBy: 'time', sortOrder: 'desc' });
    cachedCount = list.length;
    audioMB = Number((totalBytes / (1024 * 1024)).toFixed(1));
  } catch {
    // ignore
  }

  let quotaUsageMB = audioMB;
  let quotaTotalMB = 0;
  try {
    const q = await queryStorageQuota();
    if (q?.isAvailable) {
      quotaUsageMB = Number(((q.usage || 0) / (1024 * 1024)).toFixed(1));
      quotaTotalMB = Number(((q.quota || 0) / (1024 * 1024)).toFixed(0));
    }
  } catch {
    // ignore
  }

  return { cachedCount, audioMB, quotaUsageMB, quotaTotalMB };
}
