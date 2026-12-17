import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile, toBlobURL } from "@ffmpeg/util";

let ffmpegInstance: FFmpeg | null = null;
let ffmpegLoadPromise: Promise<FFmpeg> | null = null;

async function getFFmpeg(): Promise<FFmpeg> {
  if (ffmpegInstance) return ffmpegInstance;
  if (!ffmpegLoadPromise) {
    ffmpegLoadPromise = (async () => {
      const ff = new FFmpeg();
      const baseURL = "https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm";
      await ff.load({
        coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, "text/javascript"),
        wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, "application/wasm"),
      });
      ffmpegInstance = ff;
      return ff;
    })();
  }
  return ffmpegLoadPromise;
}

export async function probeMediaDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const isVideo = file.type.startsWith("video/");
    const el = document.createElement(isVideo ? "video" : "audio");
    const url = URL.createObjectURL(file);
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      const d = Number.isFinite(el.duration) ? Math.round(el.duration) : 0;
      URL.revokeObjectURL(url);
      resolve(d);
    };
    el.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(0);
    };
    el.src = url;
  });
}

export async function captureVideoThumbnail(file: File): Promise<File | null> {
  if (!file.type.startsWith("video/")) return null;
  return new Promise((resolve) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";

    const cleanup = () => URL.revokeObjectURL(url);

    video.onloadeddata = () => {
      const target = Math.min(3, Math.max(0, (video.duration || 0) * 0.2));
      video.currentTime = target;
    };

    video.onseeked = () => {
      try {
        const w = Math.min(720, video.videoWidth || 720);
        const h = video.videoHeight ? Math.round((w / video.videoWidth) * video.videoHeight) : 405;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          cleanup();
          resolve(null);
          return;
        }
        ctx.drawImage(video, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            cleanup();
            if (!blob) {
              resolve(null);
              return;
            }
            resolve(new File([blob], "cover.jpg", { type: "image/jpeg" }));
          },
          "image/jpeg",
          0.86
        );
      } catch {
        cleanup();
        resolve(null);
      }
    };

    video.onerror = () => {
      cleanup();
      resolve(null);
    };

    video.src = url;
  });
}

export async function prepareAudioForCloudUpload(
  file: File,
  onStatus?: (msg: string) => void
): Promise<{ audioFile: File; coverFile: File | null; duration: number }> {
  onStatus?.("Inspecting media...");
  const duration = await probeMediaDuration(file);
  const coverFile = await captureVideoThumbnail(file);

  const lower = file.name.toLowerCase();
  const isAlreadyIosAudio =
    lower.endsWith(".m4a") ||
    lower.endsWith(".mp3") ||
    file.type === "audio/mp4" ||
    file.type === "audio/x-m4a" ||
    file.type === "audio/mpeg";

  if (isAlreadyIosAudio) {
    return { audioFile: file, coverFile, duration };
  }

  // Convert video or other audio formats into lightweight AAC .m4a in-browser
  onStatus?.("Loading in-browser audio converter...");
  const ff = await getFFmpeg();
  const extMatch = file.name.match(/\.[^.]+$/);
  const inputName = `input${extMatch ? extMatch[0] : ".mp4"}`;
  const outputName = "audio.m4a";

  onStatus?.("Extracting lightweight .m4a audio...");
  await ff.writeFile(inputName, await fetchFile(file));
  const exitCode = await ff.exec([
    "-i",
    inputName,
    "-vn",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-movflags",
    "+faststart",
    outputName,
  ]);

  if (exitCode !== 0) {
    await ff.deleteFile(inputName).catch(() => {});
    throw new Error("In-browser audio conversion failed. Try uploading an .m4a or .mp3 file.");
  }

  const data = await ff.readFile(outputName);
  await ff.deleteFile(inputName).catch(() => {});
  await ff.deleteFile(outputName).catch(() => {});

  const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new TextEncoder().encode(String(data));
  const audioFile = new File([bytes], "audio.m4a", { type: "audio/mp4" });
  return { audioFile, coverFile, duration };
}
