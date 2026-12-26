import { EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, prune, quantize, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { createGlbIO, inspectGlbDocument } from './glbForensics';
import type { OptimizeOptions, OptimizeResult, TextureTranscoderFn } from '../types/studio';

export interface OptimizeCallbacks {
  onProgress?: (progress: number, message: string) => void;
  transcodeTexture?: TextureTranscoderFn;
}

function percentSaved(before: number, after: number): number {
  if (before <= 0) return 0;
  const pct = ((before - after) / before) * 100;
  return Number(pct.toFixed(1));
}

function computeSimplifyRatio(
  currentTriangles: number,
  options: OptimizeOptions
): number {
  if (currentTriangles <= 0) return 1.0;

  if (options.preset === '3ds_ready' || options.preset === 'ultra_light_ipad') {
    const target = options.targetTriangles ?? (options.preset === 'ultra_light_ipad' ? 20_000 : 35_000);
    if (currentTriangles <= target) return 1.0;
    return Math.max(0.05, Math.min(0.99, target / currentTriangles));
  }

  return Math.max(0.1, Math.min(1.0, options.triangleRatio));
}

export async function optimizeGlbBytes(
  inputBytes: Uint8Array,
  fileName: string,
  options: OptimizeOptions,
  callbacks: OptimizeCallbacks = {}
): Promise<OptimizeResult> {
  const startedAt = performance.now();
  const reportProgress = (progress: number, message: string) => {
    callbacks.onProgress?.(progress, message);
  };

  reportProgress(8, 'กำลังอ่านโครงสร้างไฟล์ GLB ต้นฉบับ...');
  const io = createGlbIO();
  const doc = await io.readBinary(inputBytes);

  const beforeReport = inspectGlbDocument(doc, fileName, inputBytes.byteLength);
  const ratio = computeSimplifyRatio(beforeReport.triangleCount, options);

  reportProgress(22, 'กำลังรวมข้อมูลซ้ำและเชื่อมจุดยอด (Dedup & Weld)...');
  await doc.transform(dedup(), weld());

  if (ratio < 0.999) {
    reportProgress(
      42,
      `กำลังลดจำนวนสามเหลี่ยมด้วย meshoptimizer (เป้าหมาย ${(ratio * 100).toFixed(0)}%)...`
    );
    await MeshoptSimplifier.ready;
    await doc.transform(
      simplify({
        simplifier: MeshoptSimplifier,
        ratio,
        error: options.simplifyError,
        lockBorder: true,
      })
    );
  } else {
    reportProgress(42, 'จำนวนสามเหลี่ยมอยู่ในเกณฑ์เหมาะสมแล้ว ข้ามขั้นลดโพลิกอน...');
  }

  const textures = doc.getRoot().listTextures();
  let effectiveTextureFormat = options.textureFormat.toUpperCase();

  if (callbacks.transcodeTexture && textures.length > 0) {
    const usedFormats = new Set<string>();
    for (let i = 0; i < textures.length; i += 1) {
      const tex = textures[i];
      const pct = 55 + Math.round(((i + 1) / textures.length) * 20);
      reportProgress(
        pct,
        `กำลังย่อและแปลงเท็กซ์เจอร์ ${i + 1}/${textures.length} (ไม่เกิน ${options.maxTextureSize}px)...`
      );
      const imageBytes = tex.getImage();
      if (!imageBytes || imageBytes.byteLength === 0) continue;

      const mimeType = tex.getMimeType() || 'image/png';
      const result = await callbacks.transcodeTexture(imageBytes, mimeType, {
        maxSize: options.maxTextureSize,
        format: options.textureFormat,
        quality: options.quality,
      });

      tex.setImage(result.bytes);
      tex.setMimeType(result.mimeType);
      usedFormats.add(result.mimeType.replace('image/', '').toUpperCase());
    }
    if (usedFormats.size > 0) {
      effectiveTextureFormat = Array.from(usedFormats).join(', ');
    }
  } else if (textures.length === 0) {
    effectiveTextureFormat = 'ไม่มีเท็กซ์เจอร์';
  }

  reportProgress(82, 'กำลังล้างข้อมูลที่ไม่ใช้งานและบีบอัดพิกัด (Prune & Quantize)...');
  await doc.transform(prune(), quantize());

  const hasWebP = doc
    .getRoot()
    .listTextures()
    .some((t) => t.getMimeType() === 'image/webp');
  if (hasWebP) {
    doc.createExtension(EXTTextureWebP).setRequired(true);
  }

  reportProgress(92, 'กำลังประกอบไฟล์ GLB ใหม่และตรวจสอบค่าหลังย่อ...');
  const optimizedBytes = await io.writeBinary(doc);

  // Re-parse emitted binary so After metrics accurately reflect the exact downloadable file
  const afterDoc = await io.readBinary(optimizedBytes);
  const afterReport = inspectGlbDocument(afterDoc, fileName, optimizedBytes.byteLength);

  if (afterReport.textureFormats.length > 0) {
    effectiveTextureFormat = afterReport.textureFormats
      .map((f) => f.replace('image/', '').toUpperCase())
      .join(', ');
  }

  const durationMs = Math.round(performance.now() - startedAt);
  reportProgress(100, 'ย่อไฟล์ GLB สำเร็จพร้อมใช้งาน');

  return {
    beforeReport,
    afterReport,
    optimizedBytes,
    effectiveTextureFormat,
    durationMs,
    savings: {
      bytesSavedPct: percentSaved(beforeReport.fileSizeBytes, afterReport.fileSizeBytes),
      trianglesSavedPct: percentSaved(beforeReport.triangleCount, afterReport.triangleCount),
      textureBytesSavedPct: percentSaved(
        beforeReport.totalTextureBytes,
        afterReport.totalTextureBytes
      ),
    },
  };
}
