This file is a merged representation of the entire codebase, combined into a single document by Repomix.

# File Summary

## Purpose
This file contains a packed representation of the entire repository's contents.
It is designed to be easily consumable by AI systems for analysis, code review,
or other automated processes.

## File Format
The content is organized as follows:
1. This summary section
2. Repository information
3. Directory structure
4. Repository files (if enabled)
5. Multiple file entries, each consisting of:
  a. A header with the file path (## File: path/to/file)
  b. The full contents of the file in a code block

## Usage Guidelines
- This file should be treated as read-only. Any changes should be made to the
  original repository files, not this packed version.
- When processing this file, use the file path to distinguish
  between different files in the repository.
- Be aware that this file may contain sensitive information. Handle it with
  the same level of security as you would the original repository.

## Notes
- Some files may have been excluded based on .gitignore rules and Repomix's configuration
- Binary files are not included in this packed representation. Please refer to the Repository Structure section for a complete list of file paths, including binary files
- Files matching patterns in .gitignore are excluded
- Files matching default ignore patterns are excluded
- Files are sorted by Git change count (files with more changes are at the bottom)

# Directory Structure
```
backend/
  admin_sync.py
  generate_icons.py
  push_to_cloudflare.py
  requirements.txt
  server.py
  smoke_test.py
  verify_live_cf.py
extractor/
  app.py
  deploy_hf.py
  Dockerfile
  README.md
  requirements.txt
  smoke_test.py
frontend/
  public/
    icons/
      apple-touch-icon.png
      icon-192.png
      icon-512.png
    manifest.webmanifest
    sw.js
    vite.svg
    YoutubeClone.png
  src/
    assets/
      constlogo.png
      react.svg
    components/
      AddToPlaylistModal.tsx
      AdminRequestsView.tsx
      Button.tsx
      CategoryPills.tsx
      MiniPlayer.tsx
      MobileBottomNav.tsx
      NowPlayingModal.tsx
      OnlinePlayerModal.tsx
      OnlineSearchSection.tsx
      PlaylistsView.tsx
      TrackCard.tsx
      UploadModal.tsx
      VideoGridItem.tsx
    contexts/
      SidebarContext.tsx
    data/
      home.ts
      Sidebar.ts
    hooks/
      useYouTubeAudioPlayer.ts
    layouts/
      PageHeader.tsx
      Sidebar.tsx
    services/
      api.ts
      offlineLibrary.ts
      playlists.ts
    types/
      media.ts
    utils/
      browserMediaPrep.ts
      formatDuration.ts
      formatTimeAgo.ts
      fuzzySearch.ts
    App.tsx
    config.ts
    index.css
    main.tsx
    vite-env.d.ts
  .env.production
  .eslintrc.cjs
  .gitignore
  index.html
  package.json
  postcss.config.js
  README.md
  tailwind.config.js
  tsconfig.json
  tsconfig.node.json
  vite.config.ts
worker/
  src/
    index.ts
  schema.sql
.dockerignore
.gitignore
admin_sync.bat
admin_sync.bat - Shortcut.lnk
docker-compose.yml
Dockerfile
push_yt.bat
README.md
start.bat
wrangler.jsonc
```

# Files

## File: backend/admin_sync.py
```python
import os
import httpx

from backend.push_to_cloudflare import push_youtube_url

BASE = "https://yt.harjani.me"
ADMIN_PIN = os.getenv("ADMIN_PIN", "anjali2026").strip()


def main() -> None:
    res = httpx.get(f"{BASE}/api/requests", params={"status": "approved"}, timeout=30.0)
    res.raise_for_status()
    approved = res.json().get("requests", [])
    if not approved:
        print("No approved song requests waiting.")
        return

    print(f"Found {len(approved)} approved song(s). Syncing...")
    for req in approved:
        req_id = req["id"]
        title = req["title"]
        url = req["url"]
        print(f"-> Downloading & uploading: {title}")
        try:
            push_youtube_url(url)
            httpx.post(
                f"{BASE}/api/requests/{req_id}/status",
                headers={"X-Admin-Pin": ADMIN_PIN} if ADMIN_PIN else {},
                json={"status": "done"},
                timeout=30.0,
            ).raise_for_status()
            print(f"   Done: {title}")
        except Exception as exc:
            print(f"   Failed ({title}): {exc}")


if __name__ == "__main__":
    main()
```

## File: backend/generate_icons.py
```python
from pathlib import Path
from PIL import Image, ImageDraw

OUT_DIR = Path(__file__).resolve().parent.parent / "frontend" / "public" / "icons"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def make_icon(size: int, filename: str) -> None:
    img = Image.new("RGB", (size, size), (15, 15, 18))
    draw = ImageDraw.Draw(img)

    # Rounded red YouTube-style badge
    pad_x = int(size * 0.14)
    pad_y = int(size * 0.24)
    radius = int(size * 0.14)
    draw.rounded_rectangle(
        [pad_x, pad_y, size - pad_x, size - pad_y],
        radius=radius,
        fill=(220, 38, 38),
    )

    # Play triangle
    left = int(size * 0.42)
    right = int(size * 0.65)
    top = int(size * 0.37)
    bottom = int(size * 0.63)
    mid_y = size // 2
    draw.polygon([(left, top), (left, bottom), (right, mid_y)], fill=(255, 255, 255))

    img.save(OUT_DIR / filename, format="PNG")


if __name__ == "__main__":
    make_icon(180, "apple-touch-icon.png")
    make_icon(192, "icon-192.png")
    make_icon(512, "icon-512.png")
    print("Generated icons in", OUT_DIR)
```

## File: backend/requirements.txt
```
fastapi>=0.110.0
uvicorn[standard]>=0.29.0
python-multipart>=0.0.9
Pillow>=10.0.0
yt-dlp>=2024.1.1
httpx>=0.27.0
```

## File: backend/server.py
```python
from __future__ import annotations

import asyncio
import json
import os
import re
import shutil
import subprocess
import time
import uuid
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageDraw, ImageFont
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent
MEDIA_DIR = BASE_DIR / "media"
TMP_DIR = BASE_DIR / "tmp"
FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"

MEDIA_DIR.mkdir(parents=True, exist_ok=True)
TMP_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="iOS YouTube Audio Clone Backend", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Accept-Ranges", "Content-Range", "Content-Length"],
)


class FetchRequest(BaseModel):
    url: str
    title: Optional[str] = None
    artist: Optional[str] = None


def _slug_id(prefix: str = "trk") -> str:
    return f"{prefix}_{int(time.time())}_{uuid.uuid4().hex[:6]}"


def _safe_folder_id(raw: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]", "", raw)
    if not cleaned:
        raise HTTPException(status_code=400, detail="Invalid track id")
    return cleaned


def _run_cmd(cmd: list[str], timeout: int = 600) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
        check=False,
    )


def _probe_duration(file_path: Path) -> int:
    if not shutil.which("ffprobe"):
        return 0
    res = _run_cmd(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(file_path),
        ],
        timeout=30,
    )
    if res.returncode == 0:
        try:
            return max(0, int(round(float(res.stdout.strip()))))
        except ValueError:
            return 0
    return 0


def _normalize_cover_jpg(src_img: Path, dest_jpg: Path) -> bool:
    try:
        with Image.open(src_img) as img:
            rgb = img.convert("RGB")
            rgb.thumbnail((720, 720), Image.Resampling.LANCZOS)
            rgb.save(dest_jpg, format="JPEG", quality=88, optimize=True)
        return dest_jpg.exists() and dest_jpg.stat().st_size > 0
    except Exception:
        return False


def _generate_fallback_cover(dest_jpg: Path, title: str, artist: str) -> None:
    width, height = 720, 405
    img = Image.new("RGB", (width, height), (18, 18, 22))
    draw = ImageDraw.Draw(img)

    # Subtle gradient-like horizontal bands
    for y in range(height):
        shade = int(16 + (y / height) * 26)
        draw.line([(0, y), (width, y)], fill=(shade, shade, shade + 6))

    # Red YouTube-inspired accent pill
    draw.rounded_rectangle([48, 48, 158, 122], radius=20, fill=(220, 38, 38))
    draw.polygon([(92, 68), (92, 102), (122, 85)], fill=(255, 255, 255))

    font_title = ImageFont.load_default()
    safe_title = (title or "Offline Audio")[:44]
    safe_artist = (artist or "Local Library")[:44]

    draw.text((48, 175), safe_title, fill=(245, 245, 245), font=font_title)
    draw.text((48, 220), safe_artist, fill=(170, 170, 180), font=font_title)
    draw.text((48, 325), "iOS Audio Offline Mode", fill=(120, 120, 130), font=font_title)

    img.save(dest_jpg, format="JPEG", quality=88)


def _extract_cover_from_media(input_path: Path, dest_jpg: Path, title: str, artist: str) -> None:
    temp_cover = dest_jpg.with_suffix(".tmp.jpg")
    # 1) Try embedded cover art stream (common in MP3/M4A)
    res_art = _run_cmd(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(input_path),
            "-map",
            "0:v:0",
            "-frames:v",
            "1",
            "-q:v",
            "2",
            str(temp_cover),
        ],
        timeout=45,
    )
    if res_art.returncode == 0 and temp_cover.exists() and temp_cover.stat().st_size > 0:
        if _normalize_cover_jpg(temp_cover, dest_jpg):
            temp_cover.unlink(missing_ok=True)
            return
    temp_cover.unlink(missing_ok=True)

    # 2) Try grabbing a video frame at 3s, then fallback to 0s
    for seek_pos in ("00:00:03", "00:00:00"):
        res_frame = _run_cmd(
            [
                "ffmpeg",
                "-y",
                "-ss",
                seek_pos,
                "-i",
                str(input_path),
                "-frames:v",
                "1",
                "-q:v",
                "2",
                str(temp_cover),
            ],
            timeout=45,
        )
        if res_frame.returncode == 0 and temp_cover.exists() and temp_cover.stat().st_size > 0:
            if _normalize_cover_jpg(temp_cover, dest_jpg):
                temp_cover.unlink(missing_ok=True)
                return
        temp_cover.unlink(missing_ok=True)

    # 3) Generate a clean fallback cover JPEG
    _generate_fallback_cover(dest_jpg, title, artist)


def _track_response(meta: dict[str, Any]) -> dict[str, Any]:
    tid = meta["id"]
    return {
        **meta,
        "audioUrl": f"/media/{tid}/audio.m4a",
        "coverUrl": f"/media/{tid}/cover.jpg",
    }


def _read_all_tracks() -> list[dict[str, Any]]:
    tracks: list[dict[str, Any]] = []
    if not MEDIA_DIR.exists():
        return tracks
    for entry in MEDIA_DIR.iterdir():
        if not entry.is_dir():
            continue
        meta_file = entry / "meta.json"
        audio_file = entry / "audio.m4a"
        if not meta_file.exists() or not audio_file.exists():
            continue
        try:
            meta = json.loads(meta_file.read_text(encoding="utf-8"))
            if "id" not in meta:
                meta["id"] = entry.name
            tracks.append(_track_response(meta))
        except Exception:
            continue

    tracks.sort(key=lambda item: item.get("createdAt", 0), reverse=True)
    return tracks


def _process_upload_sync(
    src_media: Path,
    original_name: str,
    title: str,
    artist: str,
    custom_cover: Optional[Path],
) -> dict[str, Any]:
    track_id = _slug_id("upl")
    track_dir = MEDIA_DIR / track_id
    track_dir.mkdir(parents=True, exist_ok=True)

    audio_out = track_dir / "audio.m4a"
    cover_out = track_dir / "cover.jpg"

    clean_title = title.strip() or Path(original_name).stem or "Uploaded Track"
    clean_artist = artist.strip() or "My Uploads"

    res = _run_cmd(
        [
            "ffmpeg",
            "-y",
            "-i",
            str(src_media),
            "-vn",
            "-c:a",
            "aac",
            "-b:a",
            "128k",
            "-ar",
            "44100",
            "-ac",
            "2",
            "-movflags",
            "+faststart",
            str(audio_out),
        ],
        timeout=600,
    )

    if res.returncode != 0 or not audio_out.exists() or audio_out.stat().st_size == 0:
        shutil.rmtree(track_dir, ignore_errors=True)
        raise RuntimeError(f"ffmpeg conversion failed: {res.stderr[-400:]}")

    if custom_cover and custom_cover.exists():
        if not _normalize_cover_jpg(custom_cover, cover_out):
            _extract_cover_from_media(src_media, cover_out, clean_title, clean_artist)
    else:
        _extract_cover_from_media(src_media, cover_out, clean_title, clean_artist)

    duration = _probe_duration(audio_out)
    meta = {
        "id": track_id,
        "title": clean_title,
        "artist": clean_artist,
        "duration": duration,
        "source": "upload",
        "createdAt": int(time.time() * 1000),
        "fileSize": audio_out.stat().st_size,
        "category": "Uploaded",
    }
    (track_dir / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    return _track_response(meta)


def _process_youtube_fetch_sync(url: str, override_title: Optional[str], override_artist: Optional[str]) -> dict[str, Any]:
    yt_dlp_bin = shutil.which("yt-dlp")
    if not yt_dlp_bin:
        raise RuntimeError("yt-dlp is not installed on the server.")

    work_dir = TMP_DIR / f"fetch_{uuid.uuid4().hex[:8]}"
    work_dir.mkdir(parents=True, exist_ok=True)
    try:
        output_tpl = str(work_dir / "audio.%(ext)s")
        cmd = [
            yt_dlp_bin,
            "--no-playlist",
            "-f",
            "bestaudio[ext=m4a]/bestaudio",
            "--extract-audio",
            "--audio-format",
            "m4a",
            "--audio-quality",
            "128K",
            "--write-thumbnail",
            "--convert-thumbnails",
            "jpg",
            "--write-info-json",
            "--no-warnings",
            "-o",
            output_tpl,
            url,
        ]
        res = _run_cmd(cmd, timeout=600)
        if res.returncode != 0:
            raise RuntimeError(f"yt-dlp failed: {res.stderr[-400:] or res.stdout[-400:]}")

        m4a_candidates = list(work_dir.glob("*.m4a"))
        if not m4a_candidates:
            raise RuntimeError("yt-dlp did not produce an .m4a audio file.")
        src_audio = m4a_candidates[0]

        info: dict[str, Any] = {}
        info_candidates = list(work_dir.glob("*.info.json"))
        if info_candidates:
            try:
                info = json.loads(info_candidates[0].read_text(encoding="utf-8"))
            except Exception:
                info = {}

        yt_id = str(info.get("id") or uuid.uuid4().hex[:8])
        track_id = _safe_folder_id(f"yt_{yt_id}")
        track_dir = MEDIA_DIR / track_id
        track_dir.mkdir(parents=True, exist_ok=True)

        audio_out = track_dir / "audio.m4a"
        cover_out = track_dir / "cover.jpg"

        # Ensure +faststart moov atom at front for instant iOS seeking/streaming
        fast_res = _run_cmd(
            [
                "ffmpeg",
                "-y",
                "-i",
                str(src_audio),
                "-c:a",
                "copy",
                "-movflags",
                "+faststart",
                str(audio_out),
            ],
            timeout=120,
        )
        if fast_res.returncode != 0 or not audio_out.exists():
            shutil.copy2(src_audio, audio_out)

        title = (override_title or "").strip() or info.get("title") or "YouTube Audio"
        artist = (override_artist or "").strip() or info.get("uploader") or info.get("channel") or "YouTube"
        duration = int(round(float(info.get("duration") or 0))) or _probe_duration(audio_out)

        jpg_candidates = list(work_dir.glob("*.jpg")) + list(work_dir.glob("*.jpeg")) + list(work_dir.glob("*.webp")) + list(work_dir.glob("*.png"))
        cover_ready = False
        if jpg_candidates:
            cover_ready = _normalize_cover_jpg(jpg_candidates[0], cover_out)
        if not cover_ready:
            _generate_fallback_cover(cover_out, title, artist)

        meta = {
            "id": track_id,
            "youtubeId": info.get("id"),
            "title": title,
            "artist": artist,
            "duration": duration,
            "source": "youtube",
            "sourceUrl": url,
            "createdAt": int(time.time() * 1000),
            "fileSize": audio_out.stat().st_size,
            "category": "YouTube",
        }
        (track_dir / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
        return _track_response(meta)
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


def _search_youtube_sync(query: str, limit: int = 12) -> list[dict[str, Any]]:
    yt_dlp_bin = shutil.which("yt-dlp")
    if not yt_dlp_bin:
        raise RuntimeError("yt-dlp is not installed on the server.")

    res = _run_cmd(
        [
            yt_dlp_bin,
            "--dump-single-json",
            "--flat-playlist",
            "--no-warnings",
            f"ytsearch{limit}:{query}",
        ],
        timeout=45,
    )
    if res.returncode != 0:
        raise RuntimeError(f"YouTube search failed: {res.stderr[-300:]}")

    data = json.loads(res.stdout or "{}")
    entries = data.get("entries") or []
    results: list[dict[str, Any]] = []
    for entry in entries:
        vid = entry.get("id")
        if not vid:
            continue
        thumbs = entry.get("thumbnails") or []
        thumb_url = (
            thumbs[-1].get("url")
            if thumbs and isinstance(thumbs[-1], dict)
            else f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"
        )
        results.append(
            {
                "youtubeId": vid,
                "title": entry.get("title") or "Untitled",
                "channel": entry.get("channel") or entry.get("uploader") or "YouTube",
                "duration": int(round(float(entry.get("duration") or 0))),
                "thumbnailUrl": thumb_url,
                "url": entry.get("url") or f"https://www.youtube.com/watch?v={vid}",
                "viewCount": entry.get("view_count") or 0,
            }
        )
    return results


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "ok": True,
        "ffmpeg": bool(shutil.which("ffmpeg")),
        "yt_dlp": bool(shutil.which("yt-dlp")),
        "trackCount": len(_read_all_tracks()),
    }


@app.get("/api/library")
def get_library() -> dict[str, Any]:
    tracks = _read_all_tracks()
    return {"tracks": tracks, "count": len(tracks)}


@app.delete("/api/library/{track_id}")
def delete_track(track_id: str) -> dict[str, Any]:
    safe_id = _safe_folder_id(track_id)
    target_dir = MEDIA_DIR / safe_id
    if not target_dir.exists():
        raise HTTPException(status_code=404, detail="Track not found")
    shutil.rmtree(target_dir, ignore_errors=True)
    return {"deleted": safe_id}


@app.post("/api/upload")
async def upload_media(
    file: UploadFile = File(...),
    title: str = Form(""),
    artist: str = Form("My Uploads"),
    cover: Optional[UploadFile] = File(None),
) -> dict[str, Any]:
    if not shutil.which("ffmpeg"):
        raise HTTPException(status_code=500, detail="ffmpeg is required on the server.")

    suffix = Path(file.filename or "upload.mp4").suffix or ".mp4"
    tmp_media = TMP_DIR / f"upl_{uuid.uuid4().hex[:8]}{suffix}"
    tmp_cover: Optional[Path] = None

    try:
        with tmp_media.open("wb") as out:
            shutil.copyfileobj(file.file, out)

        if cover is not None and cover.filename:
            cover_suffix = Path(cover.filename).suffix or ".jpg"
            tmp_cover = TMP_DIR / f"cov_{uuid.uuid4().hex[:8]}{cover_suffix}"
            with tmp_cover.open("wb") as out_cov:
                shutil.copyfileobj(cover.file, out_cov)

        track = await asyncio.to_thread(
            _process_upload_sync,
            tmp_media,
            file.filename or "upload.mp4",
            title,
            artist,
            tmp_cover,
        )
        return {"track": track}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        tmp_media.unlink(missing_ok=True)
        if tmp_cover:
            tmp_cover.unlink(missing_ok=True)


@app.post("/api/fetch")
async def fetch_youtube(payload: FetchRequest) -> dict[str, Any]:
    url = payload.url.strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL is required")
    try:
        track = await asyncio.to_thread(
            _process_youtube_fetch_sync,
            url,
            payload.title,
            payload.artist,
        )
        return {"track": track}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/api/search")
async def search_youtube(q: str = Query(..., min_length=1)) -> dict[str, Any]:
    try:
        results = await asyncio.to_thread(_search_youtube_sync, q.strip(), 12)
        return {"results": results}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/media/{track_id}/audio.m4a")
def serve_audio(track_id: str) -> FileResponse:
    safe_id = _safe_folder_id(track_id)
    audio_path = MEDIA_DIR / safe_id / "audio.m4a"
    if not audio_path.exists():
        raise HTTPException(status_code=404, detail="Audio not found")
    return FileResponse(
        path=audio_path,
        media_type="audio/mp4",
        headers={
            "Accept-Ranges": "bytes",
            "Cache-Control": "public, max-age=31536000, immutable",
        },
    )


@app.get("/media/{track_id}/cover.jpg")
def serve_cover(track_id: str) -> FileResponse:
    safe_id = _safe_folder_id(track_id)
    cover_path = MEDIA_DIR / safe_id / "cover.jpg"
    if not cover_path.exists():
        raise HTTPException(status_code=404, detail="Cover not found")
    return FileResponse(
        path=cover_path,
        media_type="image/jpeg",
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa_fallback(full_path: str):
        if full_path.startswith("api/") or full_path.startswith("media/"):
            return JSONResponse({"detail": "Not found"}, status_code=404)
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.exists() and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
```

## File: backend/smoke_test.py
```python
import subprocess
import tempfile
from pathlib import Path

from fastapi.testclient import TestClient

from backend.server import app


def main() -> None:
    client = TestClient(app)

    health = client.get("/api/health")
    assert health.status_code == 200, health.text
    h = health.json()
    assert h["ok"] is True
    assert h["ffmpeg"] is True
    assert h["yt_dlp"] is True
    print("Health OK:", h)

    # Create a tiny synthetic 2s video+audio sample with ffmpeg and upload it
    with tempfile.TemporaryDirectory() as tmp:
        sample_mp4 = Path(tmp) / "sample_song.mp4"
        cmd = [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "color=c=darkred:s=320x180:d=2",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=440:duration=2",
            "-c:v",
            "libx264",
            "-c:a",
            "aac",
            "-shortest",
            str(sample_mp4),
        ]
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        assert res.returncode == 0, res.stderr

        with sample_mp4.open("rb") as fh:
            upl = client.post(
                "/api/upload",
                files={"file": ("sample_song.mp4", fh, "video/mp4")},
                data={"title": "Smoke Test Song", "artist": "Smoke Tester"},
            )
        assert upl.status_code == 200, upl.text
        track = upl.json()["track"]
        tid = track["id"]
        print("Uploaded track:", tid, track["audioUrl"], track["coverUrl"])

        try:
            lib = client.get("/api/library")
            assert lib.status_code == 200
            ids = [t["id"] for t in lib.json()["tracks"]]
            assert tid in ids

            # Test Range 206 support for iOS Safari audio
            audio_res = client.get(track["audioUrl"], headers={"Range": "bytes=0-1023"})
            assert audio_res.status_code == 206, f"Expected 206, got {audio_res.status_code}"
            assert "bytes 0-1023/" in audio_res.headers.get("content-range", "")
            print("Audio Range 206 OK:", audio_res.headers.get("content-range"))

            cover_res = client.get(track["coverUrl"])
            assert cover_res.status_code == 200
            assert cover_res.headers.get("content-type", "").startswith("image/jpeg")
            print("Cover JPEG OK:", len(cover_res.content), "bytes")
        finally:
            del_res = client.delete(f"/api/library/{tid}")
            assert del_res.status_code == 200
            print("Cleanup delete OK:", tid)

    # Verify built PWA shell routes served by FastAPI
    root_res = client.get("/")
    assert root_res.status_code == 200
    assert "apple-mobile-web-app-capable" in root_res.text

    manifest_res = client.get("/manifest.webmanifest")
    assert manifest_res.status_code == 200
    assert manifest_res.json()["display"] == "standalone"

    sw_res = client.get("/sw.js")
    assert sw_res.status_code == 200
    assert "createPartialResponse" in sw_res.text
    print("PWA static routes (/, /manifest.webmanifest, /sw.js) OK")


if __name__ == "__main__":
    main()
```

## File: backend/verify_live_cf.py
```python
import subprocess
import tempfile
from pathlib import Path
import httpx

BASE = "https://yt.harjani.me"


def main() -> None:
    with httpx.Client(base_url=BASE, timeout=30.0, follow_redirects=True) as client:
        h = client.get("/api/health")
        assert h.status_code == 200, f"health failed: {h.status_code} {h.text}"
        print("Live Health OK:", h.json())

        root = client.get("/")
        assert root.status_code == 200 and "apple-mobile-web-app-capable" in root.text
        sw = client.get("/sw.js")
        assert sw.status_code == 200 and "createPartialResponse" in sw.text
        man = client.get("/manifest.webmanifest")
        assert man.status_code == 200 and man.json()["display"] == "standalone"
        print("Live PWA shell (/, /sw.js, /manifest.webmanifest) OK")

        sr = client.get("/api/search", params={"q": "relaxing instrumental music"})
        print("Live Search status:", sr.status_code, "count:", len(sr.json().get("results", [])) if sr.status_code == 200 else sr.text[:200])

        with tempfile.TemporaryDirectory() as tmp:
            m4a = Path(tmp) / "test.m4a"
            jpg = Path(tmp) / "cover.jpg"
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-f",
                    "lavfi",
                    "-i",
                    "sine=frequency=440:duration=2",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "96k",
                    "-movflags",
                    "+faststart",
                    str(m4a),
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=True,
            )
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-f",
                    "lavfi",
                    "-i",
                    "color=c=darkred:s=320x180:d=1",
                    "-frames:v",
                    "1",
                    str(jpg),
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=True,
            )

            with m4a.open("rb") as af, jpg.open("rb") as cf:
                upl = client.post(
                    "/api/upload",
                    files={
                        "file": ("test.m4a", af, "audio/mp4"),
                        "cover": ("cover.jpg", cf, "image/jpeg"),
                    },
                    data={"title": "CF Live Smoke Test", "artist": "Smoke Tester", "duration": "2"},
                )
            assert upl.status_code == 200, f"upload failed: {upl.status_code} {upl.text}"
            track = upl.json()["track"]
            tid = track["id"]
            print("Live Upload OK:", tid)

            try:
                lib = client.get("/api/library")
                assert lib.status_code == 200
                ids = [t["id"] for t in lib.json()["tracks"]]
                assert tid in ids, "Uploaded track missing from /api/library"

                rng = client.get(track["audioUrl"], headers={"Range": "bytes=0-1023"})
                assert rng.status_code == 206, f"Expected 206, got {rng.status_code} {rng.text}"
                assert "bytes 0-1023/" in rng.headers.get("content-range", "")
                print("Live Range 206 OK:", rng.headers.get("content-range"))

                cov = client.get(track["coverUrl"])
                assert cov.status_code == 200 and cov.headers.get("content-type", "").startswith("image/jpeg")
                print("Live Cover OK:", len(cov.content), "bytes")
            finally:
                d = client.delete(f"/api/library/{tid}")
                assert d.status_code == 200
                print("Live Delete cleanup OK:", tid)


if __name__ == "__main__":
    main()
```

## File: extractor/app.py
```python
from __future__ import annotations

import asyncio
import base64
import json
import os
import shutil
import subprocess
import tempfile
import time
import uuid
from pathlib import Path
from typing import Any, Optional

import httpx
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, ImageDraw, ImageFont
from pydantic import BaseModel

app = FastAPI(title="YT Audio Micro-Extractor", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

EXTRACTOR_SECRET = os.getenv("EXTRACTOR_SECRET", "").strip()
DEFAULT_UPLOAD_TARGET = os.getenv("CLOUDFLARE_UPLOAD_URL", "https://yt.harjani.me/api/upload").strip()
MIN_REQUEST_INTERVAL_SEC = float(os.getenv("MIN_REQUEST_INTERVAL_SEC", "1.5"))

_rate_lock = asyncio.Lock()
_last_extract_ts = 0.0


class ExtractRequest(BaseModel):
    url: str
    title: Optional[str] = None
    artist: Optional[str] = None
    uploadTarget: Optional[str] = None


def _run_cmd(cmd: list[str], timeout: int = 300) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
        check=False,
    )


def _resolve_cookies_file(work_dir: Path) -> Optional[Path]:
    """Optional YouTube cookies from YT_COOKIES_TXT or YT_COOKIES_B64 env vars."""
    raw_txt = os.getenv("YT_COOKIES_TXT", "").strip()
    raw_b64 = os.getenv("YT_COOKIES_B64", "").strip()
    content = ""
    if raw_b64:
        try:
            content = base64.b64decode(raw_b64).decode("utf-8", errors="replace")
        except Exception:
            content = ""
    elif raw_txt:
        content = raw_txt

    if not content:
        return None
    cookies_path = work_dir / "cookies.txt"
    cookies_path.write_text(content, encoding="utf-8")
    return cookies_path


def _normalize_cover_jpg(src_img: Path, dest_jpg: Path) -> bool:
    try:
        with Image.open(src_img) as img:
            rgb = img.convert("RGB")
            rgb.thumbnail((720, 720), Image.Resampling.LANCZOS)
            rgb.save(dest_jpg, format="JPEG", quality=88, optimize=True)
        return dest_jpg.exists() and dest_jpg.stat().st_size > 0
    except Exception:
        return False


def _generate_fallback_cover(dest_jpg: Path, title: str, artist: str) -> None:
    width, height = 720, 405
    img = Image.new("RGB", (width, height), (18, 18, 22))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle([48, 48, 158, 122], radius=20, fill=(220, 38, 38))
    draw.polygon([(92, 68), (92, 102), (122, 85)], fill=(255, 255, 255))
    font = ImageFont.load_default()
    draw.text((48, 175), (title or "YouTube Audio")[:44], fill=(245, 245, 245), font=font)
    draw.text((48, 220), (artist or "YouTube")[:44], fill=(170, 170, 180), font=font)
    img.save(dest_jpg, format="JPEG", quality=88)


def _probe_duration(file_path: Path) -> int:
    if not shutil.which("ffprobe"):
        return 0
    res = _run_cmd(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(file_path),
        ],
        timeout=30,
    )
    if res.returncode == 0:
        try:
            return max(0, int(round(float(res.stdout.strip()))))
        except ValueError:
            return 0
    return 0


def _extract_and_upload_sync(
    url: str,
    override_title: Optional[str],
    override_artist: Optional[str],
    upload_target: str,
) -> dict[str, Any]:
    yt_dlp_bin = shutil.which("yt-dlp")
    ffmpeg_bin = shutil.which("ffmpeg")
    if not yt_dlp_bin or not ffmpeg_bin:
        raise RuntimeError("yt-dlp and ffmpeg must be installed in the extractor container.")

    with tempfile.TemporaryDirectory(prefix="yt_ext_") as tmp:
        work = Path(tmp)
        cookies_file = _resolve_cookies_file(work)

        # Rotate YouTube player clients & force IPv4 to minimize cloud IP bot flags
        client_profiles = [
            "youtube:player_client=android_vr,ios",
            "youtube:player_client=mweb,tv",
            "youtube:player_client=web",
        ]

        last_err = ""
        m4a_file: Optional[Path] = None

        for profile in client_profiles:
            for stale in work.glob("audio.*"):
                stale.unlink(missing_ok=True)

            cmd = [
                yt_dlp_bin,
                "--no-playlist",
                "--force-ipv4",
                "--sleep-requests",
                "1",
                "--extractor-args",
                profile,
                "-f",
                "bestaudio[ext=m4a]/bestaudio",
                "--extract-audio",
                "--audio-format",
                "m4a",
                "--audio-quality",
                "128K",
                "--write-thumbnail",
                "--convert-thumbnails",
                "jpg",
                "--write-info-json",
                "--no-warnings",
                "-o",
                str(work / "audio.%(ext)s"),
            ]
            if shutil.which("node"):
                cmd.extend(["--js-runtimes", "node"])
            if cookies_file:
                cmd.extend(["--cookies", str(cookies_file)])
            cmd.append(url)

            res = _run_cmd(cmd, timeout=300)
            candidate = next(work.glob("*.m4a"), None)
            if res.returncode == 0 and candidate and candidate.exists() and candidate.stat().st_size > 0:
                m4a_file = candidate
                break
            last_err = (res.stderr or res.stdout or "").strip()[-400:]

        if not m4a_file:
            raise RuntimeError(f"yt-dlp failed across all client profiles: {last_err}")

        fast_m4a = work / "audio_fast.m4a"
        fast_res = _run_cmd(
            [
                ffmpeg_bin,
                "-y",
                "-i",
                str(m4a_file),
                "-c:a",
                "copy",
                "-movflags",
                "+faststart",
                str(fast_m4a),
            ],
            timeout=120,
        )
        final_audio = fast_m4a if (fast_res.returncode == 0 and fast_m4a.exists()) else m4a_file

        info: dict[str, Any] = {}
        info_file = next(work.glob("*.info.json"), None)
        if info_file:
            try:
                info = json.loads(info_file.read_text(encoding="utf-8"))
            except Exception:
                info = {}

        yt_id = str(info.get("id") or uuid.uuid4().hex[:8])
        title = (override_title or "").strip() or info.get("title") or "YouTube Audio"
        artist = (override_artist or "").strip() or info.get("uploader") or info.get("channel") or "YouTube"
        duration = int(round(float(info.get("duration") or 0))) or _probe_duration(final_audio)

        cover_jpg = work / "cover.jpg"
        thumb = next(
            (p for ext in ("*.jpg", "*.jpeg", "*.webp", "*.png") for p in work.glob(ext)),
            None,
        )
        if not (thumb and _normalize_cover_jpg(thumb, cover_jpg)):
            _generate_fallback_cover(cover_jpg, title, artist)

        with final_audio.open("rb") as af, cover_jpg.open("rb") as cf:
            resp = httpx.post(
                upload_target,
                files={
                    "file": ("audio.m4a", af, "audio/mp4"),
                    "cover": ("cover.jpg", cf, "image/jpeg"),
                },
                data={
                    "title": title,
                    "artist": artist,
                    "duration": str(duration),
                    "source": "youtube",
                    "youtubeId": yt_id,
                    "sourceUrl": url,
                },
                timeout=120.0,
            )
            if resp.status_code >= 400:
                raise RuntimeError(f"Cloudflare upload failed ({resp.status_code}): {resp.text[:300]}")
            return resp.json()


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "ok": True,
        "yt_dlp": bool(shutil.which("yt-dlp")),
        "ffmpeg": bool(shutil.which("ffmpeg")),
        "node": bool(shutil.which("node")),
        "cookiesConfigured": bool(os.getenv("YT_COOKIES_TXT") or os.getenv("YT_COOKIES_B64")),
    }


@app.post("/extract")
async def extract_youtube(
    payload: ExtractRequest,
    x_extractor_secret: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    if EXTRACTOR_SECRET and x_extractor_secret != EXTRACTOR_SECRET:
        raise HTTPException(status_code=401, detail="Unauthorized extractor request")

    url = payload.url.strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL is required")

    upload_target = (payload.uploadTarget or DEFAULT_UPLOAD_TARGET).strip()

    # Gentle spacing between extraction jobs to avoid rate spikes on shared IPs
    global _last_extract_ts
    async with _rate_lock:
        elapsed = time.monotonic() - _last_extract_ts
        if elapsed < MIN_REQUEST_INTERVAL_SEC:
            await asyncio.sleep(MIN_REQUEST_INTERVAL_SEC - elapsed)
        try:
            result = await asyncio.to_thread(
                _extract_and_upload_sync,
                url,
                payload.title,
                payload.artist,
                upload_target,
            )
            return result
        except Exception as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        finally:
            _last_extract_ts = time.monotonic()
```

## File: extractor/deploy_hf.py
```python
import os
import secrets
from pathlib import Path
from huggingface_hub import HfApi

TOKEN = os.environ["HF_TOKEN"].strip()
SPACE_NAME = "yt-extractor"
EXTRACTOR_DIR = Path(__file__).resolve().parent


def main() -> None:
    api = HfApi(token=TOKEN)
    user = api.whoami()["name"]
    repo_id = f"{user}/{SPACE_NAME}"

    api.create_repo(
        repo_id=repo_id,
        repo_type="space",
        space_sdk="docker",
        private=False,
        exist_ok=True,
    )

    secret_val = secrets.token_urlsafe(18)
    api.add_space_secret(repo_id=repo_id, key="EXTRACTOR_SECRET", value=secret_val)

    for fname in ("Dockerfile", "app.py", "requirements.txt", "README.md"):
        fpath = EXTRACTOR_DIR / fname
        api.upload_file(
            path_or_fileobj=str(fpath),
            path_in_repo=fname,
            repo_id=repo_id,
            repo_type="space",
        )

    space_url = f"https://{user}-{SPACE_NAME}.hf.space".lower()
    print(f"SPACE_URL={space_url}")
    print(f"EXTRACTOR_SECRET={secret_val}")


if __name__ == "__main__":
    main()
```

## File: extractor/Dockerfile
```dockerfile
FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    nodejs \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt ./requirements.txt
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r requirements.txt

COPY app.py ./app.py

# Port 7860 works directly on Hugging Face Spaces; Render/Koyeb/Railway inject $PORT
ENV PORT=7860
EXPOSE 7860

CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT:-7860}"]
```

## File: extractor/README.md
```markdown
---
title: YT Audio Micro-Extractor
emoji: 🎵
colorFrom: red
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# YT Audio Micro-Extractor

Lightweight `yt-dlp` + `ffmpeg` extraction service that converts YouTube audio to iOS-native `.m4a` + `cover.jpg` and uploads them to `https://yt.harjani.me/api/upload`.

## Optional Environment Variables / Secrets
- `EXTRACTOR_SECRET`: Shared secret matched by `X-Extractor-Secret` from Cloudflare Worker.
- `CLOUDFLARE_UPLOAD_URL`: Defaults to `https://yt.harjani.me/api/upload`.
- `YT_COOKIES_TXT` or `YT_COOKIES_B64`: Optional YouTube cookies for bypassing datacenter bot checks if needed.
```

## File: extractor/requirements.txt
```
fastapi>=0.110.0
uvicorn[standard]>=0.29.0
httpx>=0.27.0
Pillow>=10.0.0
yt-dlp>=2026.1.1
```

## File: extractor/smoke_test.py
```python
import os
from fastapi.testclient import TestClient

os.environ["EXTRACTOR_SECRET"] = "test-secret-123"
from extractor.app import app


def main() -> None:
    client = TestClient(app)

    h = client.get("/health")
    assert h.status_code == 200, h.text
    data = h.json()
    assert data["ok"] is True
    assert data["yt_dlp"] is True
    assert data["ffmpeg"] is True
    print("Extractor /health OK:", data)

    unauth = client.post("/extract", json={"url": "https://www.youtube.com/watch?v=WKbwopSXLWU"})
    assert unauth.status_code == 401, f"Expected 401, got {unauth.status_code}"
    print("Extractor secret auth guard OK (401 on missing/wrong secret)")

    bad_req = client.post(
        "/extract",
        headers={"X-Extractor-Secret": "test-secret-123"},
        json={"url": ""},
    )
    assert bad_req.status_code == 400
    print("Extractor empty URL validation OK (400)")


if __name__ == "__main__":
    main()
```

## File: frontend/public/manifest.webmanifest
```
{
  "name": "YT Audio Offline",
  "short_name": "YT Audio",
  "description": "Low-power offline audio YouTube clone for iOS background playback",
  "start_url": "/",
  "scope": "/",
  "display": "standalone",
  "orientation": "portrait",
  "background_color": "#0f0f0f",
  "theme_color": "#0f0f0f",
  "icons": [
    {
      "src": "/icons/icon-192.png",
      "sizes": "192x192",
      "type": "image/png",
      "purpose": "any maskable"
    },
    {
      "src": "/icons/icon-512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "any maskable"
    }
  ]
}
```

## File: frontend/public/sw.js
```javascript
const SHELL_CACHE = 'yt-audio-shell-v1';
const COVER_CACHE = 'yt-cover-cache-v1';
const AUDIO_CACHE = 'pwa-audio-cache-v1';
const BACKEND_ORIGINS = new Set([self.location.origin, 'https://yt.harjani.me']);

const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

function parseRangeHeader(rangeHeader, totalSize) {
  if (!rangeHeader || totalSize <= 0) return null;
  const match = rangeHeader.trim().match(/^bytes=(\d*)-(\d*)$/);
  if (!match) return null;
  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return null;

  let start;
  let end;
  if (!startStr) {
    const suffixLength = parseInt(endStr, 10);
    if (isNaN(suffixLength) || suffixLength <= 0) return null;
    start = Math.max(0, totalSize - suffixLength);
    end = totalSize - 1;
  } else if (!endStr) {
    start = parseInt(startStr, 10);
    if (isNaN(start) || start < 0) return null;
    end = totalSize - 1;
  } else {
    start = parseInt(startStr, 10);
    end = parseInt(endStr, 10);
    if (isNaN(start) || isNaN(end) || start < 0) return null;
  }

  if (start >= totalSize) return null;
  start = Math.max(0, Math.min(start, totalSize - 1));
  end = Math.max(start, Math.min(end, totalSize - 1));
  return { start, end };
}

async function createPartialResponse(fullResponse, rangeHeader) {
  if (!rangeHeader) return fullResponse;
  const blob = await fullResponse.blob();
  const total = blob.size;
  const range = parseRangeHeader(rangeHeader, total);
  const contentType = fullResponse.headers.get('Content-Type') || blob.type || 'audio/mp4';

  const headers = new Headers(fullResponse.headers);
  headers.set('Content-Type', contentType);
  headers.set('Accept-Ranges', 'bytes');

  if (!range) {
    headers.set('Content-Length', String(total));
    return new Response(blob, { status: 200, statusText: 'OK', headers });
  }

  const chunk = blob.slice(range.start, range.end + 1);
  headers.set('Content-Range', `bytes ${range.start}-${range.end}/${total}`);
  headers.set('Content-Length', String(chunk.size));
  return new Response(chunk, { status: 206, statusText: 'Partial Content', headers });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== SHELL_CACHE && k !== COVER_CACHE && k !== AUDIO_CACHE)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (!BACKEND_ORIGINS.has(url.origin)) return;

  // Never cache API calls
  if (url.pathname.startsWith('/api/')) return;

  // Cached offline audio with iOS Safari 206 Partial Content support
  if (url.pathname.endsWith('/audio.m4a') || /\.(m4a|mp3|aac|wav)$/i.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(AUDIO_CACHE);
        const cached = (await cache.match(req.url)) || (await cache.match(url.pathname));
        if (cached) {
          return createPartialResponse(cached, req.headers.get('Range'));
        }
        return fetch(req);
      })()
    );
    return;
  }

  // Cover thumbnails: cache-first with network fallback
  if (url.pathname.endsWith('/cover.jpg')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(COVER_CACHE);
        const cached = (await cache.match(req.url)) || (await cache.match(url.pathname));
        if (cached) return cached;
        const res = await fetch(req);
        if (res.ok) {
          cache.put(req.url, res.clone()).catch(() => {});
        }
        return res;
      })()
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Navigation requests: network-first, fallback to cached index.html for offline launch
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(req);
          if (fresh.ok) {
            const cache = await caches.open(SHELL_CACHE);
            cache.put('/index.html', fresh.clone()).catch(() => {});
          }
          return fresh;
        } catch {
          const cache = await caches.open(SHELL_CACHE);
          return (await cache.match('/index.html')) || (await cache.match('/'));
        }
      })()
    );
    return;
  }

  // Static app assets (/assets/*, /icons/*): stale-while-revalidate
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone()).catch(() => {});
            return res;
          })
          .catch(() => null);
        return cached || (await networkPromise) || new Response('', { status: 504 });
      })()
    );
  }
});
```

## File: frontend/public/vite.svg
```xml
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" aria-hidden="true" role="img" class="iconify iconify--logos" width="31.88" height="32" preserveAspectRatio="xMidYMid meet" viewBox="0 0 256 257"><defs><linearGradient id="IconifyId1813088fe1fbc01fb466" x1="-.828%" x2="57.636%" y1="7.652%" y2="78.411%"><stop offset="0%" stop-color="#41D1FF"></stop><stop offset="100%" stop-color="#BD34FE"></stop></linearGradient><linearGradient id="IconifyId1813088fe1fbc01fb467" x1="43.376%" x2="50.316%" y1="2.242%" y2="89.03%"><stop offset="0%" stop-color="#FFEA83"></stop><stop offset="8.333%" stop-color="#FFDD35"></stop><stop offset="100%" stop-color="#FFA800"></stop></linearGradient></defs><path fill="url(#IconifyId1813088fe1fbc01fb466)" d="M255.153 37.938L134.897 252.976c-2.483 4.44-8.862 4.466-11.382.048L.875 37.958c-2.746-4.814 1.371-10.646 6.827-9.67l120.385 21.517a6.537 6.537 0 0 0 2.322-.004l117.867-21.483c5.438-.991 9.574 4.796 6.877 9.62Z"></path><path fill="url(#IconifyId1813088fe1fbc01fb467)" d="M185.432.063L96.44 17.501a3.268 3.268 0 0 0-2.634 3.014l-5.474 92.456a3.268 3.268 0 0 0 3.997 3.378l24.777-5.718c2.318-.535 4.413 1.507 3.936 3.838l-7.361 36.047c-.495 2.426 1.782 4.5 4.151 3.78l15.304-4.649c2.372-.72 4.652 1.36 4.15 3.788l-11.698 56.621c-.732 3.542 3.979 5.473 5.943 2.437l1.313-2.028l72.516-144.72c1.215-2.423-.88-5.186-3.54-4.672l-25.505 4.922c-2.396.462-4.435-1.77-3.759-4.114l16.646-57.705c.677-2.35-1.37-4.583-3.769-4.113Z"></path></svg>
```

## File: frontend/src/assets/react.svg
```xml
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" aria-hidden="true" role="img" class="iconify iconify--logos" width="35.93" height="32" preserveAspectRatio="xMidYMid meet" viewBox="0 0 256 228"><path fill="#00D8FF" d="M210.483 73.824a171.49 171.49 0 0 0-8.24-2.597c.465-1.9.893-3.777 1.273-5.621c6.238-30.281 2.16-54.676-11.769-62.708c-13.355-7.7-35.196.329-57.254 19.526a171.23 171.23 0 0 0-6.375 5.848a155.866 155.866 0 0 0-4.241-3.917C100.759 3.829 77.587-4.822 63.673 3.233C50.33 10.957 46.379 33.89 51.995 62.588a170.974 170.974 0 0 0 1.892 8.48c-3.28.932-6.445 1.924-9.474 2.98C17.309 83.498 0 98.307 0 113.668c0 15.865 18.582 31.778 46.812 41.427a145.52 145.52 0 0 0 6.921 2.165a167.467 167.467 0 0 0-2.01 9.138c-5.354 28.2-1.173 50.591 12.134 58.266c13.744 7.926 36.812-.22 59.273-19.855a145.567 145.567 0 0 0 5.342-4.923a168.064 168.064 0 0 0 6.92 6.314c21.758 18.722 43.246 26.282 56.54 18.586c13.731-7.949 18.194-32.003 12.4-61.268a145.016 145.016 0 0 0-1.535-6.842c1.62-.48 3.21-.974 4.76-1.488c29.348-9.723 48.443-25.443 48.443-41.52c0-15.417-17.868-30.326-45.517-39.844Zm-6.365 70.984c-1.4.463-2.836.91-4.3 1.345c-3.24-10.257-7.612-21.163-12.963-32.432c5.106-11 9.31-21.767 12.459-31.957c2.619.758 5.16 1.557 7.61 2.4c23.69 8.156 38.14 20.213 38.14 29.504c0 9.896-15.606 22.743-40.946 31.14Zm-10.514 20.834c2.562 12.94 2.927 24.64 1.23 33.787c-1.524 8.219-4.59 13.698-8.382 15.893c-8.067 4.67-25.32-1.4-43.927-17.412a156.726 156.726 0 0 1-6.437-5.87c7.214-7.889 14.423-17.06 21.459-27.246c12.376-1.098 24.068-2.894 34.671-5.345a134.17 134.17 0 0 1 1.386 6.193ZM87.276 214.515c-7.882 2.783-14.16 2.863-17.955.675c-8.075-4.657-11.432-22.636-6.853-46.752a156.923 156.923 0 0 1 1.869-8.499c10.486 2.32 22.093 3.988 34.498 4.994c7.084 9.967 14.501 19.128 21.976 27.15a134.668 134.668 0 0 1-4.877 4.492c-9.933 8.682-19.886 14.842-28.658 17.94ZM50.35 144.747c-12.483-4.267-22.792-9.812-29.858-15.863c-6.35-5.437-9.555-10.836-9.555-15.216c0-9.322 13.897-21.212 37.076-29.293c2.813-.98 5.757-1.905 8.812-2.773c3.204 10.42 7.406 21.315 12.477 32.332c-5.137 11.18-9.399 22.249-12.634 32.792a134.718 134.718 0 0 1-6.318-1.979Zm12.378-84.26c-4.811-24.587-1.616-43.134 6.425-47.789c8.564-4.958 27.502 2.111 47.463 19.835a144.318 144.318 0 0 1 3.841 3.545c-7.438 7.987-14.787 17.08-21.808 26.988c-12.04 1.116-23.565 2.908-34.161 5.309a160.342 160.342 0 0 1-1.76-7.887Zm110.427 27.268a347.8 347.8 0 0 0-7.785-12.803c8.168 1.033 15.994 2.404 23.343 4.08c-2.206 7.072-4.956 14.465-8.193 22.045a381.151 381.151 0 0 0-7.365-13.322Zm-45.032-43.861c5.044 5.465 10.096 11.566 15.065 18.186a322.04 322.04 0 0 0-30.257-.006c4.974-6.559 10.069-12.652 15.192-18.18ZM82.802 87.83a323.167 323.167 0 0 0-7.227 13.238c-3.184-7.553-5.909-14.98-8.134-22.152c7.304-1.634 15.093-2.97 23.209-3.984a321.524 321.524 0 0 0-7.848 12.897Zm8.081 65.352c-8.385-.936-16.291-2.203-23.593-3.793c2.26-7.3 5.045-14.885 8.298-22.6a321.187 321.187 0 0 0 7.257 13.246c2.594 4.48 5.28 8.868 8.038 13.147Zm37.542 31.03c-5.184-5.592-10.354-11.779-15.403-18.433c4.902.192 9.899.29 14.978.29c5.218 0 10.376-.117 15.453-.343c-4.985 6.774-10.018 12.97-15.028 18.486Zm52.198-57.817c3.422 7.8 6.306 15.345 8.596 22.52c-7.422 1.694-15.436 3.058-23.88 4.071a382.417 382.417 0 0 0 7.859-13.026a347.403 347.403 0 0 0 7.425-13.565Zm-16.898 8.101a358.557 358.557 0 0 1-12.281 19.815a329.4 329.4 0 0 1-23.444.823c-7.967 0-15.716-.248-23.178-.732a310.202 310.202 0 0 1-12.513-19.846h.001a307.41 307.41 0 0 1-10.923-20.627a310.278 310.278 0 0 1 10.89-20.637l-.001.001a307.318 307.318 0 0 1 12.413-19.761c7.613-.576 15.42-.876 23.31-.876H128c7.926 0 15.743.303 23.354.883a329.357 329.357 0 0 1 12.335 19.695a358.489 358.489 0 0 1 11.036 20.54a329.472 329.472 0 0 1-11 20.722Zm22.56-122.124c8.572 4.944 11.906 24.881 6.52 51.026c-.344 1.668-.73 3.367-1.15 5.09c-10.622-2.452-22.155-4.275-34.23-5.408c-7.034-10.017-14.323-19.124-21.64-27.008a160.789 160.789 0 0 1 5.888-5.4c18.9-16.447 36.564-22.941 44.612-18.3ZM128 90.808c12.625 0 22.86 10.235 22.86 22.86s-10.235 22.86-22.86 22.86s-22.86-10.235-22.86-22.86s10.235-22.86 22.86-22.86Z"></path></svg>
```

## File: frontend/src/components/AddToPlaylistModal.tsx
```typescript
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
```

## File: frontend/src/components/AdminRequestsView.tsx
```typescript
import { useCallback, useEffect, useState } from "react";
import { Check, CheckCheck, RefreshCw, Terminal, Trash2, X } from "lucide-react";
import { Button } from "./Button";
import {
  approveAllRequests,
  deleteSongRequest,
  fetchSongRequests,
  updateRequestStatus,
} from "../services/api";
import { formatDuration } from "../utils/formatDuration";
import type { SongRequest } from "../types/media";

