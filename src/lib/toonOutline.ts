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
  });

  const uInkThickness = { value: thickness };
  const userData = mat.userData as OutlineMaterialUserData;
  userData.isInkOutlineMaterial = true;
  userData.uInkThickness = uInkThickness;

  mat.customProgramCacheKey = () => 'ineedafatcat-ink-outline-v2';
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
      // Outline shares geometry with parent mesh; do NOT dispose shared geometry here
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

    // 2D Inverted-Hull BackSide Ink Outline
    if (options.inkEnabled && mesh.geometry) {
      if (!mesh.geometry.getAttribute('normal')) {
        mesh.geometry.computeVertexNormals();
      }
      const outlineMat = createInkOutlineMaterial(options.inkThickness, options.inkColor);

      if (mesh instanceof THREE.SkinnedMesh && mesh.skeleton) {
        const outlineSkinned = new THREE.SkinnedMesh(mesh.geometry, outlineMat);
        outlineSkinned.bind(mesh.skeleton, mesh.bindMatrix);
        outlineSkinned.name = `${mesh.name || 'mesh'}_ink_outline`;
        outlineSkinned.userData = { isInkOutline: true };
        outlineSkinned.castShadow = false;
        outlineSkinned.receiveShadow = false;
        outlineSkinned.frustumCulled = false;
        mesh.add(outlineSkinned);
      } else {
        const outlineMesh = new THREE.Mesh(mesh.geometry, outlineMat);
        outlineMesh.name = `${mesh.name || 'mesh'}_ink_outline`;
        outlineMesh.userData = { isInkOutline: true };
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
