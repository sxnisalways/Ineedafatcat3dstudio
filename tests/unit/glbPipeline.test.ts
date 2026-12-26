import zlib from 'node:zlib';
import { Document, WebIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { describe, expect, it } from 'vitest';
import { OPTIMIZE_PRESETS } from '../../src/constants/studio';
import {
  getDriveLimitBadge,
  inspectGlbBytes,
  validateGlbFileHeader,
} from '../../src/lib/glbForensics';
import { optimizeGlbBytes } from '../../src/lib/glbOptimizer';
import type { TextureTranscoderFn } from '../../src/types/studio';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) {
    out[4 + i] = type.charCodeAt(i);
  }
  out.set(data, 8);
  const crcInput = out.subarray(4, 8 + data.length);
  view.setUint32(8 + data.length, crc32(crcInput), false);
  return out;
}

function buildSyntheticPng(width: number, height: number, noisy: boolean): Uint8Array {
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB color type
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowStride = 1 + width * 3;
  const raw = new Uint8Array(rowStride * height);
  let seed = 1337;
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * rowStride;
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x += 1) {
      const idx = rowStart + 1 + x * 3;
      if (noisy) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        raw[idx] = (seed >>> 16) & 0xff;
        raw[idx + 1] = ((x * 5 + y * 3) ^ (seed >>> 8)) & 0xff;
        raw[idx + 2] = ((y * 7) + (seed & 0xff)) & 0xff;
      } else {
        raw[idx] = 245;
        raw[idx + 1] = 158;
        raw[idx + 2] = 11;
      }
    }
  }

  const compressed = new Uint8Array(zlib.deflateSync(raw, { level: 3 }));
  const ihdrChunk = pngChunk('IHDR', ihdr);
  const idatChunk = pngChunk('IDAT', compressed);
  const iendChunk = pngChunk('IEND', new Uint8Array(0));

  const total =
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length;
  const png = new Uint8Array(total);
  let offset = 0;
  for (const part of [signature, ihdrChunk, idatChunk, iendChunk]) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}

