import * as THREE from 'three';
import { disposeMaterial } from './threeDisposal';

let sharedGradientMap: THREE.DataTexture | null = null;

export function getSharedToonGradientMap(): THREE.DataTexture {
  if (!sharedGradientMap) {
    // 4-step cel-shading ramp for crisp anime / 3ds look
    const colors = new Uint8Array([
      82, 82, 92, 255,
      142, 142, 152, 255,
      212, 212, 218, 255,
      255, 255, 255, 255,
    ]);
    const tex = new THREE.DataTexture(colors, 4, 1, THREE.RGBAFormat);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    tex.userData = { sharedResource: true };
    sharedGradientMap = tex;
  }
  return sharedGradientMap;
}

export function computeSmoothOutlineNormals(
  geometry: THREE.BufferGeometry
): THREE.BufferAttribute {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr || posAttr.count === 0) {
    return new THREE.BufferAttribute(new Float32Array(0), 3);
  }

  const vertCount = posAttr.count;
  const bucketMap = new Map<string, number>();
  const vertexToBucket = new Int32Array(vertCount);
  let bucketCount = 0;

  for (let i = 0; i < vertCount; i += 1) {
    const qx = Math.round(posAttr.getX(i) * 1e4) || 0;
    const qy = Math.round(posAttr.getY(i) * 1e4) || 0;
    const qz = Math.round(posAttr.getZ(i) * 1e4) || 0;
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
  const indexAttr = geometry.getIndex();
  const elementCount = indexAttr ? indexAttr.count : vertCount;

  const getIndex = (idx: number): number => (indexAttr ? indexAttr.getX(idx) : idx);

  for (let t = 0; t + 2 < elementCount; t += 3) {
    const ia = getIndex(t);
    const ib = getIndex(t + 1);
    const ic = getIndex(t + 2);

    const ax = posAttr.getX(ia);
    const ay = posAttr.getY(ia);
    const az = posAttr.getZ(ia);

    const abx = posAttr.getX(ib) - ax;
    const aby = posAttr.getY(ib) - ay;
    const abz = posAttr.getZ(ib) - az;

    const acx = posAttr.getX(ic) - ax;
    const acy = posAttr.getY(ic) - ay;
    const acz = posAttr.getZ(ic) - az;

    // Unnormalized cross product gives area-weighted face normal (2x area)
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

  const out = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount; i += 1) {
    const bo = vertexToBucket[i] * 3;
    const vo = i * 3;
    out[vo] = bucketNormals[bo];
    out[vo + 1] = bucketNormals[bo + 1];
    out[vo + 2] = bucketNormals[bo + 2];
  }

  return new THREE.BufferAttribute(out, 3);
}

interface OutlineMaterialUserData {
  isInkOutlineMaterial?: boolean;
  uInkThickness?: { value: number };
}

function createInkOutlineMaterial(thickness: number, color: string): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    side: THREE.BackSide,
    depthWrite: true,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

  const uInkThickness = { value: thickness };
  const userData = mat.userData as OutlineMaterialUserData;
  userData.isInkOutlineMaterial = true;
  userData.uInkThickness = uInkThickness;

  mat.customProgramCacheKey = () => 'ineedafatcat-ink-outline-v3';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uInkThickness = uInkThickness;
    shader.vertexShader = `uniform float uInkThickness;\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vec3 inkOutlineNormal = length(normal) > 0.0001 ? normalize(normal) : vec3(0.0);
transformed += inkOutlineNormal * uInkThickness;`
    );
  };

  return mat;
}

function toToonMaterial(source: THREE.Material): THREE.MeshToonMaterial {
  const src = source as THREE.MeshStandardMaterial;
  const color = src.color ? src.color.clone() : new THREE.Color(0xffffff);
  const toon = new THREE.MeshToonMaterial({
    color,
    gradientMap: getSharedToonGradientMap(),
    map: src.map ?? null,
    alphaMap: src.alphaMap ?? null,
    emissive: src.emissive ? src.emissive.clone() : new THREE.Color(0x000000),
    emissiveIntensity: src.emissiveIntensity ?? 1,
    emissiveMap: src.emissiveMap ?? null,
    transparent: Boolean(src.transparent),
    opacity: typeof src.opacity === 'number' ? src.opacity : 1,
    alphaTest: typeof src.alphaTest === 'number' ? src.alphaTest : 0,
    side: src.side ?? THREE.FrontSide,
    vertexColors: Boolean(src.vertexColors),
    name: `${source.name || 'mat'}_toon`,
  });
  // Mark generated toon material so switching back disposes only the wrapper, not original textures
  toon.userData = { isGeneratedToon: true };
  return toon;
}

