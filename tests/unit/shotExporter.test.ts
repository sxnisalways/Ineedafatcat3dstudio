import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BACKDROP_SETTINGS,
  DEFAULT_CAMERA_STATE,
  DEFAULT_INK_OUTLINE_SETTINGS,
  DEFAULT_LIGHTING_SETTINGS,
  createInitialSlotState,
} from '../../src/constants/studio';
import { buildShotJson, validateShotJson } from '../../src/lib/shotExporter';

describe('3ds Shot JSON Exporter', () => {
  it('builds and validates Shot JSON v1.0 schema matching TASK-001 spec', () => {
    const slotA = {
      ...createInitialSlotState('A'),
      sourceType: 'demo_host' as const,
      name: 'Host',
      transform: {
        position: [0, 0, 0] as [number, number, number],
        rotationDeg: [0, 12.3456, 0] as [number, number, number],
        scale: 1.0,
      },
    };
    const slotB = createInitialSlotState('B'); // empty slot must be omitted

    const shot = buildShotJson({
      camera: DEFAULT_CAMERA_STATE,
      lighting: DEFAULT_LIGHTING_SETTINGS,
      inkOutline: DEFAULT_INK_OUTLINE_SETTINGS,
      backdrop: { ...DEFAULT_BACKDROP_SETTINGS, mode: 'custom_image', blur: 4, vignette: 20 },
      slots: [slotA, slotB],
      exportedAt: '2026-12-26T12:00:00.000Z',
    });

    expect(validateShotJson(shot)).toBe(true);
    expect(shot.schemaVersion).toBe('1.0');
    expect(shot.aspectRatio).toBe('9:16');
    expect(shot.exportedAt).toBe('2026-12-26T12:00:00.000Z');
    expect(shot.camera.fov).toBe(DEFAULT_CAMERA_STATE.fov);
    expect(shot.background.mode).toBe('custom_image');
    expect(shot.background.blur).toBe(4);
    expect(shot.background.vignette).toBe(20);
    expect(shot.inkOutline.color).toBe('#0A0A0F');
    expect(shot.characters).toHaveLength(1);
    expect(shot.characters[0].slot).toBe('A');
    expect(shot.characters[0].transform.rotationDeg[1]).toBe(12.346);
  });
});
