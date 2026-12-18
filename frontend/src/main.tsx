import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

const APP_VERSION = "2026-12-18-v5";
const VERSION_KEY = "yt_audio_app_version";

async function ensureLatestOneTime(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const prev = localStorage.getItem(VERSION_KEY);
    if (prev !== APP_VERSION) {
      localStorage.setItem(VERSION_KEY, APP_VERSION);
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.startsWith("yt-audio-shell-"))
            .map((k) => caches.delete(k))
        );
      }
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update().catch(() => {});
      }
      if (prev !== null) {
        window.location.reload();
      }
    }
  } catch {
    // ignore
  }
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => ensureLatestOneTime())
      .catch((err) => {
        console.warn("Service worker registration failed:", err);
      });
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
