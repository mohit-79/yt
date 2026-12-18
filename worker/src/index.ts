export interface Env {
  ASSETS: Fetcher;
  yt_audio_db: D1Database;
  YT_AUDIO_KV: KVNamespace;
  EXTRACTOR_URL?: string;
  EXTRACTOR_SECRET?: string;
  ADMIN_PIN?: string;
  SUPABASE_URL?: string;
  SUPABASE_SECRET_KEY?: string;
}

interface TrackRow {
  id: string;
  title: string;
  artist: string;
  duration: number;
  file_size: number;
  chunk_count: number;
  chunk_size: number;
  audio_mime: string;
  cover_mime: string;
  has_cover: number;
  source: string;
  category: string;
  youtube_id: string | null;
  source_url: string | null;
  created_at: number;
}

const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MiB per KV entry (safely under 25 MiB KV limit)

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range, X-Admin-Pin",
  "Access-Control-Expose-Headers": "Accept-Ranges, Content-Range, Content-Length",
};

async function supabasePut(
  env: Env,
  objectPath: string,
  body: ArrayBuffer,
  contentType: string
): Promise<void> {
  const base = (env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = (env.SUPABASE_SECRET_KEY || "").trim();
  const res = await fetch(`${base}/storage/v1/object/yt-audio/${objectPath}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      apikey: key,
      "Content-Type": contentType,
      "x-upsert": "true",
    },
    body,
  });
  if (!res.ok) {
    throw new Error(`Supabase upload failed (${res.status}): ${await res.text()}`);
  }
}

async function supabaseGet(env: Env, objectPath: string): Promise<ArrayBuffer | null> {
  const base = (env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  if (!base) return null;
  const key = (env.SUPABASE_SECRET_KEY || "").trim();
  const res = await fetch(`${base}/storage/v1/object/yt-audio/${objectPath}`, {
    headers: key
      ? {
          Authorization: `Bearer ${key}`,
          apikey: key,
        }
      : {},
  });
  if (!res.ok) return null;
  return res.arrayBuffer();
}

function isAdminAuthorized(request: Request, env: Env): boolean {
  const pin = (env.ADMIN_PIN || "").trim();
  if (!pin) return true;
  const provided = (request.headers.get("X-Admin-Pin") || "").trim();
  return provided === pin;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
    },
  });
}

function rowToApiTrack(row: TrackRow) {
  const isHls = row.audio_mime === "application/vnd.apple.mpegurl";
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    duration: row.duration,
    audioUrl: isHls ? `/media/${row.id}/index.m3u8` : `/media/${row.id}/audio.m4a`,
    coverUrl: `/media/${row.id}/cover.jpg`,
    source: row.source === "youtube" ? "youtube" : "upload",
    category: row.category,
    createdAt: row.created_at,
    fileSize: row.file_size,
    youtubeId: row.youtube_id || undefined,
    sourceUrl: row.source_url || undefined,
  };
}

function parseRangeHeader(
  rangeHeader: string | null,
  totalSize: number
): { start: number; end: number } | null {
  if (!rangeHeader || totalSize <= 0) return null;
  const match = rangeHeader.trim().match(/^bytes=(\d*)-(\d*)$/);
  if (!match) return null;
  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return null;

  let start: number;
  let end: number;

  if (!startStr) {
    const suffix = parseInt(endStr, 10);
    if (Number.isNaN(suffix) || suffix <= 0) return null;
    start = Math.max(0, totalSize - suffix);
    end = totalSize - 1;
  } else if (!endStr) {
    start = parseInt(startStr, 10);
    if (Number.isNaN(start) || start < 0) return null;
    end = totalSize - 1;
  } else {
    start = parseInt(startStr, 10);
    end = parseInt(endStr, 10);
    if (Number.isNaN(start) || Number.isNaN(end) || start < 0) return null;
  }

  if (start >= totalSize) return null;
  start = Math.max(0, Math.min(start, totalSize - 1));
  end = Math.max(start, Math.min(end, totalSize - 1));
  return { start, end };
}

function makeSlugId(prefix = "trk"): string {
  const rand = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  return `${prefix}_${Math.floor(Date.now() / 1000)}_${rand}`;
}

async function ensureSchema(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS tracks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        artist TEXT NOT NULL,
        duration INTEGER NOT NULL DEFAULT 0,
        file_size INTEGER NOT NULL DEFAULT 0,
        chunk_count INTEGER NOT NULL DEFAULT 1,
        chunk_size INTEGER NOT NULL DEFAULT 4194304,
        audio_mime TEXT NOT NULL DEFAULT 'audio/mp4',
        cover_mime TEXT NOT NULL DEFAULT 'image/jpeg',
        has_cover INTEGER NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT 'upload',
        category TEXT NOT NULL DEFAULT 'Uploaded',
        youtube_id TEXT,
        source_url TEXT,
        created_at INTEGER NOT NULL
      )`
    )
    .run();

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS requests (
        id TEXT PRIMARY KEY,
        youtube_id TEXT NOT NULL,
        title TEXT NOT NULL,
        channel TEXT NOT NULL,
        url TEXT NOT NULL,
        thumbnail_url TEXT NOT NULL,
        duration INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at INTEGER NOT NULL
      )`
    )
    .run();

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS playlists (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        track_ids TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`
    )
    .run();
}

