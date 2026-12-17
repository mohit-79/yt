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