function disposeGeneratedToonMaterial(mat: THREE.Material): void {
  if ((mat.userData as { isGeneratedToon?: boolean } | undefined)?.isGeneratedToon) {
    // Do not dispose shared original textures referenced from __origMaterial
    mat.dispose();
  }
}

export function clearInkOutlines(root: THREE.Object3D): void {
  const toRemove: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if ((obj.userData as { isInkOutline?: boolean } | undefined)?.isInkOutline) {
      toRemove.push(obj);
    }
  });

  for (const outline of toRemove) {
    outline.parent?.remove(outline);
    if (outline instanceof THREE.Mesh) {
      const mat = outline.material;
      if (Array.isArray(mat)) {
        for (const m of mat) disposeMaterial(m);
      } else if (mat) {
        disposeMaterial(mat);
      }
      if ((outline.userData as { ownsOutlineGeometry?: boolean } | undefined)?.ownsOutlineGeometry) {
        outline.geometry?.dispose();
      }
    }
  }
}

export interface StyleOutlineOptions {
  toonEnabled: boolean;
  inkEnabled: boolean;
  inkThickness: number;
  inkColor: string;
}

export function applyStyleAndOutline(
  root: THREE.Object3D,
  options: StyleOutlineOptions
): void {
  clearInkOutlines(root);

  const sourceMeshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh &&
      !(obj.userData as { isInkOutline?: boolean } | undefined)?.isInkOutline
    ) {
      sourceMeshes.push(obj);
    }
  });

  for (const mesh of sourceMeshes) {
    // Ensure base front-face mesh has normals if missing (e.g. raw Hunyuan3D-2 GLBs)
    if (mesh.geometry && !mesh.geometry.getAttribute('normal')) {
      mesh.geometry.computeVertexNormals();
    }

    // Toon shading swap / restore
    if (!mesh.userData.__origMaterial) {
      mesh.userData.__origMaterial = mesh.material;
    }
    const origMat = mesh.userData.__origMaterial as THREE.Material | THREE.Material[];
    const currentMat = mesh.material;

    if (options.toonEnabled) {
      const alreadyToon = Array.isArray(currentMat)
        ? currentMat.every((m) => (m.userData as { isGeneratedToon?: boolean }).isGeneratedToon)
        : Boolean((currentMat.userData as { isGeneratedToon?: boolean }).isGeneratedToon);

      if (!alreadyToon) {
        mesh.material = Array.isArray(origMat)
          ? origMat.map((m) => toToonMaterial(m))
          : toToonMaterial(origMat);
      }
    } else if (currentMat !== origMat) {
      if (Array.isArray(currentMat)) {
        for (const m of currentMat) disposeGeneratedToonMaterial(m);
      } else {
        disposeGeneratedToonMaterial(currentMat);
      }
      mesh.material = origMat;
    }

    // 2D Inverted-Hull BackSide Ink Outline with seam-welded smooth normals on cloned geometry
    if (options.inkEnabled && mesh.geometry) {
      const outlineGeometry = mesh.geometry.clone();
      outlineGeometry.setAttribute('normal', computeSmoothOutlineNormals(mesh.geometry));
      const outlineMat = createInkOutlineMaterial(options.inkThickness, options.inkColor);

      if (mesh instanceof THREE.SkinnedMesh && mesh.skeleton) {
        const outlineSkinned = new THREE.SkinnedMesh(outlineGeometry, outlineMat);
        outlineSkinned.bind(mesh.skeleton, mesh.bindMatrix);
        outlineSkinned.name = `${mesh.name || 'mesh'}_ink_outline`;
        outlineSkinned.userData = { isInkOutline: true, ownsOutlineGeometry: true };
        outlineSkinned.castShadow = false;
        outlineSkinned.receiveShadow = false;
        outlineSkinned.frustumCulled = false;
        mesh.add(outlineSkinned);
      } else {
        const outlineMesh = new THREE.Mesh(outlineGeometry, outlineMat);
        outlineMesh.name = `${mesh.name || 'mesh'}_ink_outline`;
        outlineMesh.userData = { isInkOutline: true, ownsOutlineGeometry: true };
        outlineMesh.castShadow = false;
        outlineMesh.receiveShadow = false;
        mesh.add(outlineMesh);
      }
    }
  }
}

export function updateInkOutlineParams(
  root: THREE.Object3D,
  thickness: number,
  color: string
): void {
  const parsedColor = new THREE.Color(color);
  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh &&
      (obj.userData as { isInkOutline?: boolean } | undefined)?.isInkOutline
    ) {
      const mat = obj.material;
      if (mat instanceof THREE.MeshBasicMaterial) {
        mat.color.copy(parsedColor);
        const ud = mat.userData as OutlineMaterialUserData;
        if (ud.uInkThickness) {
          ud.uInkThickness.value = thickness;
        }
      }
    }
  });
}
