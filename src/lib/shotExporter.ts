import { SHOT_SCHEMA_VERSION } from '../constants/studio';
import type {
  BackdropSettings,
  CameraState,
  CharacterSlotState,
  InkOutlineSettings,
  LightingSettings,
  ShotJsonV1,
} from '../types/studio';

function round3(value: number): number {
  return Number((Number.isFinite(value) ? value : 0).toFixed(3));
}

export interface BuildShotJsonInput {
  camera: CameraState;
  lighting: LightingSettings;
  inkOutline: InkOutlineSettings;
  backdrop: BackdropSettings;
  slots: [CharacterSlotState, CharacterSlotState];
  exportedAt?: string;
}

export function buildShotJson(input: BuildShotJsonInput): ShotJsonV1 {
  const activeCharacters = input.slots
    .filter((s) => s.sourceType !== 'empty')
    .map((s) => ({
      slot: s.slot,
      name: s.name,
      visible: s.visible,
      transform: {
        position: [
          round3(s.transform.position[0]),
          round3(s.transform.position[1]),
          round3(s.transform.position[2]),
        ] as [number, number, number],
        rotationDeg: [
          round3(s.transform.rotationDeg[0]),
          round3(s.transform.rotationDeg[1]),
          round3(s.transform.rotationDeg[2]),
        ] as [number, number, number],
        scale: round3(s.transform.scale),
      },
    }));

  return {
    schemaVersion: SHOT_SCHEMA_VERSION,
    aspectRatio: '9:16',
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    camera: {
      position: [
        round3(input.camera.position[0]),
        round3(input.camera.position[1]),
        round3(input.camera.position[2]),
      ],
      target: [
        round3(input.camera.target[0]),
        round3(input.camera.target[1]),
        round3(input.camera.target[2]),
      ],
      fov: round3(input.camera.fov),
    },
    lighting: {
      key: {
        intensity: round3(input.lighting.keyIntensity),
        color: input.lighting.keyColor,
        azimuth: round3(input.lighting.keyAzimuth),
        elevation: round3(input.lighting.keyElevation),
      },
      rim: {
        intensity: round3(input.lighting.rimIntensity),
        color: input.lighting.rimColor,
      },
      ambient: {
        intensity: round3(input.lighting.ambientIntensity),
      },
    },
    inkOutline: {
      enabled: input.inkOutline.enabled,
      thickness: round3(input.inkOutline.thickness),
      color: input.inkOutline.color,
    },
    background: {
      mode: input.backdrop.mode,
      blur: round3(input.backdrop.blur),
      vignette: round3(input.backdrop.vignette),
      brightness: round3(input.backdrop.brightness),
    },
    characters: activeCharacters,
  };
}

export function validateShotJson(data: unknown): data is ShotJsonV1 {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Record<string, unknown>;
  if (obj.schemaVersion !== '1.0' || obj.aspectRatio !== '9:16') return false;
  if (typeof obj.exportedAt !== 'string' || Number.isNaN(Date.parse(obj.exportedAt))) {
    return false;
  }
  const cam = obj.camera as Record<string, unknown> | undefined;
  if (!cam || !Array.isArray(cam.position) || cam.position.length !== 3) return false;
  if (!Array.isArray(cam.target) || cam.target.length !== 3) return false;
  if (typeof cam.fov !== 'number') return false;
  if (!obj.lighting || typeof obj.lighting !== 'object') return false;
  if (!obj.inkOutline || typeof obj.inkOutline !== 'object') return false;
  if (!obj.background || typeof obj.background !== 'object') return false;
  if (!Array.isArray(obj.characters)) return false;
  return true;
}