function extractYoutubeDurationSec(text: string | undefined): number {
  if (!text) return 0;
  const parts = text.split(":").map((p) => parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function collectVideoRenderers(node: unknown, out: any[] = []): any[] {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const item of node) collectVideoRenderers(item, out);
    return out;
  }
  const obj = node as Record<string, unknown>;
  if (obj.videoRenderer && typeof obj.videoRenderer === "object") {
    out.push(obj.videoRenderer);
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === "object") collectVideoRenderers(val, out);
  }
  return out;
}

async function searchYouTubeFromWorker(query: string) {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en`;
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
    },
  });
  if (!res.ok) {
    throw new Error(`YouTube search returned HTTP ${res.status}`);
  }
  const html = await res.text();
  const marker = "var ytInitialData = ";
  const idx = html.indexOf(marker);
  if (idx === -1) {
    throw new Error("Could not parse YouTube search page.");
  }
  const start = idx + marker.length;
  const end = html.indexOf(";</script>", start);
  if (end === -1) {
    throw new Error("Could not locate YouTube search JSON.");
  }

  const data = JSON.parse(html.slice(start, end));
  const renderers = collectVideoRenderers(data);
  const seen = new Set<string>();
  const results = [];

  for (const vr of renderers) {
    const vid = vr?.videoId;
    if (!vid || seen.has(vid)) continue;
    seen.add(vid);

    const title =
      vr?.title?.runs?.map((r: any) => r.text).join("") ||
      vr?.title?.simpleText ||
      "Untitled";
    const channel =
      vr?.ownerText?.runs?.[0]?.text ||
      vr?.longBylineText?.runs?.[0]?.text ||
      "YouTube";
    const thumbs = vr?.thumbnail?.thumbnails || [];
    const thumbUrl =
      thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
    const duration = extractYoutubeDurationSec(vr?.lengthText?.simpleText);

    results.push({
      youtubeId: vid,
      title,
      channel,
      duration,
      thumbnailUrl: thumbUrl,
      url: `https://www.youtube.com/watch?v=${vid}`,
      viewCount: 0,
    });

    if (results.length >= 12) break;
  }

  return results;
}

function extractVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.hostname.includes("youtu.be")) {
      return u.pathname.replace(/^\//, "").slice(0, 11) || null;
    }
    const v = u.searchParams.get("v");
    if (v) return v.slice(0, 11);
    const shortsMatch = u.pathname.match(/\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
    if (shortsMatch?.[1]) return shortsMatch[1];
  } catch {
    // ignore
  }
  return null;
}

async function tryInnertubeAudio(videoId: string): Promise<{
  audioUrl: string;
  mimeType: string;
  title?: string;
  artist?: string;
  duration?: number;
} | null> {
  const clients = [
    {
      clientName: "IOS",
      clientVersion: "19.29.1",
      deviceMake: "Apple",
      deviceModel: "iPhone16,2",
      osName: "iPhone",
      osVersion: "17.5.1.21F90",
      ua: "com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)",
    },
    {
      clientName: "ANDROID_VR",
      clientVersion: "1.56.21",
      deviceMake: "Oculus",
      deviceModel: "Quest 3",
      osName: "Android",
      osVersion: "12L",
      androidSdkVersion: 32,
      ua: "com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip",
    },
  ];

  for (const cfg of clients) {
    try {
      const res = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
        method: "POST",
        signal: AbortSignal.timeout(4000),
        headers: {
          "Content-Type": "application/json",
          "User-Agent": cfg.ua,
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: cfg.clientName,
              clientVersion: cfg.clientVersion,
              deviceMake: cfg.deviceMake,
              deviceModel: cfg.deviceModel,
              osName: cfg.osName,
              osVersion: cfg.osVersion,
              androidSdkVersion: cfg.androidSdkVersion,
              hl: "en",
              gl: "US",
            },
          },
          videoId,
          contentCheckOk: true,
          racyCheckOk: true,
        }),
      });
      if (!res.ok) continue;
      const data: any = await res.json();
      const formats: any[] = data?.streamingData?.adaptiveFormats || [];
      const mp4Audio =
        formats.find((f) => f.itag === 140 && f.url) ||
        formats.find((f) => typeof f.mimeType === "string" && f.mimeType.startsWith("audio/mp4") && f.url);
      if (mp4Audio?.url) {
        return {
          audioUrl: mp4Audio.url,
          mimeType: "audio/mp4",
          title: data?.videoDetails?.title,
          artist: data?.videoDetails?.author,
          duration: parseInt(data?.videoDetails?.lengthSeconds || "0", 10) || 0,
        };
      }
    } catch {
      // try next client
    }
  }
  return null;
}

