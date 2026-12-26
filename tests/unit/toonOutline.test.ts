import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  applyStyleAndOutline,
  clearInkOutlines,
  computeSmoothOutlineNormals,
} from '../../src/lib/toonOutline';

describe('2D Ink Outline Smooth Normals', () => {
  it('averages normals across coincident split vertices along a UV seam on a hasNormal=False mesh', () => {
    // Two angled faces sharing the edge along X=0 from Y=0 to Y=1,
    // intentionally duplicated across a UV seam with NO normal attribute.
    const positions = new Float32Array([
      // Triangle 0 (tilted left/front, lying in plane X + Z = 0 -> normal (+1, 0, +1)/sqrt(2))
      -1, 0, 1,
      0, 0, 0,
      0, 1, 0,
      // Triangle 1 (tilted right/front, lying in plane -X + Z = 0 -> normal (-1, 0, +1)/sqrt(2))
      0, 0, 0, // coincident split vertex of vertex 1
      1, 0, 1,
      0, 1, 0, // coincident split vertex of vertex 2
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

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geom.setIndex(new THREE.BufferAttribute(indices, 1));

    expect(geom.getAttribute('normal')).toBeUndefined();

    const smooth = computeSmoothOutlineNormals(geom);
    expect(smooth.itemSize).toBe(3);
    expect(smooth.count).toBe(6);

    // Every normal must be finite and unit length (~1.0)
    for (let i = 0; i < smooth.count; i += 1) {
      const len = Math.hypot(smooth.getX(i), smooth.getY(i), smooth.getZ(i));
      expect(Number.isFinite(len)).toBe(true);
      expect(Math.abs(len - 1)).toBeLessThan(1e-5);
    }

    // Coincident seam vertices (1 & 3, and 2 & 5) must share the EXACT same smoothed normal
    for (const [a, b] of [
      [1, 3],
      [2, 5],
    ]) {
      expect(Math.abs(smooth.getX(a) - smooth.getX(b))).toBeLessThan(1e-6);
      expect(Math.abs(smooth.getY(a) - smooth.getY(b))).toBeLessThan(1e-6);
      expect(Math.abs(smooth.getZ(a) - smooth.getZ(b))).toBeLessThan(1e-6);
    }

    // Shared edge bisector between (+1,0,+1) and (-1,0,+1) points straight along +Z
    expect(Math.abs(smooth.getX(1))).toBeLessThan(1e-5);
    expect(Math.abs(smooth.getY(1))).toBeLessThan(1e-5);
    expect(smooth.getZ(1)).toBeCloseTo(1, 5);
  });

  it('supports non-indexed geometries and falls back to [0, 1, 0] for degenerate triangles', () => {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute(
      'position',
      new THREE.BufferAttribute(
        new Float32Array([
          // Degenerate zero-area triangle
          0, 0, 0,
          0, 0, 0,
          1, 0, 0,
        ]),
        3
      )
    );

    const smooth = computeSmoothOutlineNormals(geom);
    expect(smooth.count).toBe(3);
    for (let i = 0; i < 3; i += 1) {
      expect(smooth.getX(i)).toBeCloseTo(0, 6);
      expect(smooth.getY(i)).toBeCloseTo(1, 6);
      expect(smooth.getZ(i)).toBeCloseTo(0, 6);
    }
  });

  it('computes base normals, configures BackSide polygonOffset, and disposes only cloned outline geometry', () => {
    const group = new THREE.Group();
    const geom = new THREE.BufferGeometry();
    geom.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3)
    );
    const baseDisposeSpy = vi.spyOn(geom, 'dispose');
    const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial());
    group.add(mesh);

    applyStyleAndOutline(group, {
      toonEnabled: true,
      inkEnabled: true,
      inkThickness: 0.015,
      inkColor: '#0A0A0F',
    });

    // Base mesh gets front-face normals
    expect(mesh.geometry.getAttribute('normal')).toBeDefined();

    // Outline child has cloned geometry and polygonOffset enabled
    const outline = mesh.children.find(
      (c) => (c.userData as { isInkOutline?: boolean }).isInkOutline
    ) as THREE.Mesh | undefined;
    expect(outline).toBeDefined();
    expect(outline!.geometry).not.toBe(mesh.geometry);
    const mat = outline!.material as THREE.MeshBasicMaterial;
    expect(mat.side).toBe(THREE.BackSide);
    expect(mat.depthWrite).toBe(true);
    expect(mat.polygonOffset).toBe(true);
    expect(mat.polygonOffsetFactor).toBe(1);
    expect(mat.polygonOffsetUnits).toBe(1);

    const outlineDisposeSpy = vi.spyOn(outline!.geometry, 'dispose');
    clearInkOutlines(group);
    expect(outlineDisposeSpy).toHaveBeenCalledTimes(1);
    expect(baseDisposeSpy).not.toHaveBeenCalled();
  });
});
