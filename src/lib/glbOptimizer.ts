import type { Document } from '@gltf-transform/core';
import { EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, prune, quantize, simplify, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { createGlbIO, inspectGlbDocument } from './glbForensics';
import type { OptimizeOptions, OptimizeResult, TextureTranscoderFn } from '../types/studio';

export interface OptimizeCallbacks {
  onProgress?: (progress: number, message: string) => void;
  transcodeTexture?: TextureTranscoderFn;
}

/**
 * Computes area-weighted smooth vertex normals averaged across coincident
 * spatial positions (so UV-seam split vertices share identical normals).
 * Skips primitives that already carry a NORMAL attribute.
 */
function ensureSmoothNormals(doc: Document): void {
  const tmpA: [number, number, number] = [0, 0, 0];
  const tmpB: [number, number, number] = [0, 0, 0];
  const tmpC: [number, number, number] = [0, 0, 0];

  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (prim.getAttribute('NORMAL')) continue;

      const pos = prim.getAttribute('POSITION');
      if (!pos || pos.getCount() === 0) continue;

      const mode = prim.getMode();
      if (mode !== 4 && mode !== 5 && mode !== 6) continue;

      const vertCount = pos.getCount();
      const bucketMap = new Map<string, number>();
      const vertexToBucket = new Int32Array(vertCount);
      let bucketCount = 0;

      for (let i = 0; i < vertCount; i += 1) {
        pos.getElement(i, tmpA);
        const qx = Math.round(tmpA[0] * 1e4) || 0;
        const qy = Math.round(tmpA[1] * 1e4) || 0;
        const qz = Math.round(tmpA[2] * 1e4) || 0;
        const key = `${qx},${qy},${qz}`;
        let bucketId = bucketMap.get(key);
        if (bucketId === undefined) {
          bucketId = bucketCount;
          bucketCount += 1;
          bucketMap.set(key, bucketId);
        }
        vertexToBucket[i] = bucketId;
      }

      const bucketNormals = new Float64Array(bucketCount * 3);
      const indices = prim.getIndices();
      const elementCount = indices ? indices.getCount() : vertCount;
      const getIndex = (idx: number): number => (indices ? indices.getScalar(idx) : idx);

      const accumulateTri = (ia: number, ib: number, ic: number) => {
        pos.getElement(ia, tmpA);
        pos.getElement(ib, tmpB);
        pos.getElement(ic, tmpC);

        const abx = tmpB[0] - tmpA[0];
        const aby = tmpB[1] - tmpA[1];
        const abz = tmpB[2] - tmpA[2];

        const acx = tmpC[0] - tmpA[0];
        const acy = tmpC[1] - tmpA[1];
        const acz = tmpC[2] - tmpA[2];

        const nx = aby * acz - abz * acy;
        const ny = abz * acx - abx * acz;
        const nz = abx * acy - aby * acx;

        const ba = vertexToBucket[ia] * 3;
        const bb = vertexToBucket[ib] * 3;
        const bc = vertexToBucket[ic] * 3;

        bucketNormals[ba] += nx;
        bucketNormals[ba + 1] += ny;
        bucketNormals[ba + 2] += nz;

        bucketNormals[bb] += nx;
        bucketNormals[bb + 1] += ny;
        bucketNormals[bb + 2] += nz;

        bucketNormals[bc] += nx;
        bucketNormals[bc + 1] += ny;
        bucketNormals[bc + 2] += nz;
      };

      if (mode === 4) {
        for (let t = 0; t + 2 < elementCount; t += 3) {
          accumulateTri(getIndex(t), getIndex(t + 1), getIndex(t + 2));
        }
      } else if (mode === 5) {
        for (let t = 0; t + 2 < elementCount; t += 1) {
          if ((t & 1) === 0) {
            accumulateTri(getIndex(t), getIndex(t + 1), getIndex(t + 2));
          } else {
            accumulateTri(getIndex(t + 1), getIndex(t), getIndex(t + 2));
          }
        }
      } else if (mode === 6) {
        const i0 = getIndex(0);
        for (let t = 1; t + 1 < elementCount; t += 1) {
          accumulateTri(i0, getIndex(t), getIndex(t + 1));
        }
      }

      for (let b = 0; b < bucketCount; b += 1) {
        const off = b * 3;
        const nx = bucketNormals[off];
        const ny = bucketNormals[off + 1];
        const nz = bucketNormals[off + 2];
        const len = Math.hypot(nx, ny, nz);
        if (len > 1e-12) {
          bucketNormals[off] = nx / len;
          bucketNormals[off + 1] = ny / len;
          bucketNormals[off + 2] = nz / len;
        } else {
          bucketNormals[off] = 0;
          bucketNormals[off + 1] = 1;
          bucketNormals[off + 2] = 0;
        }
      }

      const normalArray = new Float32Array(vertCount * 3);
      for (let i = 0; i < vertCount; i += 1) {
        const bo = vertexToBucket[i] * 3;
        const vo = i * 3;
        normalArray[vo] = bucketNormals[bo];
        normalArray[vo + 1] = bucketNormals[bo + 1];
        normalArray[vo + 2] = bucketNormals[bo + 2];
      }

      const targetBuffer =
        pos.getBuffer() ?? doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
      const normalAcc = doc
        .createAccessor()
        .setType('VEC3')
        .setArray(normalArray)
        .setBuffer(targetBuffer);
      prim.setAttribute('NORMAL', normalAcc);
    }
  }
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

  reportProgress(78, 'กำลังสร้าง Smooth Normals สำหรับโมเดลที่ไม่มีข้อมูล Normal...');
  ensureSmoothNormals(doc);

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