async function tryPipedAudio(videoId: string): Promise<{
  audioUrl: string;
  mimeType: string;
  title?: string;
  artist?: string;
  duration?: number;
} | null> {
  const instances = [
    "https://pipedapi.kavin.rocks",
    "https://api.piped.private.coffee",
  ];
  const results = await Promise.allSettled(
    instances.map(async (base) => {
      const res = await fetch(`${base}/streams/${videoId}`, {
        signal: AbortSignal.timeout(4000),
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: any = await res.json();
      const streams: any[] = data?.audioStreams || [];
      const m4a =
        streams.find((s) => (s.format === "M4A" || s.mimeType?.includes("audio/mp4")) && s.url) ||
        streams.find((s) => s.url);
      if (!m4a?.url) throw new Error("No audio stream");
      return {
        audioUrl: m4a.url,
        mimeType: m4a.mimeType?.split(";")[0] || "audio/mp4",
        title: data?.title,
        artist: data?.uploader,
        duration: parseInt(String(data?.duration || 0), 10) || 0,
      };
    })
  );
  for (const r of results) {
    if (r.status === "fulfilled") return r.value;
  }
  return null;
}

function buildFallbackSvgCover(title: string, artist: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").slice(0, 42);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="405" viewBox="0 0 720 405">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#18181b"/>
      <stop offset="100%" stop-color="#09090b"/>
    </linearGradient>
  </defs>
  <rect width="720" height="405" fill="url(#g)"/>
  <rect x="48" y="48" width="96" height="64" rx="16" fill="#dc2626"/>
  <polygon points="88,65 88,95 114,80" fill="#ffffff"/>
  <text x="48" y="185" fill="#f4f4f5" font-family="system-ui,sans-serif" font-size="30" font-weight="700">${esc(title || "Offline Audio")}</text>
  <text x="48" y="230" fill="#a1a1aa" font-family="system-ui,sans-serif" font-size="22">${esc(artist || "YT Audio")}</text>
</svg>`;
}

function warmExtractor(env: Env, ctx: ExecutionContext): void {
  const base = (env.EXTRACTOR_URL || "").trim().replace(/\/+$/, "");
  if (!base) return;
  ctx.waitUntil(
    fetch(`${base}/health`, {
      signal: AbortSignal.timeout(8000),
    }).catch(() => {})
  );
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      // Health check
      if (path === "/api/health" && request.method === "GET") {
        await ensureSchema(env.yt_audio_db);
        const countRes = await env.yt_audio_db
          .prepare("SELECT COUNT(*) as cnt FROM tracks")
          .first<{ cnt: number }>();
        return jsonResponse({
          ok: true,
          runtime: "cloudflare-worker",
          ffmpeg: true,
          yt_dlp: Boolean((env.EXTRACTOR_URL || "").trim()),
          extractorConfigured: Boolean((env.EXTRACTOR_URL || "").trim()),
          trackCount: countRes?.cnt ?? 0,
        });
      }

      // List library
      if (path === "/api/library" && request.method === "GET") {
        await ensureSchema(env.yt_audio_db);
        const { results } = await env.yt_audio_db
          .prepare("SELECT * FROM tracks ORDER BY created_at DESC")
          .all<TrackRow>();
        const tracks = (results || []).map(rowToApiTrack);
        return jsonResponse({ tracks, count: tracks.length });
      }

      // Delete track
      const deleteMatch = path.match(/^\/api\/library\/([a-zA-Z0-9_-]+)$/);
      if (deleteMatch && request.method === "DELETE") {
        await ensureSchema(env.yt_audio_db);
        const tid = deleteMatch[1];
        const row = await env.yt_audio_db
          .prepare("SELECT * FROM tracks WHERE id = ?")
          .bind(tid)
          .first<TrackRow>();
        if (!row) {
          return jsonResponse({ detail: "Track not found" }, 404);
        }

        const kvDeletes: Promise<void>[] = [];
        for (let i = 0; i < row.chunk_count; i++) {
          kvDeletes.push(env.YT_AUDIO_KV.delete(`media:${tid}:chunk:${i}`));
        }
        kvDeletes.push(env.YT_AUDIO_KV.delete(`media:${tid}:cover`));
        await Promise.all(kvDeletes);

        await env.yt_audio_db.prepare("DELETE FROM tracks WHERE id = ?").bind(tid).run();
        return jsonResponse({ deleted: tid });
      }

      // HLS segment upload for large tracks (instant seeking on iOS Safari)
      if (path === "/api/upload-hls-segment" && request.method === "POST") {
        const form = await request.formData();
        const trackId = String(form.get("trackId") || "").replace(/[^a-zA-Z0-9_-]/g, "");
        const name = String(form.get("name") || "").replace(/[^a-zA-Z0-9_.-]/g, "");
        const file = form.get("file");
        if (!trackId || !name || !file || typeof file === "string") {
          return jsonResponse({ detail: "trackId, name, and file are required" }, 400);
        }
        const buf = await (file as File).arrayBuffer();
        const contentType = name.endsWith(".m3u8")
          ? "application/vnd.apple.mpegurl"
          : "video/mp2t";
        if (env.SUPABASE_URL && env.SUPABASE_SECRET_KEY) {
          await supabasePut(env, `${trackId}/${name}`, buf, contentType);
        } else {
          await env.YT_AUDIO_KV.put(`media:${trackId}:hls:${name}`, buf);
        }
        return jsonResponse({ ok: true, trackId, name, size: buf.byteLength });
      }

      // Chunked upload for large files (>10 MiB) to stay well under 128 MB Worker RAM
      if (path === "/api/upload-chunk" && request.method === "POST") {
        const form = await request.formData();
        const trackId = String(form.get("trackId") || "").replace(/[^a-zA-Z0-9_-]/g, "");
        const chunkIndex = parseInt(String(form.get("chunkIndex") || "-1"), 10);
        const chunk = form.get("chunk");
        if (!trackId || chunkIndex < 0 || !chunk || typeof chunk === "string") {
          return jsonResponse({ detail: "trackId, chunkIndex, and chunk are required" }, 400);
        }
        const buf = await (chunk as File).arrayBuffer();
        await env.YT_AUDIO_KV.put(`media:${trackId}:chunk:${chunkIndex}`, buf);
        return jsonResponse({ ok: true, trackId, chunkIndex, size: buf.byteLength });
      }

      if (path === "/api/upload-complete" && request.method === "POST") {
        await ensureSchema(env.yt_audio_db);
        const form = await request.formData();
        const trackId = String(form.get("trackId") || "").replace(/[^a-zA-Z0-9_-]/g, "");
        const title = String(form.get("title") || "").trim() || "Uploaded Track";
        const artist = String(form.get("artist") || "").trim() || "My Uploads";
        const duration = parseInt(String(form.get("duration") || "0"), 10) || 0;
        const fileSize = parseInt(String(form.get("fileSize") || "0"), 10) || 0;
        const chunkCount = parseInt(String(form.get("chunkCount") || "0"), 10) || 0;
        const source = String(form.get("source") || "upload") === "youtube" ? "youtube" : "upload";
        const youtubeId = String(form.get("youtubeId") || "").trim() || null;
        const sourceUrl = String(form.get("sourceUrl") || "").trim() || null;
        const audioMime = String(form.get("audioMime") || "audio/mp4");

        if (!trackId || fileSize <= 0 || chunkCount <= 0) {
          return jsonResponse({ detail: "trackId, fileSize, and chunkCount are required" }, 400);
        }

        let hasCover = 0;
        let coverMime = "image/jpeg";
        const coverField = form.get("cover");
        if (coverField && typeof coverField !== "string") {
          const coverFile = coverField as File;
          const coverBytes = await coverFile.arrayBuffer();
          if (coverBytes.byteLength > 0) {
            coverMime = coverFile.type || "image/jpeg";
            hasCover = 1;
            if (env.SUPABASE_URL && env.SUPABASE_SECRET_KEY) {
              await supabasePut(env, `${trackId}/cover.jpg`, coverBytes, coverMime);
            } else {
              await env.YT_AUDIO_KV.put(`media:${trackId}:cover`, coverBytes);
            }
          }
        }

        const row: TrackRow = {
          id: trackId,
          title,
          artist,
          duration,
          file_size: fileSize,
          chunk_count: chunkCount,
          chunk_size: CHUNK_SIZE,
          audio_mime: audioMime,
          cover_mime: coverMime,
          has_cover: hasCover,
          source,
          category: source === "youtube" ? "YouTube" : "Uploaded",
          youtube_id: youtubeId,
          source_url: sourceUrl,
          created_at: Date.now(),
        };

        await env.yt_audio_db
          .prepare(
            `INSERT OR REPLACE INTO tracks
              (id, title, artist, duration, file_size, chunk_count, chunk_size, audio_mime, cover_mime, has_cover, source, category, youtube_id, source_url, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            row.id,
            row.title,
            row.artist,
            row.duration,
            row.file_size,
            row.chunk_count,
            row.chunk_size,
            row.audio_mime,
            row.cover_mime,
            row.has_cover,
            row.source,
            row.category,
            row.youtube_id,
            row.source_url,
            row.created_at
          )
          .run();

        return jsonResponse({ track: rowToApiTrack(row) });
      }

      // Upload audio (+ optional cover) to KV + D1
      if (path === "/api/upload" && request.method === "POST") {
        await ensureSchema(env.yt_audio_db);
        const form = await request.formData();
        const file = form.get("file");
        if (!file || typeof file === "string") {
          return jsonResponse({ detail: "Audio file is required" }, 400);
        }

        const titleRaw = String(form.get("title") || "").trim();
        const artistRaw = String(form.get("artist") || "").trim() || "My Uploads";
        const durationRaw = parseInt(String(form.get("duration") || "0"), 10) || 0;
        const sourceRaw = String(form.get("source") || "upload") === "youtube" ? "youtube" : "upload";
        const youtubeId = String(form.get("youtubeId") || "").trim() || null;
        const sourceUrl = String(form.get("sourceUrl") || "").trim() || null;

        const fileObj = file as File;
        const title = titleRaw || fileObj.name.replace(/\.[^.]+$/, "") || "Uploaded Track";
        const trackId = youtubeId ? `yt_${youtubeId.replace(/[^a-zA-Z0-9_-]/g, "")}` : makeSlugId("upl");

        const bytes = new Uint8Array(await fileObj.arrayBuffer());
        if (bytes.byteLength === 0) {
          return jsonResponse({ detail: "Uploaded file is empty" }, 400);
        }

        const audioMime = fileObj.type || (fileObj.name.toLowerCase().endsWith(".mp3") ? "audio/mpeg" : "audio/mp4");
        const chunkCount = Math.ceil(bytes.byteLength / CHUNK_SIZE);
        let hasCover = 0;
        let coverMime = "image/jpeg";
        const coverField = form.get("cover");

        if (env.SUPABASE_URL && env.SUPABASE_SECRET_KEY) {
          await supabasePut(env, `${trackId}/audio.m4a`, bytes.buffer as ArrayBuffer, audioMime);
          if (coverField && typeof coverField !== "string") {
            const coverFile = coverField as File;
            const coverBytes = await coverFile.arrayBuffer();
            if (coverBytes.byteLength > 0) {
              coverMime = coverFile.type || "image/jpeg";
              hasCover = 1;
              await supabasePut(env, `${trackId}/cover.jpg`, coverBytes, coverMime);
            }
          }
        } else {
          const kvWrites: Promise<void>[] = [];
          for (let i = 0; i < chunkCount; i++) {
            const slice = bytes.subarray(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
            kvWrites.push(env.YT_AUDIO_KV.put(`media:${trackId}:chunk:${i}`, slice));
          }
          if (coverField && typeof coverField !== "string") {
            const coverFile = coverField as File;
            const coverBytes = await coverFile.arrayBuffer();
            if (coverBytes.byteLength > 0) {
              coverMime = coverFile.type || "image/jpeg";
              hasCover = 1;
              kvWrites.push(env.YT_AUDIO_KV.put(`media:${trackId}:cover`, coverBytes));
            }
          }
          await Promise.all(kvWrites);
        }
        const createdAt = Date.now();
        const category = sourceRaw === "youtube" ? "YouTube" : "Uploaded";

        const row: TrackRow = {
          id: trackId,
          title,
          artist: artistRaw,
          duration: durationRaw,
          file_size: bytes.byteLength,
          chunk_count: chunkCount,
          chunk_size: CHUNK_SIZE,
          audio_mime: audioMime,
          cover_mime: coverMime,
          has_cover: hasCover,
          source: sourceRaw,
          category,
          youtube_id: youtubeId,
          source_url: sourceUrl,
          created_at: createdAt,
        };

        await env.yt_audio_db
          .prepare(
            `INSERT OR REPLACE INTO tracks
              (id, title, artist, duration, file_size, chunk_count, chunk_size, audio_mime, cover_mime, has_cover, source, category, youtube_id, source_url, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            row.id,
            row.title,
            row.artist,
            row.duration,
            row.file_size,
            row.chunk_count,
            row.chunk_size,
            row.audio_mime,
            row.cover_mime,
            row.has_cover,
            row.source,
            row.category,
            row.youtube_id,
            row.source_url,
            row.created_at
          )
          .run();

        return jsonResponse({ track: rowToApiTrack(row) });
      }

      // Online YouTube Search
      if (path === "/api/search" && request.method === "GET") {
        const q = (url.searchParams.get("q") || "").trim();
        if (!q) {
          return jsonResponse({ detail: "Query parameter q is required" }, 400);
        }
        // Silently wake sleeping free micro-extractor while user views results
        warmExtractor(env, ctx);
        const results = await searchYouTubeFromWorker(q);
        return jsonResponse({ results });
      }

      // Song Requests Queue (Phone -> Admin -> Laptop Sync)
      if (path === "/api/requests" && request.method === "GET") {
        await ensureSchema(env.yt_audio_db);
        const statusFilter = (url.searchParams.get("status") || "").trim();
        const stmt = statusFilter
          ? env.yt_audio_db
              .prepare("SELECT * FROM requests WHERE status = ? ORDER BY created_at DESC")
              .bind(statusFilter)
          : env.yt_audio_db.prepare("SELECT * FROM requests ORDER BY created_at DESC");
        const { results } = await stmt.all();
        return jsonResponse({ requests: results || [] });
      }

      if (path === "/api/requests" && request.method === "POST") {
        await ensureSchema(env.yt_audio_db);
        const body: any = await request.json().catch(() => ({}));
        const youtubeId = String(body?.youtubeId || "").trim();
        const title = String(body?.title || "").trim();
        const reqUrl = String(body?.url || "").trim();
        if (!youtubeId || !title || !reqUrl) {
          return jsonResponse({ detail: "youtubeId, title, and url are required" }, 400);
        }
        const id = `req_${youtubeId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
        const channel = String(body?.channel || "YouTube").trim();
        const thumbnailUrl =
          String(body?.thumbnailUrl || "").trim() ||
          `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
        const duration = parseInt(String(body?.duration || "0"), 10) || 0;
        const createdAt = Date.now();

        await env.yt_audio_db
          .prepare(
            `INSERT OR REPLACE INTO requests (id, youtube_id, title, channel, url, thumbnail_url, duration, status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
          )
          .bind(id, youtubeId, title, channel, reqUrl, thumbnailUrl, duration, createdAt)
          .run();

        return jsonResponse({
          request: {
            id,
            youtube_id: youtubeId,
            title,
            channel,
            url: reqUrl,
            thumbnail_url: thumbnailUrl,
            duration,
            status: "pending",
            created_at: createdAt,
          },
        });
      }

      if (path === "/api/requests/approve-all" && request.method === "POST") {
        if (!isAdminAuthorized(request, env)) {
          return jsonResponse({ detail: "Invalid or missing Admin PIN" }, 401);
        }
        await ensureSchema(env.yt_audio_db);
        const res = await env.yt_audio_db
          .prepare("UPDATE requests SET status = 'approved' WHERE status = 'pending'")
          .run();
        return jsonResponse({ updated: res.meta?.changes ?? 0 });
      }

      const reqStatusMatch = path.match(/^\/api\/requests\/([a-zA-Z0-9_-]+)\/status$/);
      if (reqStatusMatch && request.method === "POST") {
        if (!isAdminAuthorized(request, env)) {
          return jsonResponse({ detail: "Invalid or missing Admin PIN" }, 401);
        }
        await ensureSchema(env.yt_audio_db);
        const reqId = reqStatusMatch[1];
        const body: any = await request.json().catch(() => ({}));
        const nextStatus = String(body?.status || "").trim();
        if (!["pending", "approved", "done", "rejected"].includes(nextStatus)) {
          return jsonResponse({ detail: "Invalid status" }, 400);
        }
        await env.yt_audio_db
          .prepare("UPDATE requests SET status = ? WHERE id = ?")
          .bind(nextStatus, reqId)
          .run();
        return jsonResponse({ id: reqId, status: nextStatus });
      }

      const reqDeleteMatch = path.match(/^\/api\/requests\/([a-zA-Z0-9_-]+)$/);
      if (reqDeleteMatch && request.method === "DELETE") {
        if (!isAdminAuthorized(request, env)) {
          return jsonResponse({ detail: "Invalid or missing Admin PIN" }, 401);
        }
        await ensureSchema(env.yt_audio_db);
        const reqId = reqDeleteMatch[1];
        await env.yt_audio_db.prepare("DELETE FROM requests WHERE id = ?").bind(reqId).run();
        return jsonResponse({ deleted: reqId });
      }

      // Shared Admin Playlists (cached to all users)
      if (path === "/api/playlists" && request.method === "GET") {
        await ensureSchema(env.yt_audio_db);
        const { results } = await env.yt_audio_db
          .prepare("SELECT * FROM playlists ORDER BY updated_at DESC")
          .all<any>();
        const playlists = (results || []).map((r) => ({
          id: r.id,
          name: r.name,
          trackIds: (() => {
            try {
              const parsed = JSON.parse(r.track_ids || "[]");
              return Array.isArray(parsed) ? parsed : [];
            } catch {
              return [];
            }
          })(),
          createdAt: r.created_at,
          updatedAt: r.updated_at,
          shared: true,
        }));
        return jsonResponse({ playlists });
      }

      if (path === "/api/playlists" && request.method === "POST") {
        if (!isAdminAuthorized(request, env)) {
          return jsonResponse({ detail: "Invalid or missing Admin PIN" }, 401);
        }
        await ensureSchema(env.yt_audio_db);
        const body: any = await request.json().catch(() => ({}));
        const id = String(body?.id || makeSlugId("pl")).replace(/[^a-zA-Z0-9_-]/g, "");
        const name = String(body?.name || "").trim() || "Shared Playlist";
        const trackIds = Array.isArray(body?.trackIds) ? body.trackIds.map(String) : [];
        const now = Date.now();
        const createdAt = parseInt(String(body?.createdAt || now), 10) || now;

        await env.yt_audio_db
          .prepare(
            `INSERT OR REPLACE INTO playlists (id, name, track_ids, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?)`
          )
          .bind(id, name, JSON.stringify(trackIds), createdAt, now)
          .run();

        return jsonResponse({
          playlist: { id, name, trackIds, createdAt, updatedAt: now, shared: true },
        });
      }

      const plDeleteMatch = path.match(/^\/api\/playlists\/([a-zA-Z0-9_-]+)$/);
      if (plDeleteMatch && request.method === "DELETE") {
        if (!isAdminAuthorized(request, env)) {
          return jsonResponse({ detail: "Invalid or missing Admin PIN" }, 401);
        }
        await ensureSchema(env.yt_audio_db);
        const plId = plDeleteMatch[1];
        await env.yt_audio_db.prepare("DELETE FROM playlists WHERE id = ?").bind(plId).run();
        return jsonResponse({ deleted: plId });
      }

      // YouTube URL fetch: prefer external yt-dlp micro-extractor -> Cloudflare KV/D1, fallback to Innertube/Piped
      if (path === "/api/fetch" && request.method === "POST") {
        await ensureSchema(env.yt_audio_db);
        const body: any = await request.json().catch(() => ({}));
        const ytUrl = String(body?.url || "").trim();
        const videoId = extractVideoId(ytUrl);
        if (!videoId) {
          return jsonResponse({ detail: "Invalid YouTube URL" }, 400);
        }

        const extractorBase = (env.EXTRACTOR_URL || "").trim().replace(/\/+$/, "");
        if (extractorBase) {
          const extRes = await fetch(`${extractorBase}/extract`, {
            method: "POST",
            signal: AbortSignal.timeout(58000),
            headers: {
              "Content-Type": "application/json",
              "X-Extractor-Secret": (env.EXTRACTOR_SECRET || "").trim(),
            },
            body: JSON.stringify({
              url: ytUrl,
              title: body?.title || undefined,
              artist: body?.artist || undefined,
              uploadTarget: `${url.origin}/api/upload`,
            }),
          });
          const extData: any = await extRes.json().catch(() => ({}));
          if (!extRes.ok) {
            return jsonResponse(
              { detail: extData?.detail || `Extractor failed with HTTP ${extRes.status}` },
              extRes.status >= 400 ? extRes.status : 502
            );
          }
          return jsonResponse(extData);
        }

        const extracted = (await tryInnertubeAudio(videoId)) || (await tryPipedAudio(videoId));
        if (!extracted) {
          return jsonResponse(
            {
              detail:
                "YouTube blocked direct cloud extraction for this video from Cloudflare's edge IP. Run .\\push_yt.bat \"" +
                ytUrl +
                "\" once from your laptop, or use Upload with a local audio/video file.",
            },
            502
          );
        }

        const audioRes = await fetch(extracted.audioUrl, {
          headers: {
            "User-Agent":
              "com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)",
          },
        });
        if (!audioRes.ok) {
          return jsonResponse(
            {
              detail: `YouTube stream download returned HTTP ${audioRes.status}. Use .\\push_yt.bat "${ytUrl}" from your laptop once to save it permanently.`,
            },
            502
          );
        }

        const bytes = new Uint8Array(await audioRes.arrayBuffer());
        if (bytes.byteLength === 0) {
          return jsonResponse({ detail: "Downloaded audio stream was empty." }, 502);
        }

        const trackId = `yt_${videoId}`;
        const chunkCount = Math.ceil(bytes.byteLength / CHUNK_SIZE);
        const kvWrites: Promise<void>[] = [];
        for (let i = 0; i < chunkCount; i++) {
          const slice = bytes.subarray(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
          kvWrites.push(env.YT_AUDIO_KV.put(`media:${trackId}:chunk:${i}`, slice));
        }

        // Fetch YouTube thumbnail
        let hasCover = 0;
        let coverMime = "image/jpeg";
        try {
          const thumbRes = await fetch(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`);
          if (thumbRes.ok) {
            const coverBytes = await thumbRes.arrayBuffer();
            if (coverBytes.byteLength > 0) {
              hasCover = 1;
              coverMime = thumbRes.headers.get("Content-Type") || "image/jpeg";
              kvWrites.push(env.YT_AUDIO_KV.put(`media:${trackId}:cover`, coverBytes));
            }
          }
        } catch {
          // fallback SVG cover will be served
        }

        await Promise.all(kvWrites);

        const title = String(body?.title || "").trim() || extracted.title || "YouTube Audio";
        const artist = String(body?.artist || "").trim() || extracted.artist || "YouTube";
        const duration = extracted.duration || 0;
        const createdAt = Date.now();

        const row: TrackRow = {
          id: trackId,
          title,
          artist,
          duration,
          file_size: bytes.byteLength,
          chunk_count: chunkCount,
          chunk_size: CHUNK_SIZE,
          audio_mime: extracted.mimeType || "audio/mp4",
          cover_mime: coverMime,
          has_cover: hasCover,
          source: "youtube",
          category: "YouTube",
          youtube_id: videoId,
          source_url: ytUrl,
          created_at: createdAt,
        };

        await env.yt_audio_db
          .prepare(
            `INSERT OR REPLACE INTO tracks
              (id, title, artist, duration, file_size, chunk_count, chunk_size, audio_mime, cover_mime, has_cover, source, category, youtube_id, source_url, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            row.id,
            row.title,
            row.artist,
            row.duration,
            row.file_size,
            row.chunk_count,
            row.chunk_size,
            row.audio_mime,
            row.cover_mime,
            row.has_cover,
            row.source,
            row.category,
            row.youtube_id,
            row.source_url,
            row.created_at
          )
          .run();

        return jsonResponse({ track: rowToApiTrack(row) });
      }

      // Serve HLS playlist & segments (KV first for legacy tracks, then Supabase Storage)
      const hlsMatch = path.match(/^\/media\/([a-zA-Z0-9_-]+)\/(index\.m3u8|seg_\d+\.ts)$/);
      if (hlsMatch && (request.method === "GET" || request.method === "HEAD")) {
        const tid = hlsMatch[1];
        const fileName = hlsMatch[2];
        let buf = await env.YT_AUDIO_KV.get(`media:${tid}:hls:${fileName}`, "arrayBuffer");
        if (!buf && env.SUPABASE_URL) {
          buf = await supabaseGet(env, `${tid}/${fileName}`);
        }
        if (!buf) {
          return new Response("HLS asset not found", { status: 404, headers: CORS_HEADERS });
        }
        const contentType = fileName.endsWith(".m3u8")
          ? "application/vnd.apple.mpegurl"
          : "video/mp2t";
        return new Response(request.method === "HEAD" ? null : buf, {
          status: 200,
          headers: {
            "Content-Type": contentType,
            "Content-Length": String(buf.byteLength),
            "Cache-Control": "public, max-age=31536000, immutable",
            ...CORS_HEADERS,
          },
        });
      }

      // Stream audio with RFC 7233 HTTP 206 Partial Content support from KV chunks
      const audioMatch = path.match(/^\/media\/([a-zA-Z0-9_-]+)\/audio\.m4a$/);
      if (audioMatch && (request.method === "GET" || request.method === "HEAD")) {
        await ensureSchema(env.yt_audio_db);
        const tid = audioMatch[1];
        const row = await env.yt_audio_db
          .prepare("SELECT * FROM tracks WHERE id = ?")
          .bind(tid)
          .first<TrackRow>();
        if (!row) {
          return new Response("Audio not found", { status: 404, headers: CORS_HEADERS });
        }

        const total = row.file_size;
        const rangeHeader = request.headers.get("Range");
        const range = parseRangeHeader(rangeHeader, total);

        const headers = new Headers({
          "Content-Type": row.audio_mime || "audio/mp4",
          "Accept-Ranges": "bytes",
          "Cache-Control": "public, max-age=31536000, immutable",
          ...CORS_HEADERS,
        });

        const start = range ? range.start : 0;
        const end = range ? range.end : total - 1;
        const contentLength = end - start + 1;
        headers.set("Content-Length", String(contentLength));

        const status = range ? 206 : 200;
        if (range) {
          headers.set("Content-Range", `bytes ${start}-${end}/${total}`);
        }

        if (request.method === "HEAD") {
          return new Response(null, { status, headers });
        }

        const chunkSize = row.chunk_size || CHUNK_SIZE;
        const firstChunk = Math.floor(start / chunkSize);
        const lastChunk = Math.floor(end / chunkSize);

        // Check if stored in KV (legacy) or Supabase Storage
        const firstKvCheck = await env.YT_AUDIO_KV.get(`media:${tid}:chunk:${firstChunk}`, "arrayBuffer");
        if (!firstKvCheck && env.SUPABASE_URL) {
          const base = env.SUPABASE_URL.trim().replace(/\/+$/, "");
          const key = (env.SUPABASE_SECRET_KEY || "").trim();
          const sbRes = await fetch(`${base}/storage/v1/object/yt-audio/${tid}/audio.m4a`, {
            headers: {
              ...(key ? { Authorization: `Bearer ${key}`, apikey: key } : {}),
              ...(rangeHeader ? { Range: rangeHeader } : {}),
            },
          });
          if (!sbRes.ok && sbRes.status !== 206) {
            return new Response("Audio not found", { status: 404, headers: CORS_HEADERS });
          }
          const sbHeaders = new Headers(sbRes.headers);
          Object.entries(CORS_HEADERS).forEach(([k, v]) => sbHeaders.set(k, v));
          sbHeaders.set("Accept-Ranges", "bytes");
          return new Response(sbRes.body, { status: sbRes.status, headers: sbHeaders });
        }

        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            try {
              for (let idx = firstChunk; idx <= lastChunk; idx++) {
                const buf =
                  idx === firstChunk
                    ? firstKvCheck
                    : await env.YT_AUDIO_KV.get(`media:${tid}:chunk:${idx}`, "arrayBuffer");
                if (!buf) {
                  controller.error(new Error(`Missing chunk ${idx}`));
                  return;
                }
                const chunkBytes = new Uint8Array(buf);
                const chunkGlobalStart = idx * chunkSize;
                const sliceStart = Math.max(0, start - chunkGlobalStart);
                const sliceEnd = Math.min(chunkBytes.byteLength, end - chunkGlobalStart + 1);
                controller.enqueue(chunkBytes.subarray(sliceStart, sliceEnd));
              }
              controller.close();
            } catch (err) {
              controller.error(err);
            }
          },
        });

        return new Response(stream, { status, headers });
      }

      // Serve cover image
      const coverMatch = path.match(/^\/media\/([a-zA-Z0-9_-]+)\/cover\.jpg$/);
      if (coverMatch && request.method === "GET") {
        await ensureSchema(env.yt_audio_db);
        const tid = coverMatch[1];
        const row = await env.yt_audio_db
          .prepare("SELECT title, artist, cover_mime, has_cover FROM tracks WHERE id = ?")
          .bind(tid)
          .first<TrackRow>();

        if (row?.has_cover) {
          let buf = await env.YT_AUDIO_KV.get(`media:${tid}:cover`, "arrayBuffer");
          if (!buf && env.SUPABASE_URL) {
            buf = await supabaseGet(env, `${tid}/cover.jpg`);
          }
          if (buf) {
            return new Response(buf, {
              status: 200,
              headers: {
                "Content-Type": row.cover_mime || "image/jpeg",
                "Cache-Control": "public, max-age=31536000, immutable",
                ...CORS_HEADERS,
              },
            });
          }
        }

        const svg = buildFallbackSvgCover(row?.title || "Offline Audio", row?.artist || "YT Audio");
        return new Response(svg, {
          status: 200,
          headers: {
            "Content-Type": "image/svg+xml; charset=utf-8",
            "Cache-Control": "public, max-age=86400",
            ...CORS_HEADERS,
          },
        });
      }

      // Fallback to static SPA assets
      return env.ASSETS.fetch(request);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Worker error";
      return jsonResponse({ detail: message }, 500);
    }
  },
};
