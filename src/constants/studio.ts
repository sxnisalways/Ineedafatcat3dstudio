import type {
  BackdropSettings,
  CameraPresetSpec,
  CameraState,
  CharacterSlotState,
  InkOutlineSettings,
  LightingSettings,
  MultiAngleSpec,
  OptimizeOptions,
  OptimizePresetId,
  OverlaySettings,
} from '../types/studio';

export const MAX_PIXEL_RATIO = 1.5;
export const MAX_STAGE_SLOTS = 2;
export const SHOT_SCHEMA_VERSION = '1.0' as const;

export const SINGLE_SLOT_POSITION: [number, number, number] = [0, 0, 0];
export const DUAL_SLOT_X = { A: -0.55, B: 0.55 } as const;

export const DRIVE_LIMIT_MB = {
  SAFE_MAX: 4.0,
  WARN_MAX: 9.5,
  HARD_CEILING: 10.0,
} as const;

export interface PresetMetadata {
  id: OptimizePresetId;
  label: string;
  description: string;
  defaults: OptimizeOptions;
}

export const OPTIMIZE_PRESETS: Record<OptimizePresetId, PresetMetadata> = {
  '3ds_ready': {
    id: '3ds_ready',
    label: '3ds Ready (แนะนำ)',
    description: 'เป้าหมายไม่เกิน 35,000 tris • เท็กซ์เจอร์ 1024px WebP 85% • Weld + Simplify + Dedup + Prune + Quantize',
    defaults: {
      preset: '3ds_ready',
      targetTriangles: 35_000,
      triangleRatio: 0.35,
      maxTextureSize: 1024,
      textureFormat: 'webp',
      quality: 0.85,
      simplifyError: 0.015,
    },
  },
  ultra_light_ipad: {
    id: 'ultra_light_ipad',
    label: 'Ultra-Light iPad',
    description: 'เป้าหมายไม่เกิน 20,000 tris • เท็กซ์เจอร์ 512px WebP 80% • เบาสุดสำหรับ iPad Gen 9 RAM 3 GB',
    defaults: {
      preset: 'ultra_light_ipad',
      targetTriangles: 20_000,
      triangleRatio: 0.2,
      maxTextureSize: 512,
      textureFormat: 'webp',
      quality: 0.8,
      simplifyError: 0.025,
    },
  },
  custom: {
    id: 'custom',
    label: 'กำหนดเอง (Custom)',
    description: 'ปรับสัดส่วนสามเหลี่ยม ขนาดเท็กซ์เจอร์ ฟอร์แมต (WebP / JPEG / PNG) และคุณภาพได้อิสระ',
    defaults: {
      preset: 'custom',
      triangleRatio: 0.5,
      maxTextureSize: 1024,
      textureFormat: 'webp',
      quality: 0.85,
      simplifyError: 0.015,
    },
  },
};

export const DEFAULT_CAMERA_STATE: CameraState = {
  position: [0, 1.15, 4.15],
  target: [0, 0.85, 0],
  fov: 42,
};

export const CAMERA_PRESETS: CameraPresetSpec[] = [
  {
    id: 'front',
    label: 'หน้าตรง (Front)',
    position: [0, 1.15, 4.15],
    target: [0, 0.85, 0],
    fov: 42,
  },
  {
    id: 'three_quarter_left',
    label: 'เฉียง 3/4 ซ้าย',
    position: [-2.65, 1.25, 3.25],
    target: [0, 0.85, 0],
    fov: 42,
  },
  {
    id: 'three_quarter_right',
    label: 'เฉียง 3/4 ขวา',
    position: [2.75, 1.25, 3.25],
    target: [0, 0.85, 0],
    fov: 42,
  },
  {
    id: 'side',
    label: 'หันข้าง (Side)',
    position: [3.85, 1.1, 0.15],
    target: [0, 0.85, 0],
    fov: 42,
  },
  {
    id: 'low_hero',
    label: 'มุมเงย (Low Hero)',
    position: [0.7, 0.45, 3.65],
    target: [0, 1.0, 0],
    fov: 48,
  },
  {
    id: 'closeup_face',
    label: 'Close-up ใบหน้า',
    position: [-0.25, 1.48, 1.75],
    target: [-0.28, 1.38, 0],
    fov: 34,
  },
];

