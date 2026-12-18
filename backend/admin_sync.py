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
