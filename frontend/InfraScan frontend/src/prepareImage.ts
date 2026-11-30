import { formatSize } from "./uploadLimits.ts";

// Keep in step with the API's image limits (app/api/v1/routes/inference.py).
export const MAX_IMAGE_BYTES = 5_000_000;
const MAX_LONG_SIDE = 4032;
const MAX_SHORT_SIDE = 3024;

const QUALITY_STEPS = [0.9, 0.8, 0.7];
const cantOpen = (file: File) =>
  `This browser couldn't open that photo (${formatSize(file.size)}). Save it as a JPEG under ${formatSize(MAX_IMAGE_BYTES)} (on iPhone or Samsung, set the camera to JPEG instead of HEIC) and try again.`;

/** The largest size with the same shape that the API accepts. Never scales up. */
export function fitWithinLimits(width: number, height: number) {
  const scale = Math.min(
    1,
    MAX_LONG_SIDE / Math.max(width, height),
    MAX_SHORT_SIDE / Math.min(width, height),
  );
  return { width: Math.floor(width * scale), height: Math.floor(height * scale) };
}

function encodeJpeg(
  bitmap: ImageBitmap,
  width: number,
  height: number,
  quality: number,
): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return Promise.resolve(null);
  // JPEG has no transparency; without this, transparent PNG areas turn black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

/**
 * Turn a photo into a JPEG the API accepts: shrink it, re-compress it, or convert
 * it from another format. A JPEG already within the limits is returned unchanged.
 *
 * Re-encoding drops EXIF, so read capture time and GPS from the original first.
 */
export async function prepareImage(file: File): Promise<File> {
  const smallJpeg = /\.jpe?g$/i.test(file.name) && file.size <= MAX_IMAGE_BYTES;

  let bitmap: ImageBitmap;
  try {
    // Applies the EXIF rotation, so width and height are as the photo is viewed.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    if (smallJpeg) return file; // The API validates it and explains what's wrong.
    throw new Error(cantOpen(file));
  }

  try {
    let { width, height } = fitWithinLimits(bitmap.width, bitmap.height);
    if (smallJpeg && width === bitmap.width && height === bitmap.height) return file;

    // Lower the quality first; if that is not enough, lower the resolution too.
    for (let round = 0; round < 4; round += 1) {
      for (const quality of QUALITY_STEPS) {
        const blob = await encodeJpeg(bitmap, width, height, quality);
        if (!blob) throw new Error(cantOpen(file));
        if (blob.size <= MAX_IMAGE_BYTES) {
          const name = `${file.name.replace(/\.[^.]*$/, "")}.jpg`;
          return new File([blob], name, { type: "image/jpeg" });
        }
      }
      width = Math.floor(width * 0.8);
      height = Math.floor(height * 0.8);
    }
    throw new Error(`This photo is too big (${formatSize(file.size)}) and couldn't be shrunk below ${formatSize(MAX_IMAGE_BYTES)}. Try a different one.`);
  } finally {
    bitmap.close();
  }
}
