import JSZip from 'jszip';
import * as THREE from 'three';
import { MULTI_ANGLE_SPECS } from '../constants/studio';
import type { CapturedAnglePng, ExportResolution } from '../types/studio';

function parseResolution(resolution: ExportResolution): { width: number; height: number } {
  if (resolution === '1024x1024') {
    return { width: 1024, height: 1024 };
  }
  return { width: 1080, height: 1920 };
}

export interface MultiAngleCaptureParams {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  baseFov: number;
  resolution: ExportResolution;
  subjectRoot: THREE.Object3D;
}

export async function renderMultiAnglePngPack(
  params: MultiAngleCaptureParams
): Promise<CapturedAnglePng[]> {
  const { renderer, scene, baseFov, resolution, subjectRoot } = params;
  const { width, height } = parseResolution(resolution);

  const box = new THREE.Box3().setFromObject(subjectRoot);
  if (box.isEmpty()) {
    throw new Error('ยังไม่มีตัวละครที่มองเห็นได้บนเวที กรุณาโหลดตัวละครก่อนส่งออก PNG 6 มุม');
  }

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  const aspect = width / height;
  const horizSpan = Math.max(size.x, size.z, 0.5);
  const vertSpan = Math.max(size.y, 0.5);

  const prevSize = new THREE.Vector2();
  renderer.getSize(prevSize);
  const prevDpr = renderer.getPixelRatio();
  const prevClearColor = new THREE.Color();
  renderer.getClearColor(prevClearColor);
  const prevClearAlpha = renderer.getClearAlpha();
  const prevBg = scene.background;

  const results: CapturedAnglePng[] = [];

  try {
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    scene.background = null;

    const captureCam = new THREE.PerspectiveCamera(baseFov, aspect, 0.05, 100);

    for (const spec of MULTI_ANGLE_SPECS) {
      captureCam.fov = Math.max(20, Math.min(75, baseFov * spec.fovScale));
      captureCam.updateProjectionMatrix();

      const halfFovRad = THREE.MathUtils.degToRad(captureCam.fov * 0.5);
      const tanV = Math.tan(halfFovRad);
      const tanH = tanV * aspect;

      const fitVert = (vertSpan * 0.62) / tanV;
      const fitHoriz = (horizSpan * 0.72) / tanH;
      const fitDist = Math.max(fitVert, fitHoriz);
      const dist = Math.max(1.2, fitDist * spec.distanceMultiplier);

      const az = THREE.MathUtils.degToRad(spec.azimuthDeg);
      const el = THREE.MathUtils.degToRad(spec.elevationDeg);

      const targetY = box.min.y + size.y * spec.targetHeightRatio;
      const target = new THREE.Vector3(center.x, targetY, center.z);

      captureCam.position.set(
        target.x + Math.sin(az) * Math.cos(el) * dist,
        target.y + Math.sin(el) * dist,
        target.z + Math.cos(az) * Math.cos(el) * dist
      );
      captureCam.lookAt(target);

      renderer.clear(true, true, true);
      renderer.render(scene, captureCam);

      const dataUrl = renderer.domElement.toDataURL('image/png');
      results.push({
        key: spec.key,
        label: spec.label,
        fileName: `${spec.key}_${width}x${height}.png`,
        dataUrl,
        width,
        height,
      });

      // Yield briefly to keep iPad UI responsive during multi-angle capture
      await new Promise((r) => setTimeout(r, 0));
    }
  } finally {
    scene.background = prevBg;
    renderer.setClearColor(prevClearColor, prevClearAlpha);
    renderer.setPixelRatio(prevDpr);
    renderer.setSize(Math.max(1, prevSize.x), Math.max(1, prevSize.y), false);
  }

  return results;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function buildPngPackZip(
  angles: CapturedAnglePng[],
  shotJsonString: string
): Promise<Blob> {
  const zip = new JSZip();
  for (const angle of angles) {
    zip.file(angle.fileName, dataUrlToUint8Array(angle.dataUrl));
  }
  zip.file('shot_metadata.json', shotJsonString);
  return zip.generateAsync({ type: 'blob' });
}
