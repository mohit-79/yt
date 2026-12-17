const DEFAULT_PROD_BACKEND = "https://yt.harjani.me";

function resolveApiBase(): string {
  const envBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    // Same-origin when served directly from yt.harjani.me or localhost dev proxy
    if (host === "yt.harjani.me" || host === "localhost" || host === "127.0.0.1") {
      return "";
    }
  }
  if (envBase) {
    return envBase.replace(/\/+$/, "");
  }
  return import.meta.env.PROD ? DEFAULT_PROD_BACKEND : "";
}

export const API_BASE_URL = resolveApiBase();

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

export function resolveMediaUrl(path: string): string {
  if (!path) return path;
  if (/^https?:\/\//i.test(path)) return path;
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