async function buildSyntheticHighPolyGlb(segments = 155): Promise<Uint8Array> {
  const doc = new Document();
  const buffer = doc.createBuffer();

  const cols = segments + 1;
  const vertCount = cols * cols;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  for (let z = 0; z <= segments; z += 1) {
    for (let x = 0; x <= segments; x += 1) {
      const i = z * cols + x;
      const u = x / segments;
      const v = z / segments;
      const px = (u - 0.5) * 1.4;
      const pz = (v - 0.5) * 1.4;
      const py =
        0.9 +
        Math.sin(u * Math.PI * 6) * 0.14 +
        Math.cos(v * Math.PI * 6) * 0.14 +
        Math.sin((u + v) * Math.PI * 4) * 0.08;
      positions[i * 3] = px;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = pz;

      normals[i * 3] = 0;
      normals[i * 3 + 1] = 1;
      normals[i * 3 + 2] = 0;

      uvs[i * 2] = u;
      uvs[i * 2 + 1] = v;
    }
  }

  const triCount = segments * segments * 2;
  const indices = new Uint32Array(triCount * 3);
  let ptr = 0;
  for (let z = 0; z < segments; z += 1) {
    for (let x = 0; x < segments; x += 1) {
      const a = z * cols + x;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  const posAcc = doc.createAccessor().setType('VEC3').setArray(positions).setBuffer(buffer);
  const normAcc = doc.createAccessor().setType('VEC3').setArray(normals).setBuffer(buffer);
  const uvAcc = doc.createAccessor().setType('VEC2').setArray(uvs).setBuffer(buffer);
  const idxAcc = doc.createAccessor().setType('SCALAR').setArray(indices).setBuffer(buffer);

  const textureBytes = buildSyntheticPng(1280, 1280, true);
  const texture = doc
    .createTexture('SyntheticAlbedo')
    .setImage(textureBytes)
    .setMimeType('image/png');

  const material = doc
    .createMaterial('SyntheticMat')
    .setBaseColorTexture(texture)
    .setRoughnessFactor(0.75)
    .setMetallicFactor(0.05);

  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', posAcc)
    .setAttribute('NORMAL', normAcc)
    .setAttribute('TEXCOORD_0', uvAcc)
    .setIndices(idxAcc)
    .setMaterial(material);

  const mesh = doc.createMesh('HighPolySurface').addPrimitive(prim);
  const node = doc.createNode('CharacterMesh').setMesh(mesh);
  doc.createScene('Scene').addChild(node);

  const io = new WebIO().registerExtensions(ALL_EXTENSIONS);
  return io.writeBinary(doc);
}

const deterministicNodeTranscoder: TextureTranscoderFn = async (
  _bytes,
  _mime,
  options
) => {
  const targetDim = Math.min(options.maxSize, 256);
  // Keep non-solid (simple deterministic stripes) so glTF-Transform prune() retains texture slot
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, targetDim, false);
  ihdrView.setUint32(4, targetDim, false);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rowStride = 1 + targetDim * 3;
  const raw = new Uint8Array(rowStride * targetDim);
  for (let y = 0; y < targetDim; y += 1) {
    const start = y * rowStride;
    raw[start] = 0;
    for (let x = 0; x < targetDim; x += 1) {
      const idx = start + 1 + x * 3;
      const stripe = ((x >> 4) + (y >> 4)) & 1;
      raw[idx] = stripe ? 245 : 34;
      raw[idx + 1] = stripe ? 158 : 211;
      raw[idx + 2] = stripe ? 11 : 238;
    }
  }
  const compressed = new Uint8Array(zlib.deflateSync(raw, { level: 3 }));
  const c1 = pngChunk('IHDR', ihdr);
  const c2 = pngChunk('IDAT', compressed);
  const c3 = pngChunk('IEND', new Uint8Array(0));
  const shrunkPng = new Uint8Array(signature.length + c1.length + c2.length + c3.length);
  let off = 0;
  for (const part of [signature, c1, c2, c3]) {
    shrunkPng.set(part, off);
    off += part.length;
  }
  return {
    bytes: shrunkPng,
    mimeType: 'image/png',
    width: targetDim,
    height: targetDim,
    resized: true,
  };
};

describe('GLB Forensic Parser & Optimizer Pipeline', () => {
  it('computes Drive 10 MB Limit badges accurately', () => {
    expect(getDriveLimitBadge(2.1 * 1024 * 1024).status).toBe('green');
    expect(getDriveLimitBadge(6.5 * 1024 * 1024).status).toBe('amber');
    expect(getDriveLimitBadge(9.99 * 1024 * 1024).status).toBe('red');
    expect(getDriveLimitBadge(13.52 * 1024 * 1024).status).toBe('red');
  });

  it('inspects synthetic GLB accurately and optimizes it under 3ds Ready & Ultra-Light iPad targets', async () => {
    const inputBytes = await buildSyntheticHighPolyGlb(155); // 48,050 triangles + 1280x1280 noisy PNG
    expect(inputBytes.byteLength).toBeGreaterThan(500_000);

    const before = await inspectGlbBytes(inputBytes, 'synthetic_hero.glb');
    expect(before.meshCount).toBe(1);
    expect(before.triangleCount).toBe(48_050);
    expect(before.vertexCount).toBe(156 * 156);
    expect(before.materialCount).toBe(1);
    expect(before.textureCount).toBe(1);
    expect(before.maxTextureWidth).toBe(1280);
    expect(before.maxTextureHeight).toBe(1280);
    expect(before.textureFormats).toContain('image/png');
    expect(before.isRigged).toBe(false);
    expect(before.animationCount).toBe(0);
    expect(before.boundingBox.width).toBeGreaterThan(1.3);

    // Run 3ds Ready preset (target <= 35,000 tris)
    const readyRes = await optimizeGlbBytes(
      inputBytes,
      'synthetic_hero.glb',
      OPTIMIZE_PRESETS['3ds_ready'].defaults,
      { transcodeTexture: deterministicNodeTranscoder }
    );

    const headerView = new DataView(
      readyRes.optimizedBytes.buffer,
      readyRes.optimizedBytes.byteOffset,
      12
    );
    expect(headerView.getUint32(0, true)).toBe(0x46546c67); // "glTF"
    expect(headerView.getUint32(4, true)).toBe(2); // glTF version 2

    expect(readyRes.afterReport.triangleCount).toBeLessThan(before.triangleCount);
    expect(readyRes.afterReport.triangleCount).toBeLessThanOrEqual(35_000);
    expect(readyRes.afterReport.fileSizeBytes).toBeLessThan(before.fileSizeBytes);
    expect(readyRes.afterReport.textureCount).toBe(1);
    expect(readyRes.afterReport.maxTextureWidth).toBeLessThanOrEqual(1024);
    expect(readyRes.savings.bytesSavedPct).toBeGreaterThan(0);
    expect(readyRes.savings.trianglesSavedPct).toBeGreaterThan(0);

    // Confirm emitted GLB binary parses cleanly again
    const reparsed = await inspectGlbBytes(readyRes.optimizedBytes, 'reparsed.glb');
    expect(reparsed.triangleCount).toBe(readyRes.afterReport.triangleCount);

    // Run Ultra-Light iPad preset (target <= 20,000 tris)
    const ipadRes = await optimizeGlbBytes(
      inputBytes,
      'synthetic_hero.glb',
      OPTIMIZE_PRESETS.ultra_light_ipad.defaults,
      { transcodeTexture: deterministicNodeTranscoder }
    );
    expect(ipadRes.afterReport.triangleCount).toBeLessThanOrEqual(20_000);
    expect(ipadRes.afterReport.fileSizeBytes).toBeLessThan(readyRes.afterReport.fileSizeBytes);
  });

  it('validates GLB extension, size, magic bytes, and version 2 header', () => {
    const valid = new Uint8Array(12);
    const dv = new DataView(valid.buffer);
    dv.setUint32(0, 0x46546c67, true);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, 12, true);

    expect(validateGlbFileHeader('cat.glb', valid)).toEqual({ ok: true });
    expect(validateGlbFileHeader('cat.obj', valid).ok).toBe(false);
    expect(validateGlbFileHeader('tiny.glb', new Uint8Array(4)).ok).toBe(false);

    const wrongMagic = new Uint8Array(12);
    wrongMagic.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(validateGlbFileHeader('fake.glb', wrongMagic).ok).toBe(false);

    const v1Header = new Uint8Array(valid);
    new DataView(v1Header.buffer).setUint32(4, 1, true);
    expect(validateGlbFileHeader('old.glb', v1Header).ok).toBe(false);
  });

  it('outputs a valid GLB with unit-length NORMAL attributes when given a hasNormal=False GLB', async () => {
    const doc = new Document();
    const buffer = doc.createBuffer();

    // Two angled faces sharing an edge along X=0 with UV-seam split vertices and NO NORMAL
    const positions = new Float32Array([
      -1, 0, 1,
      0, 0, 0,
      0, 1, 0,
      0, 0, 0,
      1, 0, 1,
      0, 1, 0,
    ]);
    const uvs = new Float32Array([
      0.0, 0.0,
      0.4, 0.0,
      0.4, 1.0,
      0.6, 0.0,
      1.0, 0.0,
      0.6, 1.0,
    ]);
    const indices = new Uint16Array([0, 1, 2, 3, 4, 5]);

    const posAcc = doc.createAccessor().setType('VEC3').setArray(positions).setBuffer(buffer);
    const uvAcc = doc.createAccessor().setType('VEC2').setArray(uvs).setBuffer(buffer);
    const idxAcc = doc.createAccessor().setType('SCALAR').setArray(indices).setBuffer(buffer);
    const mat = doc.createMaterial('NoNormalMat').setRoughnessFactor(0.8);
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', posAcc)
      .setAttribute('TEXCOORD_0', uvAcc)
      .setIndices(idxAcc)
      .setMaterial(mat);
    const mesh = doc.createMesh('NoNormalMesh').addPrimitive(prim);
    doc.createScene('Scene').addChild(doc.createNode('CatNode').setMesh(mesh));

    const io = new WebIO().registerExtensions(ALL_EXTENSIONS);
    const inputBytes = await io.writeBinary(doc);

    const res = await optimizeGlbBytes(
      inputBytes,
      'no_normal_cat.glb',
      OPTIMIZE_PRESETS['3ds_ready'].defaults
    );

    const outDoc = await io.readBinary(res.optimizedBytes);
    const outPrims = outDoc
      .getRoot()
      .listMeshes()
      .flatMap((m) => m.listPrimitives());
    expect(outPrims.length).toBeGreaterThan(0);

    for (const p of outPrims) {
      const pAttr = p.getAttribute('POSITION');
      const nAttr = p.getAttribute('NORMAL');
      expect(pAttr).toBeTruthy();
      expect(nAttr).toBeTruthy();
      expect(nAttr!.getCount()).toBe(pAttr!.getCount());

      const tmp: [number, number, number] = [0, 0, 0];
      for (let i = 0; i < nAttr!.getCount(); i += 1) {
        nAttr!.getElement(i, tmp);
        const len = Math.hypot(tmp[0], tmp[1], tmp[2]);
        expect(Number.isFinite(len)).toBe(true);
        expect(len).toBeGreaterThan(0.95);
        expect(len).toBeLessThan(1.05);
      }
    }
  });
});