export const MULTI_ANGLE_SPECS: MultiAngleSpec[] = [
  {
    key: 'front',
    label: 'หน้าตรง (Front)',
    azimuthDeg: 0,
    elevationDeg: 6,
    distanceMultiplier: 1.05,
    targetHeightRatio: 0.5,
    fovScale: 1.0,
  },
  {
    key: 'three_quarter_left',
    label: 'เฉียง 3/4 ซ้าย',
    azimuthDeg: -38,
    elevationDeg: 8,
    distanceMultiplier: 1.06,
    targetHeightRatio: 0.5,
    fovScale: 1.0,
  },
  {
    key: 'three_quarter_right',
    label: 'เฉียง 3/4 ขวา',
    azimuthDeg: 38,
    elevationDeg: 8,
    distanceMultiplier: 1.06,
    targetHeightRatio: 0.5,
    fovScale: 1.0,
  },
  {
    key: 'side_left',
    label: 'ด้านข้างซ้าย (Side)',
    azimuthDeg: -90,
    elevationDeg: 6,
    distanceMultiplier: 1.08,
    targetHeightRatio: 0.5,
    fovScale: 1.0,
  },
  {
    key: 'back',
    label: 'ด้านหลัง (Back)',
    azimuthDeg: 180,
    elevationDeg: 8,
    distanceMultiplier: 1.05,
    targetHeightRatio: 0.5,
    fovScale: 1.0,
  },
  {
    key: 'closeup',
    label: 'Close-up ใบหน้า',
    azimuthDeg: -10,
    elevationDeg: 7,
    distanceMultiplier: 0.88,
    targetHeightRatio: 0.6,
    fovScale: 0.9,
  },
];

export const DEFAULT_BACKDROP_SETTINGS: BackdropSettings = {
  mode: 'studio_dark',
  imageUrl: null,
  imageName: null,
  fit: 'cover',
  blur: 0,
  vignette: 25,
  brightness: 100,
  tintColor: '#0F172A',
  tintOpacity: 0,
};

export const DEFAULT_LIGHTING_SETTINGS: LightingSettings = {
  toonEnabled: true,
  keyIntensity: 1.6,
  keyAzimuth: 38,
  keyElevation: 48,
  keyColor: '#FFFFFF',
  rimIntensity: 1.15,
  rimColor: '#22D3EE',
  ambientIntensity: 0.65,
};

export const DEFAULT_INK_OUTLINE_SETTINGS: InkOutlineSettings = {
  enabled: true,
  thickness: 0.014,
  color: '#0A0A0F',
};

export const DEFAULT_OVERLAY_SETTINGS: OverlaySettings = {
  youtubeShortsSafeZone: false,
  tiktokSafeZone: false,
  ruleOfThirds: true,
  thaiKaraokePreview: false,
};

export const createInitialSlotState = (slot: 'A' | 'B'): CharacterSlotState => ({
  slot,
  sourceType: 'empty',
  name: slot === 'A' ? 'Slot A (ว่าง)' : 'Slot B (ว่าง)',
  visible: true,
  transform: {
    position: [...SINGLE_SLOT_POSITION],
    rotationDeg: [0, 0, 0],
    scale: 1.0,
  },
  loadToken: 0,
  animationNames: [],
  activeClipIndex: 0,
  isPlaying: true,
  animTime: 0,
  animDuration: 0,
});

export const INDEXED_DB_CONFIG = {
  dbName: 'ineedafatcat-3d-studio-db',
  dbVersion: 1,
  storeName: 'glb_assets',
} as const;
