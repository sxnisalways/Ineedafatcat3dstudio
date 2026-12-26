import { Document, WebIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { DRIVE_LIMIT_MB } from '../constants/studio';
import type { DriveLimitStatus, GlbForensicReport } from '../types/studio';

const BYTES_PER_MB = 1024 * 1024;
export const GLB_MAGIC = 0x46546c67; // ASCII "glTF" little-endian

export function validateGlbFileHeader(
  fileName: string,
  bytes: Uint8Array
): { ok: true } | { ok: false; reason: string } {
  if (!fileName.toLowerCase().endsWith('.glb')) {
    return {
      ok: false,
      reason: 'กรุณาเลือกไฟล์นามสกุล .glb เท่านั้น (glTF Binary)',
    };
  }
  if (bytes.byteLength < 12) {
    return {
      ok: false,
      reason: 'ไฟล์ .glb ไม่สมบูรณ์ (ขนาดเล็กกว่า 12 ไบต์)',
    };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, 12);
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  if (magic !== GLB_MAGIC || version !== 2) {
    return {
      ok: false,
      reason: 'ไฟล์นี้ไม่ใช่ glTF Binary v2 (.glb) ที่ถูกต้อง (Magic Header ไม่ตรง)',
    };
  }
  return { ok: true };
}

export async function validateGlbFile(
  file: File
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!file.name.toLowerCase().endsWith('.glb')) {
    return {
      ok: false,
      reason: 'กรุณาเลือกไฟล์นามสกุล .glb เท่านั้น (glTF Binary)',
    };
  }
  if (file.size < 12) {
    return {
      ok: false,
      reason: 'ไฟล์ .glb ไม่สมบูรณ์ (ขนาดเล็กกว่า 12 ไบต์)',
    };
  }
  const headerBuffer = await file.slice(0, 12).arrayBuffer();
  return validateGlbFileHeader(file.name, new Uint8Array(headerBuffer));
}

export function getDriveLimitBadge(fileSizeBytes: number): {
  status: DriveLimitStatus;
  label: string;
} {
  const mb = fileSizeBytes / BYTES_PER_MB;
  if (mb < DRIVE_LIMIT_MB.SAFE_MAX) {
    return {
      status: 'green',
      label: 'พร้อมใช้ใน 3ds (< 4 MB)',
    };
  }
  if (mb < DRIVE_LIMIT_MB.WARN_MAX) {
    return {
      status: 'amber',
      label: 'พอใช้ได้แต่แนะนำย่อเพิ่ม (4.0–9.5 MB)',
    };
  }
  return {
    status: 'red',
    label: 'เกิน/เสี่ยงติดเพดาน 10 MB ของ Drive',
  };
}

export function createGlbIO(): WebIO {
  return new WebIO().registerExtensions(ALL_EXTENSIONS);
}

function countPrimitiveTriangles(mode: number, elementCount: number): number {
  if (elementCount <= 0) return 0;
  // glTF primitive modes: 4=TRIANGLES, 5=TRIANGLE_STRIP, 6=TRIANGLE_FAN
  if (mode === 4) {
    return Math.floor(elementCount / 3);
  }
  if (mode === 5 || mode === 6) {
    return Math.max(0, elementCount - 2);
  }
  return 0;
}

function computeBoundingBoxDimensions(doc: Document): {
  width: number;
  height: number;
  depth: number;
} {
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];

  if (scene) {
    try {
      const bounds = getBounds(scene);
      const min = bounds.min;
      const max = bounds.max;
      if (
        min.every((v) => Number.isFinite(v)) &&
        max.every((v) => Number.isFinite(v))
      ) {
        return {
          width: Number(Math.max(0, max[0] - min[0]).toFixed(3)),
          height: Number(Math.max(0, max[1] - min[1]).toFixed(3)),
          depth: Number(Math.max(0, max[2] - min[2]).toFixed(3)),
        };
      }
    } catch {
      // Fallback below
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      if (!pos) continue;
      const pMin = pos.getMin([0, 0, 0]);
      const pMax = pos.getMax([0, 0, 0]);
      if (pMin.every((v) => Number.isFinite(v)) && pMax.every((v) => Number.isFinite(v))) {
        minX = Math.min(minX, pMin[0]);
        minY = Math.min(minY, pMin[1]);
        minZ = Math.min(minZ, pMin[2]);
        maxX = Math.max(maxX, pMax[0]);
        maxY = Math.max(maxY, pMax[1]);
        maxZ = Math.max(maxZ, pMax[2]);
      }
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    return { width: 0, height: 0, depth: 0 };
  }

  return {
    width: Number(Math.max(0, maxX - minX).toFixed(3)),
    height: Number(Math.max(0, maxY - minY).toFixed(3)),
    depth: Number(Math.max(0, maxZ - minZ).toFixed(3)),
  };
}

export function inspectGlbDocument(
  doc: Document,
  fileName: string,
  fileSizeBytes: number
): GlbForensicReport {
  const root = doc.getRoot();
  const meshes = root.listMeshes();
  let vertexCount = 0;
  let triangleCount = 0;

  for (const mesh of meshes) {
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      const posCount = pos ? pos.getCount() : 0;
      vertexCount += posCount;

      const indices = prim.getIndices();
      const elementCount = indices ? indices.getCount() : posCount;
      triangleCount += countPrimitiveTriangles(prim.getMode(), elementCount);
    }
  }

  const textures = root.listTextures();
  let maxTextureWidth = 0;
  let maxTextureHeight = 0;
  let totalTextureBytes = 0;
  const formatSet = new Set<string>();

  for (const tex of textures) {
    const size = tex.getSize();
    if (size) {
      maxTextureWidth = Math.max(maxTextureWidth, size[0] || 0);
      maxTextureHeight = Math.max(maxTextureHeight, size[1] || 0);
    }
    const mime = tex.getMimeType();
    if (mime) {
      formatSet.add(mime);
    }
    const img = tex.getImage();
    if (img) {
      totalTextureBytes += img.byteLength;
    }
  }

  const skins = root.listSkins();
  const uniqueJoints = new Set<object>();
  for (const skin of skins) {
    for (const joint of skin.listJoints()) {
      uniqueJoints.add(joint);
    }
  }

  const animations = root.listAnimations();
  const animationNames = animations.map((anim, i) => anim.getName() || `Clip ${i + 1}`);

  const boundingBox = computeBoundingBoxDimensions(doc);
  const badge = getDriveLimitBadge(fileSizeBytes);
  const fileSizeMB = Number((fileSizeBytes / BYTES_PER_MB).toFixed(2));

  return {
    fileName,
    fileSizeBytes,
    fileSizeMB,
    meshCount: meshes.length,
    vertexCount,
    triangleCount,
    materialCount: root.listMaterials().length,
    textureCount: textures.length,
    maxTextureWidth,
    maxTextureHeight,
    textureFormats: Array.from(formatSet),
    totalTextureBytes,
    boneCount: uniqueJoints.size,
    skinCount: skins.length,
    isRigged: skins.length > 0 && uniqueJoints.size > 0,
    animationCount: animations.length,
    animationNames,
    boundingBox,
    driveStatus: badge.status,
    driveBadgeLabel: badge.label,
  };
}

export async function inspectGlbBytes(
  bytes: Uint8Array,
  fileName: string
): Promise<GlbForensicReport> {
  const io = createGlbIO();
  const doc = await io.readBinary(bytes);
  return inspectGlbDocument(doc, fileName, bytes.byteLength);
}

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
