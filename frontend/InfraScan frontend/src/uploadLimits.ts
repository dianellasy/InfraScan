// Larger photos are shrunk in the browser before upload (see prepareImage.ts),
// so this is only the size the browser is asked to open.
const MAX_PHOTO_BYTES = 50_000_000;
const MAX_VIDEO_BYTES = 1_000_000_000;

// Browser-side convenience only; the server detects the type from the bytes.
export const isVideoFile = (file: File) =>
  /\.mp4$/i.test(file.name) || file.type === "video/mp4";

export function formatSize(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${+(bytes / 1_000_000_000).toFixed(2)} GB`;
  if (bytes >= 1_000_000) return `${+(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

/** Why this file can't be uploaded, or "" if it can. */
export function fileProblem(file: File): string {
  if (!/\.(jpe?g|png|webp|mp4)$/i.test(file.name)) {
    return `"${file.name}" can't be uploaded. Choose a .jpg, .jpeg, .png, .webp, or .mp4 file. HEIC photos need to be saved as JPEG first.`;
  }
  if (isVideoFile(file) && file.size > MAX_VIDEO_BYTES) {
    return `This video is too big (${formatSize(file.size)}). MP4 limit: ${formatSize(MAX_VIDEO_BYTES)}. Record or cut a shorter clip.`;
  }
  if (!isVideoFile(file) && file.size > MAX_PHOTO_BYTES) {
    return `This photo is too big (${formatSize(file.size)}). Photo limit: ${formatSize(MAX_PHOTO_BYTES)}.`;
  }
  return "";
}
