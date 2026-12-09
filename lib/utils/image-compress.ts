/**
 * Client-side image compression (browser-image-compression), so Storage only
 * ever holds small files.
 *
 * Targets (post-compression):
 *   - Photos (barang, kerusakan, penerimaan): max ~250 KB, max 1024px
 *   - Receipts / nota (text must stay readable): max ~400 KB, max 1280px
 *
 * Tries WebP, then WebP without a worker, then JPEG. If every attempt fails
 * the original is used only when it is already within the target; otherwise
 * an error is thrown, so a raw multi-MB camera file is never uploaded.
 */
import imageCompression from 'browser-image-compression';

// Web Workers may be blocked in some restricted/private browsers (Samsung Internet, UC Browser)
const supportsWebWorker = typeof Worker !== 'undefined';

const PRESETS = {
  photo: { maxSizeMB: 0.25, maxWidthOrHeight: 1024, initialQuality: 0.7 },
  receipt: { maxSizeMB: 0.4, maxWidthOrHeight: 1280, initialQuality: 0.75 },
} as const;

export const COMPRESS_FAILED_MESSAGE = 'Foto gagal diperkecil. Coba foto lain atau ambil ulang dengan kamera.';

async function compressImage(file: File, preset: keyof typeof PRESETS): Promise<File> {
  const opts = PRESETS[preset];
  const attempts: { fileType: string; useWebWorker: boolean }[] = [
    { fileType: 'image/webp', useWebWorker: supportsWebWorker },
    ...(supportsWebWorker ? [{ fileType: 'image/webp', useWebWorker: false }] : []),
    { fileType: 'image/jpeg', useWebWorker: false },
  ];
  for (const a of attempts) {
    try {
      const out = await imageCompression(file, { ...opts, ...a, alwaysKeepResolution: false });
      // Keep the original if it was already smaller (e.g. a tiny screenshot)
      return out.size < file.size ? out : file;
    } catch (err) {
      console.warn(`[compress] ${a.fileType} (worker: ${a.useWebWorker}) failed`, err);
    }
  }
  if (file.size <= opts.maxSizeMB * 1024 * 1024) return file;
  throw new Error(COMPRESS_FAILED_MESSAGE);
}

/** Item / damage / receiving photos: ~250 KB, 1024px. */
export function compressConditionPhoto(file: File): Promise<File> {
  return compressImage(file, 'photo');
}

/** Purchase receipts (nota): ~400 KB, 1280px so the text stays readable. */
export function compressReceipt(file: File): Promise<File> {
  return compressImage(file, 'receipt');
}

/**
 * Validates an image file before upload.
 * Accepts MIME types from native camera apps on Android that may return empty
 * strings, 'application/octet-stream', 'image/heic', or 'image/heif'.
 * Falls back to file extension check when MIME type is missing or unknown.
 */
export function validateImageFile(file: File): string | null {
  const allowedMimeTypes = [
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
  ];
  const allowedExtensions = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'];

  const mimeType = file.type?.toLowerCase() ?? '';
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';

  // If MIME is known and not allowed → reject
  if (mimeType && mimeType !== 'application/octet-stream' && !allowedMimeTypes.includes(mimeType)) {
    return 'Format file tidak didukung. Gunakan JPG, PNG, atau WebP.';
  }

  // If MIME is empty or octet-stream, fall back to extension check
  if (!mimeType || mimeType === 'application/octet-stream') {
    if (!allowedExtensions.includes(ext)) {
      return 'Format file tidak didukung. Gunakan JPG, PNG, atau WebP.';
    }
  }

  const maxSize = 20 * 1024 * 1024; // 20 MB raw limit before compression
  if (file.size > maxSize) {
    return 'Ukuran file terlalu besar. Maksimal 20MB sebelum kompresi.';
  }

  return null;
}
