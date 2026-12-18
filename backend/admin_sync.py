import os
from concurrent.futures import ThreadPoolExecutor, as_completed
import httpx

from backend.push_to_cloudflare import push_youtube_url

BASE = "https://yt.harjani.me"
ADMIN_PIN = os.getenv("ADMIN_PIN", "anjali2026").strip()


def _sync_one(req: dict) -> None:
    req_id = req["id"]
    title = req["title"]
    url = req["url"]
    print(f"-> Syncing: {title}", flush=True)
    try:
        push_youtube_url(url)
        httpx.post(
            f"{BASE}/api/requests/{req_id}/status",
            headers={"X-Admin-Pin": ADMIN_PIN} if ADMIN_PIN else {},
            json={"status": "done"},
            timeout=30.0,
        ).raise_for_status()
        print(f"   Done: {title}", flush=True)
    except Exception as exc:
        print(f"   Failed ({title}): {exc}", flush=True)


def main() -> None:
    res = httpx.get(f"{BASE}/api/requests", params={"status": "approved"}, timeout=30.0)
    res.raise_for_status()
    approved = res.json().get("requests", [])
    if not approved:
        print("No approved song requests waiting.")
        return

    print(f"Found {len(approved)} approved song(s). Syncing 3 at a time...", flush=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        futures = [pool.submit(_sync_one, req) for req in approved]
        for fut in as_completed(futures):
            fut.result()


if __name__ == "__main__":
    main()
