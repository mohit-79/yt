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
