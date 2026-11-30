import { afterEach, describe, expect, it, vi } from "vitest";
import { fitWithinLimits, MAX_IMAGE_BYTES, prepareImage } from "./prepareImage.ts";

/** Fake the browser's decoder and canvas; `sizes` are the successive encoded byte counts. */
function stubImaging(width: number, height: number, ...sizes: number[]) {
  const drawn: Array<[number, number]> = [];
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width, height, close: () => {} })));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: () => {},
    drawImage: () => {},
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (
    this: HTMLCanvasElement,
    done: BlobCallback,
  ) {
    drawn.push([this.width, this.height]);
    done(new Blob([new Uint8Array(sizes.shift() ?? 1000)], { type: "image/jpeg" }));
  });
  return drawn;
}

function photo(bytes: number, name = "road.jpg", type = "image/jpeg"): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("fitWithinLimits", () => {
  it("keeps images that already fit, in either orientation", () => {
    expect(fitWithinLimits(4032, 3024)).toEqual({ width: 4032, height: 3024 });
    expect(fitWithinLimits(3024, 4032)).toEqual({ width: 3024, height: 4032 });
  });

  it("scales down by whichever side is furthest over, keeping the shape", () => {
    expect(fitWithinLimits(8064, 6048)).toEqual({ width: 4032, height: 3024 });
    expect(fitWithinLimits(6048, 8064)).toEqual({ width: 3024, height: 4032 });
    expect(fitWithinLimits(3200, 3200)).toEqual({ width: 3024, height: 3024 });
  });
});

describe("prepareImage", () => {
  it("leaves a JPEG within the limits untouched", async () => {
    stubImaging(1920, 1080);
    const file = photo(2000);
    await expect(prepareImage(file)).resolves.toBe(file);
  });

  it("shrinks a photo with too many pixels", async () => {
    const drawn = stubImaging(8064, 6048, 3_000_000);
    const result = await prepareImage(photo(2000, "IMG_1.JPEG"));
    expect(drawn).toEqual([[4032, 3024]]);
    expect(result.name).toBe("IMG_1.jpg");
    expect(result.type).toBe("image/jpeg");
    expect(result.size).toBe(3_000_000);
  });

  it("re-encodes until the file is under the byte limit", async () => {
    const drawn = stubImaging(4032, 3024, 9_000_000, 6_000_000, 4_000_000);
    const result = await prepareImage(photo(MAX_IMAGE_BYTES + 1));
    expect(drawn).toHaveLength(3);
    expect(result.size).toBe(4_000_000);
  });

  it("converts a PNG to JPEG", async () => {
    stubImaging(1280, 720, 5000);
    const result = await prepareImage(photo(2000, "screen.png", "image/png"));
    expect(result.name).toBe("screen.jpg");
    expect(result.type).toBe("image/jpeg");
  });

  it("explains when the browser can't open the photo", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => Promise.reject(new Error("decode"))));
    await expect(prepareImage(photo(MAX_IMAGE_BYTES + 1))).rejects.toThrow(/couldn't open/i);
    await expect(prepareImage(photo(10, "a.png", "image/png"))).rejects.toThrow(/couldn't open/i);
  });

  it("lets the server judge a small JPEG the browser can't open", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => Promise.reject(new Error("decode"))));
    const file = photo(10);
    await expect(prepareImage(file)).resolves.toBe(file);
  });
});
