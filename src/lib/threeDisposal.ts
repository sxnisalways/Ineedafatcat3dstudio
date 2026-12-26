import * as THREE from 'three';

const TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
  'lightMap',
  'gradientMap',
  'specularMap',
  'envMap',
] as const;

function isSharedTexture(tex: THREE.Texture): boolean {
  return Boolean((tex.userData as { sharedResource?: boolean } | undefined)?.sharedResource);
}

export function disposeMaterial(material: THREE.Material): void {
  const matRecord = material as unknown as Record<string, unknown>;
  for (const key of TEXTURE_KEYS) {
    const val = matRecord[key];
    if (val instanceof THREE.Texture && !isSharedTexture(val)) {
      val.dispose();
    }
  }
  material.dispose();
}

export function disposeObject3D(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry) {
        geometries.add(obj.geometry);
      }
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) {
          materials.add(m);
        }
      } else if (obj.material) {
        materials.add(obj.material);
      }
      const orig = obj.userData.__origMaterial as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(orig)) {
        for (const m of orig) {
          materials.add(m);
        }
      } else if (orig) {
        materials.add(orig);
      }
      delete obj.userData.__origMaterial;
    }
  });

  for (const geo of geometries) {
    geo.dispose();
  }
  for (const mat of materials) {
    disposeMaterial(mat);
  }
}

export function safeRevokeObjectURL(url: string | null | undefined): void {
  if (url && url.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke errors
    }
  }
}
