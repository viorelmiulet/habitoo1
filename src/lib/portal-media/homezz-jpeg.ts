import jpeg from "jpeg-js";
import { decode as decodePng } from "fast-png";
export const HOMEZZ_MEDIA_MAX_WIDTH = 1024;
export const HOMEZZ_MEDIA_MAX_HEIGHT = 768;
export const HOMEZZ_MEDIA_MAX_BYTES = 8 * 1024 * 1024;
/** No native libraries; a single bounded JPEG encoding, without enlargement or cropping. */
export function toHomezzJpeg(bytes: Uint8Array): Uint8Array | null {
  if (!bytes.length || bytes.length > HOMEZZ_MEDIA_MAX_BYTES) return null;
  try {
    let raster: { width: number; height: number; data: Uint8Array };
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      const image = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 16, maxMemoryUsageInMB: 64 });
      raster = { width: image.width, height: image.height, data: new Uint8Array(image.data) };
      if (raster.width <= HOMEZZ_MEDIA_MAX_WIDTH && raster.height <= HOMEZZ_MEDIA_MAX_HEIGHT) return bytes;
    } else if (bytes[0] === 0x89 && bytes[1] === 0x50) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (bytes.length < 24 || view.getUint32(16) * view.getUint32(20) > 16_000_000) return null;
      const png = decodePng(bytes); const data = new Uint8Array(png.width * png.height * 4);
      for (let i = 0; i < png.width * png.height; i++) {
        const value = (c: number) => Math.round(Number(png.data[i * png.channels + c] ?? 0) / (png.depth === 16 ? 257 : 1));
        const alpha = png.channels === 2 ? value(1) : png.channels === 4 ? value(3) : 255;
        for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.round(value(png.channels < 3 ? 0 : c) * alpha / 255 + 255 * (1 - alpha / 255));
        data[i * 4 + 3] = 255;
      }
      raster = { width: png.width, height: png.height, data };
    } else return null;
    const ratio = Math.min(1, HOMEZZ_MEDIA_MAX_WIDTH / raster.width, HOMEZZ_MEDIA_MAX_HEIGHT / raster.height);
    const width = Math.max(1, Math.floor(raster.width * ratio)), height = Math.max(1, Math.floor(raster.height * ratio));
    const data = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const source = (Math.min(raster.height - 1, Math.floor(y / ratio)) * raster.width + Math.min(raster.width - 1, Math.floor(x / ratio))) * 4;
      const dest = (y * width + x) * 4;
      data.set(raster.data.subarray(source, source + 4), dest);
    }
    return new Uint8Array(jpeg.encode({ data, width, height }, 82).data);
  } catch { return null; }
}