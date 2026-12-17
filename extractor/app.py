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
