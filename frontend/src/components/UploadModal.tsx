import { useState, type FormEvent } from "react";
import { Link2, Loader2, Upload, X } from "lucide-react";
import { Button } from "./Button";
import { fetchYouTubeToLibrary, uploadMediaToLibrary } from "../services/api";
import { prepareAudioForCloudUpload } from "../utils/browserMediaPrep";
import type { LibraryTrack } from "../types/media";

type UploadModalProps = {
  open: boolean;
  onClose: () => void;
  onTrackAdded: (track: LibraryTrack, autoCache: boolean) => Promise<void>;
};

export function UploadModal({ open, onClose, onTrackAdded }: UploadModalProps) {
  const [mode, setMode] = useState<"upload" | "youtube">("upload");
  const [file, setFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [ytUrl, setYtUrl] = useState("");
  const [autoCache, setAutoCache] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const resetForm = () => {
    setFile(null);
    setCoverFile(null);
    setTitle("");
    setArtist("");
    setYtUrl("");
    setStatusText("");
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    setStatusText("");

    try {
      let created: LibraryTrack;
      if (mode === "upload") {
        if (!file) {
          throw new Error("Please select a video or audio file first.");
        }
        const prepared = await prepareAudioForCloudUpload(file, setStatusText);
        setStatusText("Uploading to Cloudflare...");
        const formData = new FormData();
        formData.append("file", prepared.audioFile);
        formData.append("title", title);
        formData.append("artist", artist || "My Uploads");
        formData.append("duration", String(prepared.duration || 0));
        const finalCover = coverFile || prepared.coverFile;
        if (finalCover) {
          formData.append("cover", finalCover);
        }
        created = await uploadMediaToLibrary(formData);
      } else {
        if (!ytUrl.trim()) {
          throw new Error("Please paste a YouTube URL.");
        }
        setStatusText("Requesting YouTube audio extraction...");
        created = await fetchYouTubeToLibrary({
          url: ytUrl.trim(),
          title: title.trim() || undefined,
          artist: artist.trim() || undefined,
        });
      }

      await onTrackAdded(created, autoCache);
      resetForm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add media");
    } finally {
      setBusy(false);
      setStatusText("");
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#18181b] border border-neutral-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-800">
          <h2 className="font-semibold text-base text-white">Add Audio to Library</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="p-1.5 rounded-full hover:bg-neutral-800 text-neutral-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switch */}
        <div className="grid grid-cols-2 gap-2 p-3 bg-[#121214] border-b border-neutral-800">
          <button
            type="button"
            onClick={() => {
              setMode("upload");
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition-colors ${
              mode === "upload" ? "bg-[#f1f1f1] text-[#0f0f0f]" : "bg-[#272727] text-neutral-300"
            }`}
          >
            <Upload className="w-4 h-4" />
            Laptop File
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("youtube");
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition-colors ${
              mode === "youtube" ? "bg-[#f1f1f1] text-[#0f0f0f]" : "bg-[#272727] text-neutral-300"
            }`}
          >
            <Link2 className="w-4 h-4" />
            YouTube Link
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 flex flex-col gap-3.5">
          {mode === "upload" ? (
            <>
              <div>
                <label className="block text-xs text-neutral-400 mb-1">
                  Video or Audio File (.mp4, .mov, .mp3, .m4a, .wav)
                </label>
                <input
                  type="file"
                  accept="video/*,audio/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setFile(f);
                    if (f && !title) {
                      setTitle(f.name.replace(/\.[^.]+$/, ""));
                    }
                  }}
                  className="w-full text-sm text-neutral-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-[#272727] file:text-white hover:file:bg-[#3a3a3a]"
                />
                <p className="text-[11px] text-neutral-500 mt-1">
                  Videos are converted to lightweight .m4a + thumbnail in your browser before uploading to Cloudflare.
                </p>
              </div>

              <div>
                <label className="block text-xs text-neutral-400 mb-1">
                  Optional Cover Image (.jpg, .png) — auto-captured from video if empty
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setCoverFile(e.target.files?.[0] || null)}
                  className="w-full text-sm text-neutral-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-[#272727] file:text-white hover:file:bg-[#3a3a3a]"
                />
              </div>
            </>
          ) : (
            <div>
              <label className="block text-xs text-neutral-400 mb-1">YouTube Video URL</label>
              <input
                type="url"
                placeholder="https://www.youtube.com/watch?v=..."
                value={ytUrl}
                onChange={(e) => setYtUrl(e.target.value)}
                className="w-full rounded-lg bg-[#0f0f0f] border border-neutral-700 px-3 py-2 text-sm text-white focus:border-red-500 outline-none"
              />
              <p className="text-[11px] text-neutral-500 mt-1">
                Tip: On Cloudflare Workers Free tier, run <code>push_yt.bat &quot;URL&quot;</code> on your laptop once to extract via yt-dlp and push straight to yt.harjani.me.
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-neutral-400 mb-1">Title (optional)</label>
              <input
                type="text"
                placeholder="Song title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg bg-[#0f0f0f] border border-neutral-700 px-3 py-2 text-sm text-white focus:border-red-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-400 mb-1">Artist / Channel</label>
              <input
                type="text"
                placeholder="My Uploads"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                className="w-full rounded-lg bg-[#0f0f0f] border border-neutral-700 px-3 py-2 text-sm text-white focus:border-red-500 outline-none"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-neutral-300 select-none cursor-pointer">
            <input
              type="checkbox"
              checked={autoCache}
              onChange={(e) => setAutoCache(e.target.checked)}
              className="accent-red-600 rounded"
            />
            Immediately save to this device&apos;s offline cache after upload
          </label>

          {error && (
            <div className="rounded-lg bg-red-500/15 border border-red-500/30 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" disabled={busy} className="px-4 flex items-center gap-2">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {busy ? statusText || "Processing..." : mode === "upload" ? "Convert & Upload" : "Fetch Audio"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
