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
