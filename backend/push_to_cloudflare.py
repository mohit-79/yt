import json
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor, as_completed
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
                "bestaudio[ext=m4a]/bestaudio/best",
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
            hls_dir = work / "hls"
            hls_dir.mkdir(exist_ok=True)
            subprocess.run(
                [
                    ffmpeg_bin,
                    "-y",
                    "-i",
                    str(final_audio),
                    "-c:a",
                    "copy",
                    "-f",
                    "hls",
                    "-hls_time",
                    "10",
                    "-hls_playlist_type",
                    "vod",
                    "-hls_segment_filename",
                    str(hls_dir / "seg_%04d.ts"),
                    str(hls_dir / "index.m3u8"),
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=True,
            )

            hls_files = [hls_dir / "index.m3u8"] + sorted(hls_dir.glob("seg_*.ts"))
            total_hls = len(hls_files)
            done_hls = 0

            def _upload_hls(hf: Path) -> None:
                for attempt in range(3):
                    try:
                        with hf.open("rb") as hfh:
                            c_resp = httpx.post(
                                "https://yt.harjani.me/api/upload-hls-segment",
                                files={"file": (hf.name, hfh, "application/octet-stream")},
                                data={"trackId": track_id, "name": hf.name},
                                timeout=120.0,
                            )
                            c_resp.raise_for_status()
                        return
                    except httpx.HTTPError:
                        if attempt == 2:
                            raise

            with ThreadPoolExecutor(max_workers=4) as pool:
                futures = [pool.submit(_upload_hls, hf) for hf in hls_files]
                for fut in as_completed(futures):
                    fut.result()
                    done_hls += 1
                    if done_hls % 20 == 0 or done_hls == total_hls:
                        print(f"   Uploaded HLS {done_hls}/{total_hls}...", flush=True)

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
                        "chunkCount": str(len(hls_files)),
                        "source": "youtube",
                        "youtubeId": yt_id,
                        "sourceUrl": yt_url,
                        "audioMime": "application/vnd.apple.mpegurl",
                    },
                    timeout=120.0,
                )
                fin_resp.raise_for_status()
                print("Uploaded (HLS) to yt.harjani.me:", fin_resp.json()["track"]["title"])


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
