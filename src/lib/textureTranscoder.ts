import type {
  TextureFormat,
  TextureTranscodeOptions,
  TextureTranscodeOutput,
  TextureTranscoderFn,
} from '../types/studio';

export type { TextureTranscodeOptions, TextureTranscodeOutput, TextureTranscoderFn };

function formatToMime(format: TextureFormat): string {
  if (format === 'webp') return 'image/webp';
  if (format === 'jpeg') return 'image/jpeg';
  return 'image/png';
}

function toArrayBufferSlice(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/**
 * Browser / Web Worker texture transcoder using createImageBitmap + OffscreenCanvas.
 * Automatically falls back from WebP to JPEG if the runtime cannot encode WebP (e.g. older iPad Safari).
 */
export const browserTextureTranscoder: TextureTranscoderFn = async (
  imageBytes,
  mimeType,
  options
) => {
  if (
    typeof createImageBitmap !== 'function' ||
    typeof OffscreenCanvas !== 'function'
  ) {
    return {
      bytes: imageBytes,
      mimeType: mimeType || 'image/png',
      width: 0,
      height: 0,
      resized: false,
    };
  }

  const inputBlob = new Blob([toArrayBufferSlice(imageBytes)], {
    type: mimeType || 'image/png',
  });

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(inputBlob);
    const origW = bitmap.width;
    const origH = bitmap.height;
    const maxDim = Math.max(origW, origH);

    let targetW = origW;
    let targetH = origH;
    let resized = false;

    if (maxDim > options.maxSize && options.maxSize > 0) {
      const scale = options.maxSize / maxDim;
      targetW = Math.max(1, Math.round(origW * scale));
      targetH = Math.max(1, Math.round(origH * scale));
      resized = true;
    }

    const canvas = new OffscreenCanvas(targetW, targetH);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        bytes: imageBytes,
        mimeType: mimeType || 'image/png',
        width: origW,
        height: origH,
        resized: false,
      };
    }

    ctx.drawImage(bitmap, 0, 0, targetW, targetH);

    const requestedMime = formatToMime(options.format);
    const quality = Math.min(0.95, Math.max(0.5, options.quality));

    let outBlob: Blob;
    if (requestedMime === 'image/png') {
      outBlob = await canvas.convertToBlob({ type: 'image/png' });
    } else {
      try {
        outBlob = await canvas.convertToBlob({ type: requestedMime, quality });
        // Safari/older engines may silently return image/png when image/webp encoding is unsupported
        if (requestedMime === 'image/webp' && outBlob.type !== 'image/webp') {
          outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
        }
      } catch {
        outBlob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
      }
    }

    const outBuffer = await outBlob.arrayBuffer();
    const outBytes = new Uint8Array(outBuffer);
    const outMime = outBlob.type || requestedMime;

    // Keep original only when no resize and format matched without saving bytes
    if (!resized && outMime === mimeType && outBytes.byteLength >= imageBytes.byteLength) {
      return {
        bytes: imageBytes,
        mimeType: mimeType || outMime,
        width: origW,
        height: origH,
        resized: false,
      };
    }

    return {
      bytes: outBytes,
      mimeType: outMime,
      width: targetW,
      height: targetH,
      resized,
    };
  } finally {
    bitmap?.close();
  }
};
