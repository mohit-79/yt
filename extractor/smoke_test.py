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
