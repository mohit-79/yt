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