export function AdminRequestsView() {
  const [requests, setRequests] = useState<SongRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [adminPin, setAdminPin] = useState(() =>
    typeof localStorage !== "undefined" ? localStorage.getItem("yt_admin_pin") || "" : ""
  );
  const [pinError, setPinError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchSongRequests();
      setRequests(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const pendingCount = requests.filter((r) => r.status === "pending").length;
  const approvedCount = requests.filter((r) => r.status === "approved").length;
  const doneCount = requests.filter((r) => r.status === "done").length;

  const handleApproveAll = async () => {
    setPinError(null);
    try {
      await approveAllRequests();
      await load();
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "Invalid Admin PIN");
    }
  };

  const handleStatus = async (id: string, status: "approved" | "rejected" | "done") => {
    setPinError(null);
    try {
      await updateRequestStatus(id, status);
      await load();
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "Invalid Admin PIN");
    }
  };

  const handleDelete = async (id: string) => {
    setPinError(null);
    try {
      await deleteSongRequest(id);
      await load();
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "Invalid Admin PIN");
    }
  };

  return (
    <div className="pt-4 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h1 className="text-xl font-bold text-white">Mohit Admin — Song Requests</h1>
          <p className="text-xs text-neutral-400 mt-0.5">
            Pending: <strong className="text-amber-300">{pendingCount}</strong> • Approved (ready for
            laptop): <strong className="text-blue-300">{approvedCount}</strong> • Done:{" "}
            <strong className="text-emerald-300">{doneCount}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="text-xs px-3 py-1.5 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          {pendingCount > 0 && (
            <Button
              type="button"
              variant="accent"
              onClick={() => void handleApproveAll()}
              className="text-xs px-3.5 py-1.5 flex items-center gap-1.5"
            >
              <CheckCheck className="w-4 h-4" />
              Approve All ({pendingCount})
            </Button>
          )}
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl bg-[#18181b] border border-neutral-800 p-3">
        <label className="text-xs text-neutral-400">Admin PIN:</label>
        <input
          type="password"
          value={adminPin}
          onChange={(e) => {
            setAdminPin(e.target.value);
            localStorage.setItem("yt_admin_pin", e.target.value);
            setPinError(null);
          }}
          placeholder="Enter Admin PIN"
          className="rounded-lg bg-[#0f0f0f] border border-neutral-700 px-3 py-1.5 text-xs text-white focus:border-red-500 outline-none"
        />
        {pinError && <span className="text-xs text-red-400">{pinError}</span>}
      </div>

      <div className="mb-5 rounded-xl bg-[#18181b] border border-neutral-800 p-3 text-xs text-neutral-300 flex items-start gap-2.5">
        <Terminal className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <div>
          After clicking <strong>Approve All</strong>, run{" "}
          <code className="px-1.5 py-0.5 rounded bg-black text-emerald-300">.\admin_sync.bat</code>{" "}
          on your laptop—it automatically downloads every approved song via{" "}
          <code>yt-dlp</code> + <code>ffmpeg</code>, uploads it to <code>yt.harjani.me</code>, and
          marks it Done.
        </div>
      </div>

      {requests.length === 0 ? (
        <div className="py-16 text-center rounded-2xl border border-dashed border-neutral-800 bg-[#141416] text-sm text-neutral-400">
          No song requests yet. Anyone searching on <strong>yt.harjani.me</strong> can tap{" "}
          <strong>Request Mohit</strong>.
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {requests.map((req) => (
            <div
              key={req.id}
              className="flex flex-wrap sm:flex-nowrap items-center gap-3 p-2.5 rounded-xl bg-[#18181b] border border-neutral-800"
            >
              <img
                src={req.thumbnail_url}
                alt={req.title}
                className="w-20 h-12 rounded-lg object-cover bg-neutral-900 shrink-0"
              />

              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-white truncate">{req.title}</div>
                <div className="text-xs text-neutral-400 truncate">
                  {req.channel}
                  {req.duration > 0 ? ` • ${formatDuration(req.duration)}` : ""}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                    req.status === "done"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : req.status === "approved"
                        ? "bg-blue-500/20 text-blue-300"
                        : req.status === "rejected"
                          ? "bg-red-500/20 text-red-300"
                          : "bg-amber-500/20 text-amber-300"
                  }`}
                >
                  {req.status}
                </span>

                {req.status === "pending" && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleStatus(req.id, "approved")}
                      title="Approve"
                      className="p-2 rounded-full bg-emerald-600/20 text-emerald-300 hover:bg-emerald-600/40"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStatus(req.id, "rejected")}
                      title="Reject"
                      className="p-2 rounded-full bg-red-600/20 text-red-300 hover:bg-red-600/40"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => void handleDelete(req.id)}
                  title="Delete request"
                  className="p-2 rounded-full text-neutral-400 hover:text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

## File: frontend/src/components/Button.tsx
```typescript
import { VariantProps, cva } from "class-variance-authority";
import { ComponentProps } from "react";
import { twMerge } from "tailwind-merge";

export const buttonStyles = cva(["transition-colors"], {
  variants: {
    variant: {
      default: ["bg-[#272727]", "hover:bg-[#3f3f3f]", "text-[#f1f1f1]"],
      ghost: ["hover:bg-[#272727]", "text-[#f1f1f1]"],
      dark: ["bg-[#f1f1f1]", "hover:bg-white", "text-[#0f0f0f]", "font-medium"],
      accent: ["bg-red-600", "hover:bg-red-500", "text-white", "font-medium"],
    },
    size: {
      default: ["rounded-lg", "p-2"],
      icon: ["rounded-full", "w-10", "h-10", "flex", "items-center", "justify-center", "p-2"],
    },
  },
  defaultVariants: {
    variant: "default",
    size: "default",
  },
});

type ButtonProps = VariantProps<typeof buttonStyles> & ComponentProps<"button">;

export function Button({ variant, size, className, ...props }: ButtonProps) {
  return <button {...props} className={twMerge(buttonStyles({ variant, size }), className)} />;
}
```

## File: frontend/src/components/CategoryPills.tsx
```typescript
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./Button";
import { useEffect, useRef, useState } from "react";

type CategoryPillProps = {
  categories: string[];
  selectedCategory: string;
  onSelect: (category: string) => void;
};

const TRANSLATE_AMOUNT = 200;

export function CategoryPills({ categories, selectedCategory, onSelect }: CategoryPillProps) {
  const [translate, setTranslate] = useState(0);
  const [isLeftVisible, setIsLeftVisible] = useState(false);
  const [isRightVisible, setIsRightVisible] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (containerRef.current == null) return;

    const observer = new ResizeObserver((entries) => {
      const container = entries[0]?.target;
      if (container == null) return;

      setIsLeftVisible(translate > 0);
      setIsRightVisible(translate + container.clientWidth < container.scrollWidth);
    });

    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [categories, translate]);

  return (
    <div ref={containerRef} className="overflow-x-auto scrollbar-hidden relative">
      <div
        className="flex whitespace-nowrap gap-2.5 transition-transform w-[max-content]"
        style={{ transform: `translateX(-${translate}px)` }}
      >
        {categories.map((category) => (
          <Button
            key={category}
            onClick={() => onSelect(category)}
            variant={selectedCategory === category ? "dark" : "default"}
            className="py-1.5 px-3.5 rounded-lg text-sm whitespace-nowrap"
          >
            {category}
          </Button>
        ))}
      </div>

      {isLeftVisible && (
        <div className="hidden md:flex absolute left-0 top-1/2 -translate-y-1/2 bg-gradient-to-r from-[#0f0f0f] from-60% to-transparent w-16 h-full items-center">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 p-1"
            onClick={() =>
              setTranslate((t) => {
                const next = t - TRANSLATE_AMOUNT;
                return next <= 0 ? 0 : next;
              })
            }
          >
            <ChevronLeft className="w-5 h-5" />
          </Button>
        </div>
      )}

      {isRightVisible && (
        <div className="hidden md:flex absolute right-0 top-1/2 -translate-y-1/2 bg-gradient-to-l from-[#0f0f0f] from-60% to-transparent w-16 h-full items-center justify-end">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 p-1"
            onClick={() =>
              setTranslate((t) => {
                if (containerRef.current == null) return t;
                const next = t + TRANSLATE_AMOUNT;
                const edge = containerRef.current.scrollWidth;
                const width = containerRef.current.clientWidth;
                if (next + width >= edge) return Math.max(0, edge - width);
                return next;
              })
            }
          >
            <ChevronRight className="w-5 h-5" />
          </Button>
        </div>
      )}
    </div>
  );
}
```

## File: frontend/src/components/MiniPlayer.tsx
```typescript
import { Pause, Play, SkipForward, ChevronUp } from "lucide-react";
import type { PwaPlayerState } from "pwa-audio-player";

type MiniPlayerProps = {
  state: PwaPlayerState;
  onToggle: () => void;
  onNext: () => void;
  onExpand: () => void;
};

export function MiniPlayer({ state, onToggle, onNext, onExpand }: MiniPlayerProps) {
  const track = state.currentTrack;
  if (!track) return null;

  const artworkSrc =
    typeof track.artwork === "string"
      ? track.artwork
      : Array.isArray(track.artwork) && track.artwork[0]?.src
        ? track.artwork[0].src
        : "";

  const progress = state.duration > 0 ? Math.min(100, (state.currentTime / state.duration) * 100) : 0;

  return (
    <div className="fixed left-0 right-0 bottom-[calc(58px+env(safe-area-inset-bottom))] md:bottom-0 z-30 bg-[#18181b]/95 backdrop-blur border-t border-neutral-800">
      {/* Thin YouTube-style progress indicator */}
      <div className="h-[2px] w-full bg-neutral-800">
        <div className="h-full bg-red-600 transition-all duration-200" style={{ width: `${progress}%` }} />
      </div>

      <div className="flex items-center gap-3 px-3 py-2 max-w-screen-2xl mx-auto">
        <button
          type="button"
          onClick={onExpand}
          className="flex items-center gap-3 flex-1 min-w-0 text-left"
        >
          {artworkSrc && (
            <img
              src={artworkSrc}
              alt={track.title}
              className="w-14 h-9 rounded object-cover shrink-0 bg-neutral-800"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-[#f1f1f1] truncate">{track.title}</div>
            <div className="text-xs text-[#aaaaaa] truncate flex items-center gap-1.5">
              <span>{track.artist || "Offline Audio"}</span>
              {state.isHolding && (
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300">
                  Silent Hold
                </span>
              )}
              {state.isNextPrecached && (
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300">
                  Next Ready
                </span>
              )}
            </div>
          </div>
          <ChevronUp className="w-4 h-4 text-neutral-400 hidden sm:block shrink-0" />
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggle}
            aria-label={state.isPlaying ? "Pause" : "Play"}
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-neutral-800 text-white"
          >
            {state.isPlaying ? (
              <Pause className="w-5 h-5" fill="currentColor" />
            ) : (
              <Play className="w-5 h-5" fill="currentColor" />
            )}
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label="Next track"
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-neutral-800 text-white"
          >
            <SkipForward className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
```

## File: frontend/src/components/MobileBottomNav.tsx
```typescript
import { HardDriveDownload, Home, ListMusic, PlusCircle, Search } from "lucide-react";
import type { ActiveTab } from "../types/media";

type MobileBottomNavProps = {
  activeTab: ActiveTab;
  offlineCount: number;
  playlistCount: number;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenUpload: () => void;
};

export function MobileBottomNav({
  activeTab,
  offlineCount,
  playlistCount,
  onSelectTab,
  onOpenUpload,
}: MobileBottomNavProps) {
  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0f0f0f]/95 backdrop-blur border-t border-neutral-800 safe-bottom">
      <div className="grid grid-cols-5 h-[58px]">
        <button
          type="button"
          onClick={() => onSelectTab("home")}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] ${
            activeTab === "home" ? "text-white font-semibold" : "text-neutral-400"
          }`}
        >
          <Home className="w-5 h-5" />
          <span>Home</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("search")}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] ${
            activeTab === "search" ? "text-white font-semibold" : "text-neutral-400"
          }`}
        >
          <Search className="w-5 h-5" />
          <span>YouTube</span>
        </button>

        <button
          type="button"
          onClick={onOpenUpload}
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] text-neutral-300"
        >
          <PlusCircle className="w-6 h-6 text-red-500" />
          <span>Add</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("playlists")}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] ${
            activeTab === "playlists" ? "text-white font-semibold" : "text-neutral-400"
          }`}
        >
          <ListMusic className="w-5 h-5" />
          <span>Playlists{playlistCount > 0 ? ` (${playlistCount})` : ""}</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab("offline")}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] ${
            activeTab === "offline" ? "text-white font-semibold" : "text-neutral-400"
          }`}
        >
          <HardDriveDownload className="w-5 h-5" />
          <span>Offline ({offlineCount})</span>
        </button>
      </div>
    </nav>
  );
}
```

## File: frontend/src/components/NowPlayingModal.tsx
```typescript
import {
  ChevronDown,
  Clock,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  ListOrdered,
  ListPlus,
  ShieldCheck,
} from "lucide-react";
import { platform, type PlayMode, type PwaPlayerState } from "pwa-audio-player";

