export type DriveLimitStatus = 'green' | 'amber' | 'red';

export type StudioTabId = 'optimizer' | 'stage' | 'export';

export type StageSubTabId = 'characters' | 'backdrop' | 'lighting' | 'camera';

export interface BoundingBoxDimensions {
  width: number;
  height: number;
  depth: number;
}

export interface GlbForensicReport {
  fileName: string;
  fileSizeBytes: number;
  fileSizeMB: number;
  meshCount: number;
  vertexCount: number;
  triangleCount: number;
  materialCount: number;
  textureCount: number;
  maxTextureWidth: number;
  maxTextureHeight: number;
  textureFormats: string[];
  totalTextureBytes: number;
  boneCount: number;
  skinCount: number;
  isRigged: boolean;
  animationCount: number;
  animationNames: string[];
  boundingBox: BoundingBoxDimensions;
  driveStatus: DriveLimitStatus;
  driveBadgeLabel: string;
}

export type OptimizePresetId = '3ds_ready' | 'ultra_light_ipad' | 'custom';

export type TextureFormat = 'webp' | 'jpeg' | 'png';

export type MaxTextureSize = 512 | 1024 | 2048;

export interface OptimizeOptions {
  preset: OptimizePresetId;
  targetTriangles?: number;
  triangleRatio: number;
  maxTextureSize: MaxTextureSize;
  textureFormat: TextureFormat;
  quality: number; // 0.60 - 0.95
  simplifyError: number;
}

export interface OptimizeSavings {
  bytesSavedPct: number;
  trianglesSavedPct: number;
  textureBytesSavedPct: number;
}

export interface OptimizeResult {
  beforeReport: GlbForensicReport;
  afterReport: GlbForensicReport;
  optimizedBytes: Uint8Array;
  effectiveTextureFormat: string;
  durationMs: number;
  savings: OptimizeSavings;
}

export interface TextureTranscodeOptions {
  maxSize: number;
  format: TextureFormat;
  quality: number;
}

export interface TextureTranscodeOutput {
  bytes: Uint8Array;
  mimeType: string;
  width: number;
  height: number;
  resized: boolean;
}

export type TextureTranscoderFn = (
  imageBytes: Uint8Array,
  mimeType: string,
  options: TextureTranscodeOptions
) => Promise<TextureTranscodeOutput>;

export type BackdropMode = 'custom_image' | 'transparent' | 'chroma_green' | 'studio_dark';

export type BackdropFitMode = 'cover' | 'contain';

export interface BackdropSettings {
  mode: BackdropMode;
  imageUrl: string | null;
  imageName: string | null;
  fit: BackdropFitMode;
  blur: number; // 0 - 20 px
  vignette: number; // 0 - 100 %
  brightness: number; // 50 - 150 %
  tintColor: string;
  tintOpacity: number; // 0 - 0.6
}

export type SlotId = 'A' | 'B';

export type CharacterSourceType = 'empty' | 'demo_host' | 'demo_cat' | 'uploaded' | 'library';

export interface CharacterTransform {
  position: [number, number, number];
  rotationDeg: [number, number, number]; // [pitch X, yaw Y, roll Z]
  scale: number;
}

export interface CharacterSlotState {
  slot: SlotId;
  sourceType: CharacterSourceType;
  name: string;
  visible: boolean;
  transform: CharacterTransform;
  glbBytes?: Uint8Array;
  loadToken: number;
  assetId?: string;
  animationNames: string[];
  activeClipIndex: number;
  isPlaying: boolean;
  animTime: number;
  animDuration: number;
}

export interface LightingSettings {
  toonEnabled: boolean;
  keyIntensity: number;
  keyAzimuth: number;
  keyElevation: number;
  keyColor: string;
  rimIntensity: number;
  rimColor: string;
  ambientIntensity: number;
}

export interface InkOutlineSettings {
  enabled: boolean;
  thickness: number; // 0.005 - 0.05
  color: string; // default #0A0A0F
}

export interface CameraState {
  position: [number, number, number];
  target: [number, number, number];
  fov: number; // 20 - 75
}

export interface CameraPresetSpec {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface OverlaySettings {
  youtubeShortsSafeZone: boolean;
  tiktokSafeZone: boolean;
  ruleOfThirds: boolean;
  thaiKaraokePreview: boolean;
}

export interface ShotJsonCharacter {
  slot: SlotId;
  name: string;
  visible: boolean;
  transform: {
    position: [number, number, number];
    rotationDeg: [number, number, number];
    scale: number;
  };
}

export interface ShotJsonV1 {
  schemaVersion: '1.0';
  aspectRatio: '9:16';
  exportedAt: string;
  camera: {
    position: [number, number, number];
    target: [number, number, number];
    fov: number;
  };
  lighting: {
    key: {
      intensity: number;
      color: string;
      azimuth: number;
      elevation: number;
    };
    rim: {
      intensity: number;
      color: string;
    };
    ambient: {
      intensity: number;
    };
  };
  inkOutline: {
    enabled: boolean;
    thickness: number;
    color: string;
  };
  background: {
    mode: BackdropMode;
    blur: number;
    vignette: number;
    brightness: number;
  };
  characters: ShotJsonCharacter[];
}

export type PngAngleKey =
  | 'front'
  | 'three_quarter_left'
  | 'three_quarter_right'
  | 'side_left'
  | 'back'
  | 'closeup';

export type ExportResolution = '1080x1920' | '1024x1024';

export interface MultiAngleSpec {
  key: PngAngleKey;
  label: string;
  azimuthDeg: number;
  elevationDeg: number;
  distanceMultiplier: number;
  targetHeightRatio: number;
  fovScale: number;
}

export interface CapturedAnglePng {
  key: PngAngleKey;
  label: string;
  fileName: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface LibraryAssetRecord {
  id: string;
  name: string;
  sizeBytes: number;
  triangleCount: number;
  vertexCount: number;
  textureInfo: string;
  isRigged: boolean;
  animationCount: number;
  createdAt: string;
  bytes: ArrayBuffer;
}

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

export interface StageCanvasHandle {
  applyCameraPreset: (preset: CameraPresetSpec) => void;
  resetCamera: () => void;
  setFov: (fov: number) => void;
  autoGroundSlot: (slot: SlotId) => void;
  scrubSlotAnimation: (slot: SlotId, timeSec: number) => void;
  getLiveCameraState: () => CameraState;
  triggerResize: () => void;
  captureMultiAnglePack: (resolution: ExportResolution) => Promise<CapturedAnglePng[]>;
}
