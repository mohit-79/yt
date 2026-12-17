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


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: push_yt.bat <YOUTUBE_URL>")
        sys.exit(1)
    push_youtube_url(sys.argv[1])
