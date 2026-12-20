import { SCHEMA_LIMITS } from '../types/tracker';

const ALLOWED_INPUT_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_SOURCE_BYTES = 12 * 1024 * 1024; // 12 MB raw upload limit before compression

export interface ImageCompressOptions {
  maxWidth: number;
  maxHeight: number;
  maxDataUrlLength: number;
  squareCrop?: boolean;
}

export class ImageUploadError extends Error {
  code: 'unsupported_type' | 'file_too_large' | 'decode_failed' | 'compress_failed';
  constructor(code: ImageUploadError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new ImageUploadError('decode_failed', 'Failed to decode image'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new ImageUploadError('decode_failed', 'Unable to read image file'));
    };
    reader.onerror = () => reject(new ImageUploadError('decode_failed', 'Unable to read image file'));
    reader.readAsDataURL(file);
  });
}

function encodeCanvas(canvas: HTMLCanvasElement, mime: 'image/webp' | 'image/jpeg', quality: number): string {
  try {
    return canvas.toDataURL(mime, quality);
  } catch {
    return canvas.toDataURL('image/jpeg', quality);
  }
}

/**
 * Validates, resizes, strips metadata (via canvas redraw), and compresses an uploaded
 * raster image into a safe base64 data URL strictly within Firestore blueprint limits.
 */
export async function compressImageFile(
  file: File,
  options: ImageCompressOptions
): Promise<string> {
  const mime = file.type.toLowerCase();
  if (!ALLOWED_INPUT_TYPES.has(mime)) {
    throw new ImageUploadError('unsupported_type', 'Only JPG, PNG, and WebP images are supported.');
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new ImageUploadError('file_too_large', 'Image file must be 12 MB or smaller.');
  }

  const rawUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawUrl);

  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) {
    throw new ImageUploadError('decode_failed', 'Invalid image dimensions.');
  }

  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  let scale = 1;

  if (options.squareCrop) {
    const side = Math.min(srcW, srcH);
    sx = Math.round((srcW - side) / 2);
    sy = Math.round((srcH - side) / 2);
    sw = side;
    sh = side;
    scale = Math.min(1, options.maxWidth / side);
  } else {
    scale = Math.min(1, options.maxWidth / srcW, options.maxHeight / srcH);
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new ImageUploadError('compress_failed', 'Canvas unavailable.');
  }

  // Try progressive resize passes and quality steps to guarantee staying within limit
  const scaleSteps = [1, 0.8, 0.65, 0.5];
  const qualitySteps = [0.8, 0.68, 0.56, 0.44];

  for (const sFactor of scaleSteps) {
    const targetW = Math.max(32, Math.round(sw * scale * sFactor));
    const targetH = Math.max(32, Math.round(sh * scale * sFactor));
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

    for (const q of qualitySteps) {
      let dataUrl = encodeCanvas(canvas, 'image/webp', q);
      if (!dataUrl.startsWith('data:image/webp')) {
        dataUrl = encodeCanvas(canvas, 'image/jpeg', q);
      }
      if (
        dataUrl.length <= options.maxDataUrlLength &&
        SCHEMA_LIMITS.IMAGE_DATA_URL_PATTERN.test(dataUrl)
      ) {
        return dataUrl;
      }
    }
  }

  throw new ImageUploadError('compress_failed', 'Could not compress image under the allowed size limit.');
}

export const ITEM_IMAGE_OPTIONS: ImageCompressOptions = {
  maxWidth: 512,
  maxHeight: 512,
  maxDataUrlLength: SCHEMA_LIMITS.ITEM_IMAGE_MAX_LEN - 10_000,
};

export const BOARD_PROFILE_OPTIONS: ImageCompressOptions = {
  maxWidth: 256,
  maxHeight: 256,
  maxDataUrlLength: 100_000,
  squareCrop: true,
};

export const BOARD_BANNER_OPTIONS: ImageCompressOptions = {
  maxWidth: 1280,
  maxHeight: 420,
  maxDataUrlLength: SCHEMA_LIMITS.BOARD_MEDIA_MAX_LEN - 12_000,
};