type NowPlayingModalProps = {
  open: boolean;
  state: PwaPlayerState;
  sleepRemainingSec: number;
  sleepEndOfTrack: boolean;
  onClose: () => void;
  onToggle: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (sec: number) => void;
  onCycleMode: () => void;
  onSetSleepMinutes: (min: number) => void;
  onToggleSleepEndOfTrack: () => void;
  onAddToPlaylist: () => void;
};

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

const MODE_LABEL: Record<PlayMode, string> = {
  loop: "Loop All",
  shuffle: "Shuffle",
  single: "Repeat One",
  sequence: "Play Once",
};

export function NowPlayingModal({
  open,
  state,
  sleepRemainingSec,
  sleepEndOfTrack,
  onClose,
  onToggle,
  onPrev,
  onNext,
  onSeek,
  onCycleMode,
  onSetSleepMinutes,
  onToggleSleepEndOfTrack,
  onAddToPlaylist,
}: NowPlayingModalProps) {
  if (!open || !state.currentTrack) return null;

  const track = state.currentTrack;
  const artworkSrc =
    typeof track.artwork === "string"
      ? track.artwork
      : Array.isArray(track.artwork) && track.artwork[0]?.src
        ? track.artwork[0].src
        : "";

  const ModeIcon =
    state.playMode === "single"
      ? Repeat1
      : state.playMode === "shuffle"
        ? Shuffle
        : state.playMode === "sequence"
          ? ListOrdered
          : Repeat;

  return (
    <div className="fixed inset-0 z-50 bg-[#0b0b0d] text-[#f1f1f1] flex flex-col safe-top safe-bottom overflow-y-auto">
      {/* Top Bar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-900">
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-full hover:bg-neutral-800 text-neutral-200"
          aria-label="Minimize player"
        >
          <ChevronDown className="w-6 h-6" />
        </button>
        <div className="text-center">
          <div className="text-xs uppercase tracking-wider text-neutral-400">Audio-Only Mode</div>
          <div className="text-xs text-emerald-400 flex items-center justify-center gap-1 mt-0.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            {platform.isIOS ? "iOS Lockscreen Hold Active" : "Background Audio Ready"}
          </div>
        </div>
        <button
          type="button"
          onClick={onAddToPlaylist}
          className="p-2 rounded-full hover:bg-neutral-800 text-neutral-200"
          aria-label="Add to playlist"
          title="Add to playlist"
        >
          <ListPlus className="w-5 h-5" />
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-6 max-w-lg mx-auto w-full gap-6">
        <div className="w-full max-w-[320px] aspect-square rounded-2xl overflow-hidden shadow-2xl bg-neutral-900 border border-neutral-800">
          {artworkSrc && (
            <img src={artworkSrc} alt={track.title} className="w-full h-full object-cover" />
          )}
        </div>

        <div className="w-full text-center">
          <h2 className="text-xl font-bold leading-snug line-clamp-2">{track.title}</h2>
          <p className="text-sm text-neutral-400 mt-1">{track.artist || "Offline Library"}</p>
          <div className="flex items-center justify-center gap-2 mt-2 text-[11px] text-neutral-400">
            <span className="px-2 py-0.5 rounded-full bg-neutral-800">
              Track {state.queueIndex + 1} / {Math.max(1, state.queue.length)}
            </span>
            {state.isNextPrecached && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
                Next Track Precached
              </span>
            )}
          </div>
        </div>

        {/* Scrub Bar */}
        <div className="w-full">
          <input
            type="range"
            min={0}
            max={Math.max(1, Math.floor(state.duration || 0))}
            value={Math.min(state.currentTime || 0, state.duration || 0)}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="w-full accent-red-600 h-1.5 bg-neutral-800 rounded-lg cursor-pointer"
          />
          <div className="flex justify-between text-xs text-neutral-400 mt-1.5 tabular-nums">
            <span>{fmtTime(state.currentTime)}</span>
            <span>{fmtTime(state.duration)}</span>
          </div>
        </div>

        {/* Primary Playback Controls */}
        <div className="flex items-center justify-between w-full max-w-xs">
          <button
            type="button"
            onClick={onCycleMode}
            className="flex flex-col items-center gap-1 p-2 rounded-xl hover:bg-neutral-800 text-neutral-300"
            title={MODE_LABEL[state.playMode]}
          >
            <ModeIcon className="w-5 h-5 text-red-500" />
            <span className="text-[10px]">{MODE_LABEL[state.playMode]}</span>
          </button>

          <button
            type="button"
            onClick={onPrev}
            className="p-3 rounded-full hover:bg-neutral-800 text-white"
            aria-label="Previous"
          >
            <SkipBack className="w-7 h-7" fill="currentColor" />
          </button>

          <button
            type="button"
            onClick={onToggle}
            className="w-16 h-16 rounded-full bg-white text-black flex items-center justify-center shadow-lg hover:scale-105 transition-transform"
            aria-label={state.isPlaying ? "Pause" : "Play"}
          >
            {state.isPlaying ? (
              <Pause className="w-7 h-7" fill="currentColor" />
            ) : (
              <Play className="w-7 h-7 ml-0.5" fill="currentColor" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            className="p-3 rounded-full hover:bg-neutral-800 text-white"
            aria-label="Next"
          >
            <SkipForward className="w-7 h-7" fill="currentColor" />
          </button>

          <div className="w-12" />
        </div>

        {/* Sleep Timer Presets */}
        <div className="w-full rounded-xl bg-neutral-900/80 border border-neutral-800 p-3">
          <div className="flex items-center justify-between text-xs text-neutral-300 mb-2">
            <span className="flex items-center gap-1.5 font-medium">
              <Clock className="w-3.5 h-3.5 text-neutral-400" />
              Sleep Timer
            </span>
            <span className="text-amber-300">
              {sleepEndOfTrack
                ? "Stops after this song"
                : sleepRemainingSec > 0
                  ? `${fmtTime(sleepRemainingSec)} left`
                  : "Off (Continuous)"}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: "Off", mins: 0 },
              { label: "15m", mins: 15 },
              { label: "30m", mins: 30 },
              { label: "60m", mins: 60 },
              { label: "120m", mins: 120 },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => onSetSleepMinutes(preset.mins)}
                className="px-2.5 py-1 rounded-lg bg-[#272727] hover:bg-[#3a3a3a] text-xs text-neutral-200"
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              onClick={onToggleSleepEndOfTrack}
              className={`px-2.5 py-1 rounded-lg text-xs ${
                sleepEndOfTrack
                  ? "bg-red-600 text-white"
                  : "bg-[#272727] hover:bg-[#3a3a3a] text-neutral-200"
              }`}
            >
              End of song
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
```

## File: frontend/src/components/PlaylistsView.tsx
```typescript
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
```

## File: frontend/src/components/UploadModal.tsx
```typescript
import { useState, type FormEvent } from "react";
import { Link2, Loader2, Upload, X } from "lucide-react";
import { Button } from "./Button";
import { fetchYouTubeToLibrary, uploadMediaToLibrary } from "../services/api";
import { prepareAudioForCloudUpload } from "../utils/browserMediaPrep";
import type { LibraryTrack } from "../types/media";

type UploadModalProps = {
  open: boolean;
  onClose: () => void;
  onTrackAdded: (track: LibraryTrack, autoCache: boolean) => Promise<void>;
};

export function UploadModal({ open, onClose, onTrackAdded }: UploadModalProps) {
  const [mode, setMode] = useState<"upload" | "youtube">("upload");
  const [file, setFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [ytUrl, setYtUrl] = useState("");
  const [autoCache, setAutoCache] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const resetForm = () => {
    setFile(null);
    setCoverFile(null);
    setTitle("");
    setArtist("");
    setYtUrl("");
    setStatusText("");
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    setStatusText("");

    try {
      let created: LibraryTrack;
      if (mode === "upload") {
        if (!file) {
          throw new Error("Please select a video or audio file first.");
        }
        const prepared = await prepareAudioForCloudUpload(file, setStatusText);
        setStatusText("Uploading to Cloudflare...");
        const formData = new FormData();
        formData.append("file", prepared.audioFile);
        formData.append("title", title);
        formData.append("artist", artist || "My Uploads");
        formData.append("duration", String(prepared.duration || 0));
        const finalCover = coverFile || prepared.coverFile;
        if (finalCover) {
          formData.append("cover", finalCover);
        }
        created = await uploadMediaToLibrary(formData);
      } else {
        if (!ytUrl.trim()) {
          throw new Error("Please paste a YouTube URL.");
        }
        setStatusText("Requesting YouTube audio extraction...");
        created = await fetchYouTubeToLibrary({
          url: ytUrl.trim(),
          title: title.trim() || undefined,
          artist: artist.trim() || undefined,
        });
      }

      await onTrackAdded(created, autoCache);
      resetForm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add media");
    } finally {
      setBusy(false);
      setStatusText("");
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#18181b] border border-neutral-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-800">
          <h2 className="font-semibold text-base text-white">Add Audio to Library</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="p-1.5 rounded-full hover:bg-neutral-800 text-neutral-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-2 p-3 bg-[#121214] border-b border-neutral-800">
          <button
            type="button"
            onClick={() => {
              setMode("upload");
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition-colors ${
              mode === "upload" ? "bg-[#f1f1f1] text-[#0f0f0f]" : "bg-[#272727] text-neutral-300"
            }`}
          >
            <Upload className="w-4 h-4" />
            Laptop File
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("youtube");
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition-colors ${
              mode === "youtube" ? "bg-[#f1f1f1] text-[#0f0f0f]" : "bg-[#272727] text-neutral-300"
            }`}
          >
            <Link2 className="w-4 h-4" />
            YouTube Link
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 flex flex-col gap-3.5">
          {mode === "upload" ? (
            <>
              <div>
                <label className="block text-xs text-neutral-400 mb-1">
                  Video or Audio File (.mp4, .mov, .mp3, .m4a, .wav)
                </label>
                <input
                  type="file"
                  accept="video/*,audio/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setFile(f);
                    if (f && !title) {
                      setTitle(f.name.replace(/\.[^.]+$/, ""));
                    }
                  }}
                  className="w-full text-sm text-neutral-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-[#272727] file:text-white hover:file:bg-[#3a3a3a]"
                />
                <p className="text-[11px] text-neutral-500 mt-1">
                  Videos are converted to lightweight .m4a + thumbnail in your browser before uploading to Cloudflare.
                </p>
              </div>

              <div>
                <label className="block text-xs text-neutral-400 mb-1">
                  Optional Cover Image (.jpg, .png) — auto-captured from video if empty
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setCoverFile(e.target.files?.[0] || null)}
                  className="w-full text-sm text-neutral-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#272727] file:text-white hover:file:bg-[#3a3a3a]"
                />
              </div>
            </>
          ) : (
            <div>
              <label className="block text-xs text-neutral-400 mb-1">YouTube Video URL</label>
              <input
                type="url"
                placeholder="https://www.youtube.com/watch?v=..."
                value={ytUrl}
                onChange={(e) => setYtUrl(e.target.value)}
                className="w-full rounded-lg bg-[#0f0f0f] border border-neutral-700 px-3 py-2 text-sm text-white focus:border-red-500 outline-none"
              />
              <p className="text-[11px] text-neutral-500 mt-1">
                Tip: On Cloudflare Workers Free tier, run <code>push_yt.bat &quot;URL&quot;</code> on your laptop once to extract via yt-dlp and push straight to yt.harjani.me.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-neutral-400 mb-1">Title (optional)</label>
              <input
                type="text"
                placeholder="Song title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg bg-[#0f0f0f] border border-neutral-700 px-3 py-2 text-sm text-white focus:border-red-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-400 mb-1">Artist / Channel</label>
              <input
                type="text"
                placeholder="My Uploads"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                className="w-full rounded-lg bg-[#0f0f0f] border border-neutral-700 px-3 py-2 text-sm text-white focus:border-red-500 outline-none"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-neutral-300 select-none cursor-pointer">
            <input
              type="checkbox"
              checked={autoCache}
              onChange={(e) => setAutoCache(e.target.checked)}
              className="accent-red-600 rounded"
            />
            Immediately save to this device&apos;s offline cache after upload
          </label>

          {error && (
            <div className="rounded-lg bg-red-500/15 border border-red-500/30 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" disabled={busy} className="px-4 flex items-center gap-2">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {busy ? statusText || "Processing..." : mode === "upload" ? "Convert & Upload" : "Fetch Audio"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
```

## File: frontend/src/components/VideoGridItem.tsx
```typescript
import { useEffect, useRef, useState } from "react"
import { formatDuration } from "../utils/formatDuration"
import { formatTimeAgo } from "../utils/formatTimeAgo"

type VideoGridItemProps = {
    id: string
    title: string
    channel: {
        id: string
        name: string
        profileUrl: string
    }
    views: number
    postedAt: Date
    duration: number
    thumbnailUrl: string
    videoUrl: string
}

const VIEW_FORMATTER = Intl.NumberFormat(undefined, { notation: "compact" })


export function VideoGridItem({ id, title, channel, views, postedAt, duration, thumbnailUrl, videoUrl }: VideoGridItemProps) {

    const [isVideoPlaying, setIsVideoPlaying] = useState(false);
    const videoRef = useRef<HTMLVideoElement>(null)

    useEffect(() => {

        if (videoRef.current == null) return

        if (isVideoPlaying) {
            videoRef.current.currentTime = 0
            videoRef.current.play()

        } else {
            videoRef.current.pause()
        }

    }, [isVideoPlaying])

    return (
        <div className="flex flex-col gap-2"
            onMouseEnter={() => setIsVideoPlaying(true)}
            onMouseLeave={() => setIsVideoPlaying(false)}
        >
            <a href={`/watch?v=${id}`} className="relative aspect-video">
                <img src={thumbnailUrl} className={`block w-full h-full object-cover transition-[border-radius] duration-200  ${isVideoPlaying ? "rounded-none" : "rounded-xl"}`} />
                <div className="absolute bottom-1 right-1 bg-secondary-dark text-secondary text-sm px-0.5 rounded">
                    {formatDuration(duration)}
                </div>
                <video
                    className={`block h-full object-cover absolute inset-0 transition-opacity duration-200 ${isVideoPlaying ? "opacity-100 delay-200" : "opacity-0"}`}
                    ref={videoRef}
                    muted
                    playsInline
                    src={videoUrl}
                />
            </a>

            <div className="flex gap-2">
                <a href={`/@${channel.id}`} className="flex shrink-0">
                    <img className="w-12 h-12 rounded-full" src={channel.profileUrl} />
                </a>
                <div className="flex flex-col">
                    <a href={`/watch?v=${id}`} className="font-bold">
                        {title}
                    </a>
                    <a href={`/@${channel.id}`} className="text-secondary-text text-sm">
                        {channel.name}
                    </a>

                    <div className="text-secondary-text text-sm">
                        {VIEW_FORMATTER.format(views)} Views • {formatTimeAgo(postedAt)}
                    </div>
                </div>
            </div>

        </div>
    )

}
```

## File: frontend/src/contexts/SidebarContext.tsx
```typescript
import { ReactNode, createContext, useContext, useState } from "react"

type SidebarProviderProps = {
    children: ReactNode
}

type SidebarContextType = {
    isLargeOpen: boolean
    isSmallOpen: boolean
    toggle: () => void
    close: () => void
}


const SidebarContext = createContext<SidebarContextType | null>(null)

export function useSidebarContext() {
    const value = useContext(SidebarContext)
    if (value == null) throw Error("Cannot use outside of SidebarProvider")

    return value
}


export function SidebarProvider({ children }: SidebarProviderProps) {

    const [isLargeOpen, setIsLargeOpen] = useState(true)
    const [isSmallOpen, setIsSmallOpen] = useState(false)


    function isScreenSmall() {
        return window.innerWidth < 1024
    }

    function toggle() {
        if (isScreenSmall()) {
            setIsSmallOpen(s => !s)
        } else {
            setIsLargeOpen(l => !l)
        }
    }

    function close() {
        if (isScreenSmall()) {
            setIsSmallOpen(false)
        } else {
            setIsLargeOpen(false)
        }
    }

    return (
        <SidebarContext.Provider value={{ isLargeOpen, isSmallOpen, toggle, close }}>
            {children}
        </SidebarContext.Provider>
    )

}
```

## File: frontend/src/data/home.ts
```typescript
export const categories = [
    "All",
    "JavaScript",
    "TypeScript",
    "Programming",
    "Travelling",
    "Cricket World Cup 2023",
    "Bowling",
    "Cricket",
    "React",
    "Next.js",
    "UI/UX Design",
    "Object Oriented Programming",
    "Frontend Web Development",
    "Backend Web Development",
    "Web Development",
    "Coding",
]

export const videos = [
    {
        id: "1",
        title: "Spotify Clone Using HTML CSS | Creating a Spotify Clone",
        channel: {
            name: "constGenius",
            id: "constGenius",
            profileUrl:
                "https://yt3.googleusercontent.com/34iWjSG2HTPH6ZrbMgNm2rBZ1V2JFV0Mhqh0LRz-4io54KaVapieB0E08YoM6qWgwKS2vDtW=s900-c-k-c0x00ffffff-no-rj",
        },
        views: 888000,
        postedAt: new Date("2023-09-29"),
        duration: 2586,
        thumbnailUrl: "https://i3.ytimg.com/vi/TdjmTjuU8JE/maxresdefault.jpg",
        videoUrl:
            "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },
    {
        id: "2",
        title: "Infinite Scrolling Animation CSS Only",
        channel: {
            name: "constGenius",
            id: "constGenius",
            profileUrl:
                "https://yt3.googleusercontent.com/34iWjSG2HTPH6ZrbMgNm2rBZ1V2JFV0Mhqh0LRz-4io54KaVapieB0E08YoM6qWgwKS2vDtW=s900-c-k-c0x00ffffff-no-rj",
        },
        views: 257136,
        postedAt: new Date("2023-11-14"),
        duration: 732,
        thumbnailUrl: "https://i3.ytimg.com/vi/0QI4ymWwpG0/maxresdefault.jpg",
        videoUrl:
            "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },
    {
        id: "3",
        title: "How to get ahead of 99% of people",
        channel: {
            name: "Ruri Ohama",
            id: "Ruri Ohama",
            profileUrl:
                "https://yt3.googleusercontent.com/gw6BRWav3SyG39C2kmEM1VSb5ocjEWuKRBKPhRndqOKmAxj3rzB5OOVQKeE0751DJrPWJH7c=s900-c-k-c0x00ffffff-no-rj",
        },
        views: 777777,
        postedAt: new Date("2023-9-08"),
        duration: 1117,
        thumbnailUrl: "https://i3.ytimg.com/vi/p_0MaEUBMYg/maxresdefault.jpg",
        videoUrl:
            "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },
    {
        id: "4",
        title: "Sia - Unstoppable (Official Audio)",
        channel: {
            name: "Sia",
            id: "Sia",
            profileUrl:
                "https://yt3.ggpht.com/4cFOo3R_D4gOVVJPEt8aoff-Fi2eRjM5Nxz5fDXpw0WS57go_buPi0kvhehvTnBZeF3qSmAT=s900-c-k-c0x00ffffff-no-nd-rj",
        },
        views: 172464814,
        postedAt: new Date("2016-1-21"),
        duration: 217,
        thumbnailUrl: "https://i3.ytimg.com/vi/cxjvTXo9WWM/maxresdefault.jpg",
        videoUrl:
            "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },
    {
        id: "5",
        title: "THE BATMAN – Main Trailer",
        channel: {
            name: "Warner Bros. Pictures",
            id: "Warner Bros. Pictures",
            profileUrl:
                "https://yt3.googleusercontent.com/CoYiDB8ojHTQvSwr9h8clzpcm85wiFaHroW0MaVgTnDEXAIMxhGlzC5Vwo9N3-z3obfVqc_G62I=s900-c-k-c0x00ffffff-no-rj",
        },
        views: 60000000,
        postedAt: new Date("2021-11-02"),
        duration: 1000,
        thumbnailUrl: "https://i3.ytimg.com/vi/mqqft2x_Aa4/maxresdefault.jpg",
        videoUrl:
            "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },
    {
        id: "6",
        title: "Marvel Studios' Avengers: Endgame - Official Trailer",
        channel: {
            name: "Marvel Entertainment",
            id: "Marvel Entertainment",
            profileUrl:
                "https://yt3.googleusercontent.com/ugAmG9LeliJJoiyacIecdiq_ZgRNdmjCIohaN5x3QEOmWB9dNUsKuCU8ngLs3JUauHZ4-boVkA=s800-c-k-c0x00ffffff-no-rj",
        },
        views: 103400000,
        postedAt: new Date("2020-03-03"),
        duration: 126,
        thumbnailUrl: "https://i3.ytimg.com/vi/TcMBFSGVi1c/maxresdefault.jpg",
        videoUrl:
            "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },
    {
        id: "7",
        title: "Learn React From Scratch in 1 hour",
        channel: {
            name: "constGenius",
            id: "constGenius",
            profileUrl:
                "https://yt3.googleusercontent.com/34iWjSG2HTPH6ZrbMgNm2rBZ1V2JFV0Mhqh0LRz-4io54KaVapieB0E08YoM6qWgwKS2vDtW=s900-c-k-c0x00ffffff-no-rj",
        },
        views: 1032330,
        postedAt: new Date("2023-08-09"),
        duration: 2781,
        thumbnailUrl: "https://i3.ytimg.com/vi/c8-eYB--j-Q/maxresdefault.jpg",
        videoUrl:
            "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },
    {
        id: "8",
        title: "Hidden Details in Loki's Costumes! | Behind the Scenes",
        channel: {
            name: "Marvel Entertainment",
            id: "Marvel Entertainment",
            profileUrl:
                "https://yt3.googleusercontent.com/ugAmG9LeliJJoiyacIecdiq_ZgRNdmjCIohaN5x3QEOmWB9dNUsKuCU8ngLs3JUauHZ4-boVkA=s800-c-k-c0x00ffffff-no-rj",
        },
        views: 20323340,
        postedAt: new Date("2023-11-17"),
        duration: 307,
        thumbnailUrl: "https://i3.ytimg.com/vi/mS9nfsA-oGI/maxresdefault.jpg",
        videoUrl:
            "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },
    {
        id: "9",
        title: "Beautiful Scroll Animations | Animate on Scroll",
        channel: {
            name: "constGenius",
            id: "constGenius",
            profileUrl:
                "https://yt3.googleusercontent.com/34iWjSG2HTPH6ZrbMgNm2rBZ1V2JFV0Mhqh0LRz-4io54KaVapieB0E08YoM6qWgwKS2vDtW=s900-c-k-c0x00ffffff-no-rj",
        },
        views: 20323,
        postedAt: new Date("2023-10-17"),
        duration: 643,
        thumbnailUrl: "https://i3.ytimg.com/vi/UYSylqXW9vM/maxresdefault.jpg",
        videoUrl:
            "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },
    {
        id: "10",
        title: "Peaky Blinders Season 6 Official Trailer | Netflix India",
        channel: {
            name: "Netflix India",
            id: "Netflix India",
            profileUrl:
                "https://yt3.googleusercontent.com/zgMN9BuSQByG1SrpmLwcNB3MQhjDhS_pl9H1h7TaRievMfS4UpU7Z36j77z5_hnIW4N8uFX3NA=s900-c-k-c0x00ffffff-no-rj",
        },
        views: 5323,
        postedAt: new Date("2023-8-17"),
        duration: 93,
        thumbnailUrl: "https://i3.ytimg.com/vi/PxZ5gGfPtCQ/maxresdefault.jpg",
        videoUrl:
            "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },

    {
        id: "11",
        title: "Setup Tailwind CSS with React JS | Added Tips to use it easily",
        channel: {
            name: "constGenius",
            id: "constGenius",
            profileUrl:
                "https://yt3.googleusercontent.com/34iWjSG2HTPH6ZrbMgNm2rBZ1V2JFV0Mhqh0LRz-4io54KaVapieB0E08YoM6qWgwKS2vDtW=s900-c-k-c0x00ffffff-no-rj",
        },
        views: 20323,
        postedAt: new Date("2023-9-21"),
        duration: 256,
        thumbnailUrl: "https://i3.ytimg.com/vi/JtEZjrfx3oM/maxresdefault.jpg",
        videoUrl:
            "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },
    {
        id: "12",
        title: "Learn useState Hook in React JS | React Hooks Explained",
        channel: {
            name: "constGenius",
            id: "constGenius",
            profileUrl:
                "https://yt3.googleusercontent.com/34iWjSG2HTPH6ZrbMgNm2rBZ1V2JFV0Mhqh0LRz-4io54KaVapieB0E08YoM6qWgwKS2vDtW=s900-c-k-c0x00ffffff-no-rj",
        },
        views: 30323,
        postedAt: new Date("2023-9-17"),
        duration: 990,
        thumbnailUrl: "https://i3.ytimg.com/vi/z_MnNejwR8s/maxresdefault.jpg",
        videoUrl:
            "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },
    {
        id: "13",
        title: "Carousel Component in ReactJS and Tailwind CSS",
        channel: {
            name: "constGenius",
            id: "constGenius",
            profileUrl:
                "https://yt3.googleusercontent.com/34iWjSG2HTPH6ZrbMgNm2rBZ1V2JFV0Mhqh0LRz-4io54KaVapieB0E08YoM6qWgwKS2vDtW=s900-c-k-c0x00ffffff-no-rj",
        },
        views: 10323,
        postedAt: new Date("2023-8-17"),
        duration: 1347,
        thumbnailUrl: "https://i3.ytimg.com/vi/i1lbfhKmD6c/maxresdefault.jpg",
        videoUrl:
            "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },
    {
        id: "14",
        title: "Website With Animated Text Effect Using HTML And CSS",
        channel: {
            name: "constGenius",
            id: "constGenius",
            profileUrl:
                "https://yt3.googleusercontent.com/34iWjSG2HTPH6ZrbMgNm2rBZ1V2JFV0Mhqh0LRz-4io54KaVapieB0E08YoM6qWgwKS2vDtW=s900-c-k-c0x00ffffff-no-rj",
        },
        views: 5323,
        postedAt: new Date("2023-8-17"),
        duration: 1113,
        thumbnailUrl: "https://i3.ytimg.com/vi/SdiYKfjg53g/maxresdefault.jpg",
        videoUrl:
            "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },
    {
        id: "15",
        title: "Magic Navigation Menu Indicator Using HTML CSS JavaScript",
        channel: {
            name: "constGenius",
            id: "constGenius",
            profileUrl:
                "https://yt3.googleusercontent.com/34iWjSG2HTPH6ZrbMgNm2rBZ1V2JFV0Mhqh0LRz-4io54KaVapieB0E08YoM6qWgwKS2vDtW=s900-c-k-c0x00ffffff-no-rj",
        },
        views: 8323,
        postedAt: new Date("2023-11-15"),
        duration: 1113,
        thumbnailUrl: "https://i3.ytimg.com/vi/ZCpQm7Qn03k/maxresdefault.jpg",
        videoUrl:
            "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    },


]
```

## File: frontend/src/data/Sidebar.ts
```typescript
export const subscriptions = [
    {
        channelName: "constGenius",
        id: "constGenius",
        imgUrl:
            "https://yt3.googleusercontent.com/34iWjSG2HTPH6ZrbMgNm2rBZ1V2JFV0Mhqh0LRz-4io54KaVapieB0E08YoM6qWgwKS2vDtW=s900-c-k-c0x00ffffff-no-rj",
    },
    {
        channelName: "Sia",
        id: "Sia",
        imgUrl:
            "https://yt3.ggpht.com/4cFOo3R_D4gOVVJPEt8aoff-Fi2eRjM5Nxz5fDXpw0WS57go_buPi0kvhehvTnBZeF3qSmAT=s900-c-k-c0x00ffffff-no-nd-rj",
    },
    {
        channelName: "Marvel Entertainment",
        id: "Marvel Entertainment",
        imgUrl:
            "https://yt3.googleusercontent.com/ugAmG9LeliJJoiyacIecdiq_ZgRNdmjCIohaN5x3QEOmWB9dNUsKuCU8ngLs3JUauHZ4-boVkA=s800-c-k-c0x00ffffff-no-rj",
    },
    {
        channelName: "Ruri Ohama",
        id: "Ruri Ohama",
        imgUrl:
            "https://yt3.googleusercontent.com/gw6BRWav3SyG39C2kmEM1VSb5ocjEWuKRBKPhRndqOKmAxj3rzB5OOVQKeE0751DJrPWJH7c=s900-c-k-c0x00ffffff-no-rj",
    },
    {
        channelName: "Warner Bros. Pictures",
        id: "Warner Bros. Pictures",
        imgUrl:
            "https://yt3.googleusercontent.com/CoYiDB8ojHTQvSwr9h8clzpcm85wiFaHroW0MaVgTnDEXAIMxhGlzC5Vwo9N3-z3obfVqc_G62I=s900-c-k-c0x00ffffff-no-rj",
    },
    {
        channelName: "Netflix India",
        id: "Netflix India",
        imgUrl:
            "https://yt3.googleusercontent.com/zgMN9BuSQByG1SrpmLwcNB3MQhjDhS_pl9H1h7TaRievMfS4UpU7Z36j77z5_hnIW4N8uFX3NA=s900-c-k-c0x00ffffff-no-rj",
    },
]

export const playlists = [
    { id: "1", name: "React" },
    { id: "2", name: "HTML CSS Projects" },
    { id: "3", name: "React with Tailwind" },
    { id: "4", name: "React Hooks" },
    { id: "5", name: "Next.JS" },
]
```

## File: frontend/src/layouts/PageHeader.tsx
```typescript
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
```

## File: frontend/src/layouts/Sidebar.tsx
```typescript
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
```

## File: frontend/src/services/playlists.ts
```typescript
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
```

## File: frontend/src/utils/browserMediaPrep.ts
```typescript
import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoadPromise: Promise<FFmpeg> | null = null;

async function getFFmpeg(): Promise<FFmpeg> {
  if (ffmpegInstance) return ffmpegInstance;
  if (!ffmpegLoadPromise) {
    ffmpegLoadPromise = (async () => {
      const ff = new FFmpeg();
      const baseURL = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm";
      await ff.load({
        coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, "text/javascript"),
        wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, "application/wasm"),
      });
      ffmpegInstance = ff;
      return ff;
    })();
  }
  return ffmpegLoadPromise;
}

export async function probeMediaDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const isVideo = file.type.startsWith("video/");
    const el = document.createElement(isVideo ? "video" : "audio");
    const url = URL.createObjectURL(file);
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      const d = Number.isFinite(el.duration) ? Math.round(el.duration) : 0;
      URL.revokeObjectURL(url);
      resolve(d);
    };
    el.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(0);
    };
    el.src = url;
  });
}

export async function captureVideoThumbnail(file: File): Promise<File | null> {
  if (!file.type.startsWith("video/")) return null;
  return new Promise((resolve) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";

    const cleanup = () => URL.revokeObjectURL(url);

    video.onloadeddata = () => {
      const target = Math.min(3, Math.max(0, (video.duration || 0) * 0.2));
      video.currentTime = target;
    };

    video.onseeked = () => {
      try {
        const w = Math.min(720, video.videoWidth || 720);
        const h = video.videoHeight ? Math.round((w / video.videoWidth) * video.videoHeight) : 405;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          cleanup();
          resolve(null);
          return;
        }
        ctx.drawImage(video, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            cleanup();
            if (!blob) {
              resolve(null);
              return;
            }
            resolve(new File([blob], "cover.jpg", { type: "image/jpeg" }));
          },
          "image/jpeg",
          0.86
        );
      } catch {
        cleanup();
        resolve(null);
      }
    };

    video.onerror = () => {
      cleanup();
      resolve(null);
    };

    video.src = url;
  });
}

export async function prepareAudioForCloudUpload(
  file: File,
  onStatus?: (msg: string) => void
): Promise<{ audioFile: File; coverFile: File | null; duration: number }> {
  onStatus?.("Inspecting media...");
  const duration = await probeMediaDuration(file);
  const coverFile = await captureVideoThumbnail(file);

  const lower = file.name.toLowerCase();
  const isAlreadyIosAudio =
    lower.endsWith(".m4a") ||
    lower.endsWith(".mp3") ||
    file.type === "audio/mp4" ||
    file.type === "audio/x-m4a" ||
    file.type === "audio/mpeg";

  if (isAlreadyIosAudio) {
    return { audioFile: file, coverFile, duration };
  }

  // Convert video or other audio formats into lightweight AAC .m4a in-browser
  onStatus?.("Loading in-browser audio converter...");
  const ff = await getFFmpeg();
  const extMatch = file.name.match(/\.[^.]+$/);
  const inputName = `input${extMatch ? extMatch[0] : ".mp4"}`;
  const outputName = "audio.m4a";

  onStatus?.("Extracting lightweight .m4a audio...");
  await ff.writeFile(inputName, await fetchFile(file));
  const exitCode = await ff.exec([
    "-i",
    inputName,
    "-vn",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-movflags",
    "+faststart",
    outputName,
  ]);

  if (exitCode !== 0) {
    await ff.deleteFile(inputName).catch(() => {});
    throw new Error("In-browser audio conversion failed. Try uploading an .m4a or .mp3 file.");
  }

  const data = await ff.readFile(outputName);
  await ff.deleteFile(inputName).catch(() => {});
  await ff.deleteFile(outputName).catch(() => {});

  const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new TextEncoder().encode(String(data));
  const audioFile = new File([bytes], "audio.m4a", { type: "audio/mp4" });
  return { audioFile, coverFile, duration };
}
```

## File: frontend/src/utils/formatDuration.ts
```typescript
const LEADING_ZERO_FORMATTER = new Intl.NumberFormat(undefined, {
    minimumIntegerDigits: 2
})


export function formatDuration(duration: number) {

    const hours = Math.floor(duration / 60 / 60);
    const minutes = Math.floor((duration - hours * 60 * 60) / 60)
    const seconds = duration % 60;

    if (hours > 0) {
        return `${hours}:${LEADING_ZERO_FORMATTER.format(minutes)}:${LEADING_ZERO_FORMATTER.format(seconds)}`
    }

    return `${minutes}:${LEADING_ZERO_FORMATTER.format(seconds)}`

}
```

## File: frontend/src/utils/formatTimeAgo.ts
```typescript
const formatter = new Intl.RelativeTimeFormat(undefined, {
    numeric: "always",
})

const DIVISIONS: { amount: number; name: Intl.RelativeTimeFormatUnit }[] = [
    { amount: 60, name: "seconds" },
    { amount: 60, name: "minutes" },
    { amount: 24, name: "hours" },
    { amount: 7, name: "days" },
    { amount: 4.34524, name: "weeks" },
    { amount: 12, name: "months" },
    { amount: Number.POSITIVE_INFINITY, name: "years" },
]

export function formatTimeAgo(date: Date) {
    let duration = (date.getTime() - new Date().getTime()) / 1000

    for (let i = 0; i < DIVISIONS.length; i++) {
        const division = DIVISIONS[i]
        if (Math.abs(duration) < division.amount) {
            return formatter.format(Math.round(duration), division.name)
        }
        duration /= division.amount
    }
}
```

## File: frontend/src/utils/fuzzySearch.ts
```typescript
import type { LibraryTrack } from "../types/media";

function normalize(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (Math.abs(m - n) > 3) return Math.abs(m - n);

  const dp = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;

  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

function scoreTrack(track: LibraryTrack, queryNorm: string, queryTokens: string[]): number {
  const titleNorm = normalize(track.title);
  const artistNorm = normalize(track.artist || "");
  const combined = `${titleNorm} ${artistNorm}`.trim();
  if (!combined) return 0;

  // Exact full-phrase match
  if (titleNorm.includes(queryNorm)) return 1000 - titleNorm.indexOf(queryNorm);
  if (combined.includes(queryNorm)) return 850;

  const targetWords = combined.split(" ").filter(Boolean);
  let totalScore = 0;
  let matchedTokens = 0;

  for (const qt of queryTokens) {
    let bestTokenScore = 0;

    for (const tw of targetWords) {
      if (tw === qt) {
        bestTokenScore = Math.max(bestTokenScore, 120);
      } else if (tw.startsWith(qt)) {
        bestTokenScore = Math.max(bestTokenScore, 95);
      } else if (tw.includes(qt)) {
        bestTokenScore = Math.max(bestTokenScore, 80);
      } else if (qt.length >= 3) {
        const maxDist = qt.length <= 4 ? 1 : 2;
        const dist = editDistance(qt, tw.slice(0, qt.length + maxDist));
        if (dist <= maxDist) {
          bestTokenScore = Math.max(bestTokenScore, 65 - dist * 15);
        } else {
          const fullDist = editDistance(qt, tw);
          if (fullDist <= maxDist) {
            bestTokenScore = Math.max(bestTokenScore, 60 - fullDist * 15);
          }
        }
      }
    }

    if (bestTokenScore > 0) {
      matchedTokens++;
      totalScore += bestTokenScore;
    }
  }

  // Require at least half of query tokens (or 1 token for 1-2 word queries) to match
  const minRequired = queryTokens.length <= 2 ? 1 : Math.ceil(queryTokens.length * 0.6);
  if (matchedTokens < minRequired) return 0;

  return totalScore + matchedTokens * 25;
}

export function fuzzySearchTracks(tracks: LibraryTrack[], rawQuery: string): LibraryTrack[] {
  const queryNorm = normalize(rawQuery);
  if (!queryNorm) return tracks;

  const queryTokens = queryNorm.split(" ").filter(Boolean);
  if (queryTokens.length === 0) return tracks;

  const scored: Array<{ track: LibraryTrack; score: number }> = [];
  for (const track of tracks) {
    const score = scoreTrack(track, queryNorm, queryTokens);
    if (score > 0) {
      scored.push({ track, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.track);
}
```

## File: frontend/src/index.css
```css
@tailwind base;
@tailwind components;
@tailwind utilities;

:root {
  color-scheme: dark;
}

body {
  background-color: #0f0f0f;
  color: #f1f1f1;
  overscroll-behavior-y: contain;
  -webkit-tap-highlight-color: transparent;
}

* {
  scrollbar-width: thin;
}

*::-webkit-scrollbar {
  @apply bg-transparent w-2;
}

*::-webkit-scrollbar-thumb {
  @apply bg-neutral-700 rounded-full;
}

.scrollbar-hidden::-webkit-scrollbar-thumb {
  @apply bg-transparent;
}

.scrollbar-hidden:hover::-webkit-scrollbar-thumb {
  @apply bg-neutral-700;
}

.safe-top {
  padding-top: env(safe-area-inset-top);
}

.safe-bottom {
  padding-bottom: env(safe-area-inset-bottom);
}
```

## File: frontend/src/main.tsx
```typescript
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((err) => {
      console.warn("Service worker registration failed:", err);
    });
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

## File: frontend/src/vite-env.d.ts
```typescript
/// <reference types="vite/client" />
```

## File: frontend/.env.production
```
VITE_API_BASE_URL=https://yt.harjani.me
```

## File: frontend/.eslintrc.cjs
```javascript
module.exports = {
  root: true,
  env: { browser: true, es2020: true },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react-hooks/recommended',
  ],
  ignorePatterns: ['dist', '.eslintrc.cjs'],
  parser: '@typescript-eslint/parser',
  plugins: ['react-refresh'],
  rules: {
    'react-refresh/only-export-components': [
      'warn',
      { allowConstantExport: true },
    ],
  },
}
```

## File: frontend/.gitignore
```
# Logs
logs
*.log
npm-debug.log*
yarn-debug.log*
yarn-error.log*
pnpm-debug.log*
lerna-debug.log*

node_modules
dist
dist-ssr
*.local

# Editor directories and files
.vscode/*
!.vscode/extensions.json
.idea
.DS_Store
*.suo
*.ntvs*
*.njsproj
*.sln
*.sw?
```

## File: frontend/index.html
```html
<!doctype html>
<html lang="en" class="dark">

<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <title>YT Audio Offline</title>

  <!-- iOS Add to Home Screen PWA Support -->
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="YT Audio" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="theme-color" content="#0f0f0f" />

  <link rel="manifest" href="/manifest.webmanifest" />
  <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png" />
  <link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png" />
</head>

<body class="bg-[#0f0f0f] text-[#f1f1f1] antialiased selection:bg-red-600 selection:text-white">
  <div id="root"></div>
  <script type="module" src="/src/main.tsx"></script>
</body>

</html>
```

## File: frontend/package.json
```json
{
  "name": "youtube-react",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "lint": "eslint . --ext ts,tsx --report-unused-disable-directives --max-warnings 0",
    "preview": "vite preview"
  },
  "dependencies": {
    "@ffmpeg/ffmpeg": "^0.12.15",
    "@ffmpeg/util": "^0.12.2",
    "class-variance-authority": "^0.7.0",
    "lucide-react": "^0.292.0",
    "pwa-audio-player": "^1.2.1",
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "tailwind-merge": "^2.0.0"
  },
  "devDependencies": {
    "@types/react": "^18.2.15",
    "@types/react-dom": "^18.2.7",
    "@typescript-eslint/eslint-plugin": "^6.0.0",
    "@typescript-eslint/parser": "^6.0.0",
    "@vitejs/plugin-react": "^4.0.3",
    "autoprefixer": "^10.4.16",
    "eslint": "^8.45.0",
    "eslint-plugin-react-hooks": "^4.6.0",
    "eslint-plugin-react-refresh": "^0.4.3",
    "postcss": "^8.4.31",
    "tailwindcss": "^3.3.5",
    "typescript": "^5.0.2",
    "vite": "^4.4.5"
  }
}
```

## File: frontend/postcss.config.js
```javascript
export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
}
```

## File: frontend/README.md
```markdown
# Youtube Clone with React Tailwind and TypeScript in Hindi | Youtube Clone Step by Step

Youtube Tutorial Link: https://youtu.be/TYP_j74A2P8

![Youtube Clone](public/YoutubeClone.png)

The YouTube Home Page Clone with React, Tailwind CSS, and TypeScript is a focused project that recreates the iconic landing page of the YouTube platform. Leveraging the power of React for dynamic UI components, Tailwind CSS for rapid and responsive styling, and TypeScript for type-safe code, this clone provides developers with an opportunity to dissect and recreate the familiar YouTube home page experience.

Developers can explore the intricacies of building a dynamic video grid, implementing features such as video thumbnails, titles, and view counts. The responsive design, facilitated by Tailwind CSS, ensures that the clone adapts seamlessly to various screen sizes, providing an authentic user experience.

By concentrating on the home page aspect, this project allows developers to delve into the core functionalities of a widely-used platform, honing their React skills while incorporating the benefits of TypeScript for a more robust codebase. Whether you're a beginner looking to grasp fundamental concepts or an experienced developer aiming to enhance your React proficiency, this YouTube Home Page Clone provides a focused and practical learning experience.
```

## File: frontend/tailwind.config.js
```javascript
import colors from "tailwindcss/colors"

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        secondary: {
          DEFAULT: colors.neutral[200],
          hover: colors.neutral[300],
          border: colors.neutral[400],
          text: colors.neutral[500],
          dark: colors.neutral[800],
          ["dark-hover"]: colors.neutral[900]
        }
      }
    },
  },
  plugins: [],
}
```

## File: frontend/tsconfig.json
```json
{
  "compilerOptions": {
    "target": "ES2020",
    "useDefineForClassFields": true,
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,

    /* Bundler mode */
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "react-jsx",

    /* Linting */
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["src"],
  "references": [{ "path": "./tsconfig.node.json" }]
}
```

## File: frontend/tsconfig.node.json
```json
{
  "compilerOptions": {
    "composite": true,
    "skipLibCheck": true,
    "module": "ESNext",
    "moduleResolution": "bundler",
    "allowSyntheticDefaultImports": true
  },
  "include": ["vite.config.ts"]
}
```

## File: frontend/vite.config.ts
```typescript
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
      '/media': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
})
```

## File: .dockerignore
```
backend/.venv
backend/media
backend/tmp
backend/__pycache__
frontend/node_modules
frontend/dist
.git
temp.bat
```

## File: admin_sync.bat
```batch
@echo off
cd /d "%~dp0"
backend\.venv\Scripts\python.exe -m backend.admin_sync
```

## File: docker-compose.yml
```yaml
services:
  yt-audio:
    build: .
    container_name: yt-audio-harjani
    restart: unless-stopped
    ports:
      - "8000:8000"
    volumes:
      - ./backend/media:/app/backend/media
```

## File: Dockerfile
```dockerfile
# Stage 1: Build Frontend
FROM node:20-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Backend + ffmpeg + yt-dlp + built frontend
FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY backend/ ./backend/
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

RUN mkdir -p /app/backend/media /app/backend/tmp

EXPOSE 8000

CMD ["uvicorn", "backend.server:app", "--host", "0.0.0.0", "--port", "8000"]
```

## File: push_yt.bat
```batch
@echo off
cd /d "%~dp0"
if "%~1"=="" (
  echo Usage: push_yt.bat "https://www.youtube.com/watch?v=..."
  exit /b 1
)
backend\.venv\Scripts\python.exe -m backend.push_to_cloudflare "%~1"
```

## File: README.md
```markdown
# YT Audio Offline (`yt.harjani.me`)

Low-power, offline-capable YouTube-style audio PWA built for continuous iPhone lock-screen playback.

## Architecture (No Laptop Tunneling Required)
- **Production Domain**: Configured for **`https://yt.harjani.me`** (via `frontend/src/config.ts` and `frontend/.env.production`).
- **Frontend**: React + Vite + Tailwind CSS + TypeScript (`constgenius/youtube_react_tailwind_ts` base) + `pwa-audio-player` (`SilentHoldKeeper`, `AudioCacheStorage`, `MediaSession`, `SleepTimerController`, and Service Worker `206 Partial Content` range slicing in `frontend/public/sw.js`).
- **Backend (`backend/server.py`)**: FastAPI + `yt-dlp` + `ffmpeg` + `Pillow`
  - Converts uploaded videos/audio into iOS-native AAC-LC (`audio.m4a`, 128 kbps, `+faststart`) + `cover.jpg`
  - Searches YouTube online (`yt-dlp`) and extracts `.m4a` + `cover.jpg` on demand
  - Serves `frontend/dist` and `/api/*` + `/media/*` on port `8000`

---

## Cloud Deployment on `yt.harjani.me` (24/7, Laptop Off)

Because the backend uses Python (`FastAPI`), `ffmpeg`, and `yt-dlp`, Cloudflare Pages/Workers alone cannot run `ffmpeg` or `yt-dlp`. Deploy the included **`Dockerfile`** to any cloud host / VPS (Oracle Free Tier, Hetzner, Railway, Fly.io, Render, DigitalOcean, etc.) and point Cloudflare DNS `yt.harjani.me` to it:

### Option A: All-in-One on `https://yt.harjani.me` (Recommended)
1. Deploy this repo with Docker (`docker compose up -d --build`) on your cloud server / PaaS (exposing port `8000`).
2. In **Cloudflare DNS** for `harjani.me`:
   - Add an `A` record (or `CNAME` for PaaS) for `yt` → your server IP/hostname with **Proxied (Orange Cloud)** enabled.
   - In **SSL/TLS**, use **Flexible** (if server listens on HTTP `8000` / port `80`) or **Full (Strict)** (if fronted by Nginx/Caddy/PaaS HTTPS).
   - *(Note: Cloudflare Free plan caps single HTTP upload bodies at 100 MB; `.m4a`/`.mp3` files or normal clips upload cleanly.)*
3. Open `https://yt.harjani.me` on your laptop to upload songs or fetch YouTube links, then shut down your laptop completely.

### Option B: Split Static Frontend (Cloudflare Pages) + Backend (`yt.harjani.me`)
If you host `frontend/dist` on **Cloudflare Pages** (e.g. `harjani.me` / `music.harjani.me`) and run only `backend/server.py` at `https://yt.harjani.me`:
- `frontend/.env.production` already sets `VITE_API_BASE_URL=https://yt.harjani.me`.
- Build command: `cd frontend && npm install && npm run build`
- Build output directory: `frontend/dist`
- Both `sw.js` and `server.py` CORS are preconfigured for `https://yt.harjani.me`.

---

## iPhone Setup ("Add to Home Screen")
1. Open `https://yt.harjani.me` in **Safari on iPhone**.
2. Tap **Share → Add to Home Screen** → open **YT Audio** from the Home Screen.
3. Tap **Save All to iPhone** to cache `.m4a` audio + `cover.jpg` locally on the iPhone.
4. Tap **Play All (Loop)** and lock the screen.
```

## File: start.bat
```batch
@echo off
setlocal
cd /d "%~dp0"

if not exist "backend\.venv\Scripts\python.exe" (
  echo Python venv not found. Run setup first or create backend\.venv.
  exit /b 1
)

if not exist "frontend\dist\index.html" (
  echo Building frontend...
  cd frontend
  call npm run build
  if errorlevel 1 exit /b 1
  cd ..
)

echo.
echo ========================================================
echo   YT Audio Offline Server starting on port 8000
echo   Local laptop URL:  http://localhost:8000
echo   For iPhone PWA, expose port 8000 over HTTPS using:
echo     cloudflared tunnel --url http://localhost:8000
echo   or Tailscale Serve:
echo     tailscale serve https / http://127.0.0.1:8000
echo ========================================================
echo.

backend\.venv\Scripts\python.exe -m uvicorn backend.server:app --host 0.0.0.0 --port 8000
```

## File: frontend/src/components/OnlinePlayerModal.tsx
```typescript
import { useState } from "react";
import { CheckCircle2, Loader2, Maximize2, Minimize2, Send, X } from "lucide-react";
import type { OnlineSearchResult } from "../types/media";

type OnlinePlayerModalProps = {
  item: OnlineSearchResult | null;
  isSaving: boolean;
  isRequested: boolean;
  onClose: () => void;
  onRequestSong: (item: OnlineSearchResult) => void;
};

export function OnlinePlayerModal({
  item,
  isSaving,
  isRequested,
  onClose,
  onRequestSong,
}: OnlinePlayerModalProps) {
  const [isPip, setIsPip] = useState(true);

  if (!item) return null;

  return (
    <div
      className={
        isPip
          ? "fixed right-3 bottom-[calc(70px+env(safe-area-inset-bottom))] md:bottom-4 z-40 w-[290px] sm:w-[340px] rounded-2xl bg-[#18181b] border border-neutral-700 overflow-hidden shadow-2xl"
          : "fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
      }
    >
      <div
        className={
          isPip
            ? "w-full"
            : "w-full max-w-2xl rounded-2xl bg-[#18181b] border border-neutral-800 overflow-hidden shadow-2xl"
        }
      >
        <div className="flex items-center justify-between px-3 py-2 border-b border-neutral-800">
          <div className="min-w-0 pr-2">
            <h3 className="text-xs sm:text-sm font-semibold text-white truncate">{item.title}</h3>
            {!isPip && (
              <p className="text-xs text-neutral-400 truncate">
                Online Preview (screen-on only) • {item.channel}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setIsPip((v) => !v)}
              title={isPip ? "Expand player" : "Minimize to PiP"}
              className="p-1.5 rounded-full hover:bg-neutral-800 text-neutral-300"
            >
              {isPip ? <Maximize2 className="w-4 h-4" /> : <Minimize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="p-1.5 rounded-full hover:bg-neutral-800 text-neutral-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="aspect-video w-full bg-black">
          <iframe
            key={item.youtubeId}
            className="w-full h-full"
            src={`https://www.youtube.com/embed/${encodeURIComponent(item.youtubeId)}?autoplay=1&playsinline=1&rel=0&enablejsapi=1`}
            title={item.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>

        <div className="p-2.5 flex items-center justify-between gap-2 bg-[#121214]">
          {!isPip && (
            <p className="text-xs text-neutral-400">
              Request this song to add it to the offline audio library.
            </p>
          )}
          <button
            type="button"
            disabled={isSaving || isRequested}
            onClick={() => onRequestSong(item)}
            className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
              isPip ? "w-full justify-center" : ""
            } ${
              isRequested
                ? "bg-amber-600/20 text-amber-300 border border-amber-500/30"
                : "bg-red-600 hover:bg-red-500 text-white"
            }`}
          >
            {isSaving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Sending...
              </>
            ) : isRequested ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                Requested
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                Request Mohit
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
```

## File: frontend/src/components/OnlineSearchSection.tsx
```typescript
import { Loader2, Play, CheckCircle2, Send, HardDrive } from "lucide-react";
import { formatDuration } from "../utils/formatDuration";
import type { LibraryTrack, OnlineSearchResult } from "../types/media";

type OnlineSearchSectionProps = {
  query: string;
  offlineMatches: LibraryTrack[];
  cachedIds: Set<string>;
  results: OnlineSearchResult[];
  isSearching: boolean;
  error: string | null;
  savingIds: Set<string>;
  savedYoutubeIds: Set<string>;
  requestedYoutubeIds: Set<string>;
  onPlayOfflineTrack: (track: LibraryTrack) => void;
  onPlayOnline: (item: OnlineSearchResult) => void;
  onRequestSong: (item: OnlineSearchResult) => void;
};

const VIEW_FORMATTER = Intl.NumberFormat(undefined, { notation: "compact" });

export function OnlineSearchSection({
  query,
  offlineMatches,
  cachedIds,
  results,
  isSearching,
  error,
  savingIds,
  savedYoutubeIds,
  requestedYoutubeIds,
  onPlayOfflineTrack,
  onPlayOnline,
  onRequestSong,
}: OnlineSearchSectionProps) {
  return (
    <div className="flex flex-col gap-6">
      {offlineMatches.length > 0 && (
        <div>
          <h2 className="text-sm font-semibold text-emerald-300 flex items-center gap-2 mb-3">
            <HardDrive className="w-4 h-4" />
            In Your Library / Offline ({offlineMatches.length})
          </h2>
          <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(260px,1fr))]">
            {offlineMatches.map((track) => {
              const isCached = cachedIds.has(track.id);
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => onPlayOfflineTrack(track)}
                  className="flex items-center gap-3 p-2.5 rounded-xl bg-[#18181b] hover:bg-[#222226] border border-emerald-500/30 text-left transition-colors"
                >
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    className="w-16 h-10 rounded-lg object-cover bg-neutral-900 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white truncate">{track.title}</div>
                    <div className="text-xs text-neutral-400 truncate">
                      {track.artist} • {isCached ? "Offline Ready (Screen-Off)" : "Library Audio"}
                    </div>
                  </div>
                  <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <Play className="w-3.5 h-3.5" fill="currentColor" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {isSearching && (
        <div className="py-12 flex flex-col items-center justify-center gap-3 text-neutral-400">
          <Loader2 className="w-8 h-8 animate-spin text-red-500" />
          <p className="text-sm">Searching YouTube for &ldquo;{query}&rdquo;...</p>
        </div>
      )}

      {!isSearching && error && offlineMatches.length === 0 && (
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-4 text-sm text-red-300">
          {error}
        </div>
      )}

      {!isSearching && !error && results.length === 0 && offlineMatches.length === 0 && (
        <div className="py-12 text-center text-neutral-400 text-sm">
          Use the search bar above to search offline songs or YouTube.
        </div>
      )}

      {!isSearching && results.length > 0 && (
        <div className="grid gap-4 grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
      {results.map((item) => {
        const isSaving = savingIds.has(item.youtubeId);
        const isSaved = savedYoutubeIds.has(item.youtubeId);
        const isRequested = requestedYoutubeIds.has(item.youtubeId);

        return (
          <div
            key={item.youtubeId}
            className="flex flex-col gap-2.5 rounded-xl bg-[#18181b] p-2 border border-neutral-800/80"
          >
            <button
              type="button"
              onClick={() => onPlayOnline(item)}
              className="relative aspect-video w-full overflow-hidden rounded-lg bg-neutral-900 group"
            >
              <img
                src={item.thumbnailUrl}
                alt={item.title}
                loading="lazy"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <div className="w-11 h-11 rounded-full bg-red-600 text-white flex items-center justify-center">
                  <Play className="w-5 h-5" fill="currentColor" />
                </div>
              </div>
              {item.duration > 0 && (
                <div className="absolute bottom-1.5 right-1.5 bg-black/80 text-white text-xs px-1.5 py-0.5 rounded">
                  {formatDuration(item.duration)}
                </div>
              )}
            </button>

            <div className="px-1 flex-1 flex flex-col justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#f1f1f1] line-clamp-2">{item.title}</h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  {item.channel}
                  {item.viewCount > 0 ? ` • ${VIEW_FORMATTER.format(item.viewCount)} views` : ""}
                </p>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onPlayOnline(item)}
                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#272727] hover:bg-[#3a3a3a] text-xs font-medium text-white flex items-center justify-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" />
                  Play
                </button>
                <button
                  type="button"
                  disabled={isSaving || isSaved || isRequested}
                  onClick={() => onRequestSong(item)}
                  className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    isSaved
                      ? "bg-emerald-600/20 text-emerald-300 border border-emerald-500/30"
                      : isRequested
                        ? "bg-amber-600/20 text-amber-300 border border-amber-500/30"
                        : "bg-red-600 hover:bg-red-500 text-white"
                  }`}
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Sending...
                    </>
                  ) : isSaved ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      In Library
                    </>
                  ) : isRequested ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Requested
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      Request Mohit
                    </>
                  )}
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
```

## File: frontend/src/components/TrackCard.tsx
```typescript
import { CheckCircle2, Download, ListPlus, Music2, Play, Trash2 } from "lucide-react";
import { formatDuration } from "../utils/formatDuration";
import { formatTimeAgo } from "../utils/formatTimeAgo";
import type { LibraryTrack } from "../types/media";

type TrackCardProps = {
  track: LibraryTrack;
  isOffline: boolean;
  isCaching: boolean;
  cacheProgress?: number;
  isActive: boolean;
  isPlaying: boolean;
  onPlay: (track: LibraryTrack) => void;
  onToggleOffline: (track: LibraryTrack) => void;
  onAddToPlaylist: (track: LibraryTrack) => void;
  onDeleteFromServer?: (track: LibraryTrack) => void;
};

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TrackCard({
  track,
  isOffline,
  isCaching,
  cacheProgress = 0,
  isActive,
  isPlaying,
  onPlay,
  onToggleOffline,
  onAddToPlaylist,
  onDeleteFromServer,
}: TrackCardProps) {
  const sizeLabel = formatFileSize(track.fileSize);

  return (
    <div
      className={`flex flex-col gap-2.5 rounded-xl p-1.5 transition-colors ${
        isActive ? "bg-[#222226] ring-1 ring-red-500/60" : "hover:bg-[#1a1a1d]"
      }`}
    >
      <button
        type="button"
        onClick={() => onPlay(track)}
        className="relative aspect-video w-full overflow-hidden rounded-xl bg-neutral-900 text-left group"
      >
        <img
          src={track.coverUrl}
          alt={track.title}
          loading="lazy"
          className="block w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
        />

        {/* Subtle play indicator */}
        <div
          className={`absolute inset-0 flex items-center justify-center bg-black/35 transition-opacity ${
            isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
          }`}
        >
          <div className="w-12 h-12 rounded-full bg-black/75 border border-white/20 flex items-center justify-center">
            <Play className={`w-5 h-5 text-white ${isActive && isPlaying ? "animate-pulse" : ""}`} fill="currentColor" />
          </div>
        </div>

        {/* Offline / Source badge */}
        <div className="absolute top-2 left-2 flex items-center gap-1.5">
          {isOffline ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/90 px-2 py-0.5 text-[11px] font-medium text-white shadow">
              <CheckCircle2 className="w-3 h-3" />
              Offline
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 text-[11px] font-medium text-neutral-200">
              Server Only
            </span>
          )}
        </div>

        {track.duration > 0 && (
          <div className="absolute bottom-1.5 right-1.5 bg-black/80 text-white text-xs font-medium px-1.5 py-0.5 rounded">
            {formatDuration(track.duration)}
          </div>
        )}
      </button>

      <div className="flex gap-2.5 items-start px-0.5">
        <div className="w-9 h-9 rounded-full bg-[#272727] flex items-center justify-center shrink-0 text-neutral-200">
          <Music2 className="w-4 h-4" />
        </div>

        <div className="flex-1 min-w-0">
          <button
            type="button"
            onClick={() => onPlay(track)}
            className="text-left font-semibold text-sm leading-snug text-[#f1f1f1] line-clamp-2 hover:text-white"
          >
            {track.title}
          </button>
          <div className="text-xs text-[#aaaaaa] mt-0.5 truncate">
            {track.artist || "Offline Audio"}
          </div>
          <div className="text-xs text-[#888888] flex items-center gap-1.5 mt-0.5">
            <span>{track.source === "youtube" ? "YouTube Audio" : "Uploaded"}</span>
            {sizeLabel && <span>• {sizeLabel}</span>}
            {track.createdAt > 0 && <span>• {formatTimeAgo(new Date(track.createdAt))}</span>}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={isCaching}
            onClick={() => onToggleOffline(track)}
            title={isOffline ? "Remove from iPhone offline cache" : "Save to iPhone offline cache"}
            className={`p-2 rounded-full transition-colors ${
              isOffline
                ? "text-emerald-400 hover:bg-emerald-500/15"
                : "text-neutral-300 hover:bg-[#272727]"
            }`}
          >
            {isCaching ? (
              <div className="relative w-7 h-7 flex items-center justify-center">
                <svg className="w-7 h-7 -rotate-90" viewBox="0 0 28 28">
                  <circle
                    cx="14"
                    cy="14"
                    r="11"
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity="0.2"
                    strokeWidth="2.5"
                  />
                  <circle
                    cx="14"
                    cy="14"
                    r="11"
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 11}
                    strokeDashoffset={2 * Math.PI * 11 * (1 - Math.min(100, cacheProgress) / 100)}
                  />
                </svg>
                <span className="absolute text-[8px] font-bold text-emerald-300 tabular-nums">
                  {cacheProgress}%
                </span>
              </div>
            ) : isOffline ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <Download className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onAddToPlaylist(track)}
            title="Add to playlist"
            className="p-2 rounded-full text-neutral-300 hover:bg-[#272727] transition-colors"
          >
            <ListPlus className="w-4 h-4" />
          </button>

          {onDeleteFromServer && (
            <button
              type="button"
              onClick={() => onDeleteFromServer(track)}
              title="Delete from laptop server"
              className="p-2 rounded-full text-neutral-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
```

## File: frontend/src/types/media.ts
```typescript
export interface LibraryTrack {
  id: string;
  title: string;
  artist: string;
  duration: number;
  audioUrl: string;
  coverUrl: string;
  source: 'upload' | 'youtube';
  category: string;
  createdAt: number;
  fileSize?: number;
  youtubeId?: string;
  sourceUrl?: string;
}

export interface OnlineSearchResult {
  youtubeId: string;
  title: string;
  channel: string;
  duration: number;
  thumbnailUrl: string;
  url: string;
  viewCount: number;
}

export type ActiveTab = 'home' | 'search' | 'playlists' | 'offline';

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface SongRequest {
  id: string;
  youtube_id: string;
  title: string;
  channel: string;
  url: string;
  thumbnail_url: string;
  duration: number;
  status: 'pending' | 'approved' | 'done' | 'rejected';
  created_at: number;
}
```

## File: frontend/src/config.ts
```typescript
const DEFAULT_PROD_BACKEND = "https://yt.harjani.me";

function resolveApiBase(): string {
  const envBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    // Same-origin when served directly from yt.harjani.me, admin.yt.harjani.me, or localhost dev proxy
    if (
      host === "yt.harjani.me" ||
      host === "admin.yt.harjani.me" ||
      host === "localhost" ||
      host === "127.0.0.1"
    ) {
      return "";
    }
  }
  if (envBase) {
    return envBase.replace(/\/+$/, "");
  }
  return import.meta.env.PROD ? DEFAULT_PROD_BACKEND : "";
}

export const API_BASE_URL = resolveApiBase();

export const IS_ADMIN_HOST =
  typeof window !== "undefined" &&
  (window.location.hostname === "admin.yt.harjani.me" ||
    window.location.search.includes("admin=1"));

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export function resolveMediaUrl(path: string): string {
  if (!path) return path;
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
```

## File: .gitignore
```
# Python / Virtualenv / Media
backend/.venv/
backend/media/
backend/tmp/
backend/__pycache__/
extractor/__pycache__/
*.pyc
*.pyo

# Node / Vite / Build outputs
frontend/node_modules/
frontend/dist/
*.tsbuildinfo

# Cloudflare / Wrangler
.wrangler/

# Logs, OS, & temporary scripts
temp.bat
*.log
.DS_Store
Thumbs.db
.env.local
.env.*.local
```

## File: wrangler.jsonc
```json
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "yt-audio-harjani",
  "main": "worker/src/index.ts",
  "compatibility_date": "2025-05-01",
  "workers_dev": true,
  "routes": [
    {
      "pattern": "yt.harjani.me",
      "custom_domain": true
    },
    {
      "pattern": "admin.yt.harjani.me",
      "custom_domain": true
    }
  ],
  "assets": {
    "directory": "./frontend/dist",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api/*", "/media/*"]
  },
  "d1_databases": [
    {
      "binding": "yt_audio_db",
      "database_name": "yt-audio-db",
      "database_id": "fb0a5259-b821-45ae-b870-e18564ad7670"
    }
  ],
  "kv_namespaces": [
    {
      "binding": "YT_AUDIO_KV",
      "id": "d5f841758c0e426f81aae6292c3ade0d"
    }
  ]
}
```

## File: backend/push_to_cloudflare.py
```python
import json
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

from backend.server import _normalize_cover_jpg, _probe_duration, _generate_fallback_cover

CLOUD_ENDPOINT = "https://yt.harjani.me/api/upload"


def push_youtube_url(yt_url: str) -> None:
    yt_dlp_bin = shutil.which("yt-dlp")
    ffmpeg_bin = shutil.which("ffmpeg")
    if not yt_dlp_bin or not ffmpeg_bin:
        raise RuntimeError("Both yt-dlp and ffmpeg must be installed on PATH.")

    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        res = subprocess.run(
            [
                yt_dlp_bin,
                "--no-playlist",
                "--rm-cache-dir",
                "--force-ipv4",
                "--js-runtimes",
                "node",
                "-f",
                "bestaudio/best",
                "--extract-audio",
                "--audio-format",
                "m4a",
                "--audio-quality",
                "128K",
                "--write-thumbnail",
                "--convert-thumbnails",
                "jpg",
                "--write-info-json",
                "--no-warnings",
                "-o",
                str(work / "audio.%(ext)s"),
                yt_url,
            ],
            check=False,
        )
        if res.returncode != 0:
            raise RuntimeError("yt-dlp download failed.")

        m4a = next(work.glob("*.m4a"), None)
        if not m4a:
            raise RuntimeError("No .m4a produced.")

        fast_m4a = work / "audio_fast.m4a"
        subprocess.run(
            [ffmpeg_bin, "-y", "-i", str(m4a), "-c:a", "copy", "-movflags", "+faststart", str(fast_m4a)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
        final_audio = fast_m4a if fast_m4a.exists() else m4a

        info = {}
        info_file = next(work.glob("*.info.json"), None)
        if info_file:
            info = json.loads(info_file.read_text(encoding="utf-8"))

        title = info.get("title") or "YouTube Audio"
        artist = info.get("uploader") or info.get("channel") or "YouTube"
        yt_id = info.get("id") or ""
        duration = int(round(float(info.get("duration") or 0))) or _probe_duration(final_audio)

        cover_jpg = work / "cover.jpg"
        thumb = next(
            (p for ext in ("*.jpg", "*.jpeg", "*.webp", "*.png") for p in work.glob(ext)),
            None,
        )
        if not (thumb and _normalize_cover_jpg(thumb, cover_jpg)):
            _generate_fallback_cover(cover_jpg, title, artist)

        import httpx

        file_size = final_audio.stat().st_size
        chunk_size = 4 * 1024 * 1024  # 4 MiB

        if file_size <= 10 * 1024 * 1024:
            with final_audio.open("rb") as af, cover_jpg.open("rb") as cf:
                resp = httpx.post(
                    CLOUD_ENDPOINT,
                    files={
                        "file": ("audio.m4a", af, "audio/mp4"),
                        "cover": ("cover.jpg", cf, "image/jpeg"),
                    },
                    data={
                        "title": title,
                        "artist": artist,
                        "duration": str(duration),
                        "source": "youtube",
                        "youtubeId": yt_id,
                        "sourceUrl": yt_url,
                    },
                    timeout=120.0,
                )
                resp.raise_for_status()
                print("Uploaded to yt.harjani.me:", resp.json()["track"]["title"])
        else:
            track_id = f"yt_{yt_id}" if yt_id else f"upl_{duration}"
            chunk_count = (file_size + chunk_size - 1) // chunk_size
            with final_audio.open("rb") as af:
                for idx in range(chunk_count):
                    print(f"   Uploading chunk {idx + 1}/{chunk_count}...", flush=True)
                    chunk_bytes = af.read(chunk_size)
                    c_resp = httpx.post(
                        "https://yt.harjani.me/api/upload-chunk",
                        files={"chunk": ("chunk.bin", chunk_bytes, "application/octet-stream")},
                        data={"trackId": track_id, "chunkIndex": str(idx)},
                        timeout=120.0,
                    )
                    c_resp.raise_for_status()

            with cover_jpg.open("rb") as cf:
                fin_resp = httpx.post(
                    "https://yt.harjani.me/api/upload-complete",
                    files={"cover": ("cover.jpg", cf, "image/jpeg")},
                    data={
                        "trackId": track_id,
                        "title": title,
                        "artist": artist,
                        "duration": str(duration),
                        "fileSize": str(file_size),
                        "chunkCount": str(chunk_count),
                        "source": "youtube",
                        "youtubeId": yt_id,
                        "sourceUrl": yt_url,
                        "audioMime": "audio/mp4",
                    },
                    timeout=120.0,
                )
                fin_resp.raise_for_status()
                print("Uploaded (chunked) to yt.harjani.me:", fin_resp.json()["track"]["title"])


def push_playlist_or_url(target_url: str) -> None:
    if "list=" in target_url or "/playlist" in target_url:
        yt_dlp_bin = shutil.which("yt-dlp")
        if not yt_dlp_bin:
            raise RuntimeError("yt-dlp must be installed on PATH.")
        res = subprocess.run(
            [yt_dlp_bin, "--flat-playlist", "--dump-single-json", "--no-warnings", target_url],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            check=False,
        )
        if res.returncode == 0 and res.stdout:
            data = json.loads(res.stdout)
            entries = data.get("entries") or []
            if entries:
                print(f"Found {len(entries)} track(s) in playlist. Uploading...")
                for i, entry in enumerate(entries, 1):
                    vid = entry.get("id")
                    v_url = entry.get("url") or (f"https://www.youtube.com/watch?v={vid}" if vid else "")
                    if not v_url:
                        continue
                    print(f"[{i}/{len(entries)}] {entry.get('title') or v_url}")
                    try:
                        push_youtube_url(v_url)
                    except Exception as exc:
                        print(f"   Skipped ({v_url}): {exc}")
                return
    push_youtube_url(target_url)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: push_yt.bat <YOUTUBE_URL_OR_PLAYLIST>")
        sys.exit(1)
    push_playlist_or_url(sys.argv[1])
```

## File: frontend/src/hooks/useYouTubeAudioPlayer.ts
```typescript
import { useCallback, useEffect, useState } from 'react';
import {
  createPwaPlayer,
  type PlayMode,
  type PwaPlayer,
  type PwaPlayerState,
  type Track,
} from 'pwa-audio-player';
import type { LibraryTrack } from '../types/media';

let sharedPlayer: PwaPlayer | null = null;
const LAST_PLAYED_KEY = 'yt_audio_last_played_v1';

export interface LastPlayedInfo {
  trackId: string;
  currentTime: number;
}

export function readLastPlayed(): LastPlayedInfo | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LAST_PLAYED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.trackId) {
      return {
        trackId: String(parsed.trackId),
        currentTime: Number(parsed.currentTime || 0),
      };
    }
  } catch {
    // ignore
  }
  return null;
}

function toPwaTrack(item: LibraryTrack): Track {
  return {
    id: item.id,
    title: item.title,
    artist: item.artist || 'Offline Library',
    album: 'YT Audio Offline',
    src: item.audioUrl,
    artwork: [
      {
        src: item.coverUrl,
        sizes: '512x512',
        type: 'image/jpeg',
      },
    ],
    duration: item.duration || undefined,
  };
}

function getSharedPlayer(): PwaPlayer {
  if (!sharedPlayer) {
    sharedPlayer = createPwaPlayer({
      initialQueue: [],
      initialIndex: 0,
      initialMode: 'loop',
      keepAlive: {
        strategy: 'auto',
        hardPauseTimeoutMs: 0,
      },
      preloadAdjacent: true,
      precacheNext: true,
      enforceTrackNavigation: true,
      enableLockscreenLyrics: false,
      interruptionRecovery: true,
      autoSkipOnError: true,
    });
  }
  return sharedPlayer;
}

export function useYouTubeAudioPlayer() {
  const [player] = useState<PwaPlayer>(() => getSharedPlayer());
  const [state, setState] = useState<PwaPlayerState>(() => player.getState());
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number>(0);
  const [sleepEndOfTrack, setSleepEndOfTrack] = useState<boolean>(false);

  useEffect(() => {
    let lastSavedAt = 0;
    const unsubscribePlayer = player.subscribe((nextState) => {
      setState(nextState);
      if (nextState.currentTrack && typeof localStorage !== 'undefined') {
        const now = Date.now();
        if (now - lastSavedAt > 3000) {
          lastSavedAt = now;
          try {
            localStorage.setItem(
              LAST_PLAYED_KEY,
              JSON.stringify({
                trackId: String(nextState.currentTrack.id),
                currentTime: Math.floor(nextState.currentTime || 0),
              })
            );
          } catch {
            // ignore
          }
        }
      }
    });
    const unsubscribeTimer = player.getSleepTimer().subscribe((timerState) => {
      setSleepRemainingSec(timerState.remainingSeconds);
      setSleepEndOfTrack(timerState.option === 'endOfTrack');
      if (
        typeof timerState.option === 'number' &&
        timerState.option > 0 &&
        timerState.remainingSeconds > 0 &&
        timerState.remainingSeconds <= 10
      ) {
        player.setVolume(Math.max(0.05, timerState.remainingSeconds / 10));
      } else if (!timerState.isActive) {
        player.setVolume(1.0);
      }
    });
    return () => {
      unsubscribePlayer();
      unsubscribeTimer();
    };
  }, [player]);

  const playTrack = useCallback(
    (track: LibraryTrack, queueTracks: LibraryTrack[]) => {
      const list = queueTracks.length > 0 ? queueTracks : [track];
      const idx = Math.max(
        0,
        list.findIndex((t) => t.id === track.id)
      );
      player.setQueue(list.map(toPwaTrack), idx, true);
    },
    [player]
  );

  const playAllLoop = useCallback(
    (queueTracks: LibraryTrack[]) => {
      if (queueTracks.length === 0) return;
      player.setPlayMode('loop');
      player.setQueue(queueTracks.map(toPwaTrack), 0, true);
    },
    [player]
  );

  const cyclePlayMode = useCallback(() => {
    const order: PlayMode[] = ['loop', 'shuffle', 'single', 'sequence'];
    const idx = order.indexOf(state.playMode);
    player.setPlayMode(order[(idx + 1) % order.length]);
  }, [player, state.playMode]);

  const setSleepMinutes = useCallback(
    (minutes: number) => {
      const timer = player.getSleepTimer();
      if (minutes <= 0) {
        timer.cancelTimer();
        return;
      }
      timer.setTimer(minutes);
    },
    [player]
  );

  const toggleSleepEndOfTrack = useCallback(() => {
    const timer = player.getSleepTimer();
    if (timer.isEndOfTrack()) {
      timer.cancelTimer();
    } else {
      timer.setTimer('endOfTrack');
    }
  }, [player]);

  const resumeTrack = useCallback(
    (track: LibraryTrack, queueTracks: LibraryTrack[], positionSec: number) => {
      const list = queueTracks.length > 0 ? queueTracks : [track];
      const idx = Math.max(
        0,
        list.findIndex((t) => t.id === track.id)
      );
      player.setQueue(list.map(toPwaTrack), idx, true);
      if (positionSec > 2) {
        setTimeout(() => player.seek(positionSec), 350);
      }
    },
    [player]
  );

  return {
    state,
    playTrack,
    resumeTrack,
    playAllLoop,
    toggle: () => player.toggle(),
    play: () => player.play(),
    pause: () => player.pause(),
    next: () => player.next(),
    prev: () => player.prev(),
    seek: (sec: number) => player.seek(sec),
    cyclePlayMode,
    setPlayMode: (mode: PlayMode) => player.setPlayMode(mode),
    setSleepMinutes,
    toggleSleepEndOfTrack,
    sleepRemainingSec,
    sleepEndOfTrack,
  };
}
```

## File: frontend/src/services/api.ts
```typescript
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
```

## File: frontend/src/services/offlineLibrary.ts
```typescript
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
  isAudioUrl: (url: string) => /\.(m4a|mp3|aac|wav)(\?.*)?$/i.test(url) || url.includes('/audio.m4a'),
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
```

## File: worker/src/index.ts
```typescript
export interface Env {
  ASSETS: Fetcher;
  yt_audio_db: D1Database;
  YT_AUDIO_KV: KVNamespace;
  EXTRACTOR_URL?: string;
  EXTRACTOR_SECRET?: string;
  ADMIN_PIN?: string;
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
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    duration: row.duration,
    audioUrl: `/media/${row.id}/audio.m4a`,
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
            await env.YT_AUDIO_KV.put(`media:${trackId}:cover`, coverBytes);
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

        const chunkCount = Math.ceil(bytes.byteLength / CHUNK_SIZE);
        const kvWrites: Promise<void>[] = [];
        for (let i = 0; i < chunkCount; i++) {
          const slice = bytes.subarray(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
          kvWrites.push(env.YT_AUDIO_KV.put(`media:${trackId}:chunk:${i}`, slice));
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
            kvWrites.push(env.YT_AUDIO_KV.put(`media:${trackId}:cover`, coverBytes));
          }
        }

        await Promise.all(kvWrites);

        const audioMime = fileObj.type || (fileObj.name.toLowerCase().endsWith(".mp3") ? "audio/mpeg" : "audio/mp4");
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

        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            try {
              for (let idx = firstChunk; idx <= lastChunk; idx++) {
                const buf = await env.YT_AUDIO_KV.get(`media:${tid}:chunk:${idx}`, "arrayBuffer");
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
          const buf = await env.YT_AUDIO_KV.get(`media:${tid}:cover`, "arrayBuffer");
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
```

## File: worker/schema.sql
```sql
CREATE TABLE IF NOT EXISTS tracks (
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
);

CREATE INDEX IF NOT EXISTS idx_tracks_created_at ON tracks(created_at DESC);

CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  youtube_id TEXT NOT NULL,
  title TEXT NOT NULL,
  channel TEXT NOT NULL,
  url TEXT NOT NULL,
  thumbnail_url TEXT NOT NULL,
  duration INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_requests_status_created ON requests(status, created_at DESC);

CREATE TABLE IF NOT EXISTS playlists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  track_ids TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
```

## File: frontend/src/App.tsx
```typescript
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
                  <div className="mb-4 rounded-xl bg-emerald-950/30 border border-emerald-800/40 p-3 text-xs text-emerald-200 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <strong>iPhone Continuous Playback Tip:</strong> On iOS Safari, tap Share →
                      &ldquo;Add to Home Screen&rdquo;. Open from the Home Screen icon, tap{' '}
                      <strong>Play All (Loop)</strong>, and lock the screen—tracks are pre-cached
                      as lightweight AAC (.m4a) audio for minimal battery use.
                    </div>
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
```
