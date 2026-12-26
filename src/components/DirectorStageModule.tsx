import { useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowDownToLine,
  Camera,
  Crosshair,
  Eye,
  EyeOff,
  FolderArchive,
  Image as ImageIcon,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { CAMERA_PRESETS } from '../constants/studio';
import { safeRevokeObjectURL } from '../lib/threeDisposal';
import { StageCanvas } from './StageCanvas';
import type {
  BackdropFitMode,
  BackdropMode,
  BackdropSettings,
  CameraPresetSpec,
  CameraState,
  CharacterSlotState,
  InkOutlineSettings,
  LightingSettings,
  OverlaySettings,
  SlotId,
  StageCanvasHandle,
  StageSubTabId,
  ToastTone,
} from '../types/studio';

interface DirectorStageModuleProps {
  stageRef: React.RefObject<StageCanvasHandle | null>;
  slots: [CharacterSlotState, CharacterSlotState];
  backdrop: BackdropSettings;
  lighting: LightingSettings;
  inkOutline: InkOutlineSettings;
  overlays: OverlaySettings;
  cameraFov: number;
  onLoadDemoPair: () => void;
  onLoadDemoSlot: (slot: SlotId, kind: 'demo_host' | 'demo_cat') => void;
  onUploadSlotGlb: (slot: SlotId, file: File) => void;
  onOpenLibrary: () => void;
  onUpdateSlot: (
    slot: SlotId,
    updater: (prev: CharacterSlotState) => CharacterSlotState
  ) => void;
  onClearSlot: (slot: SlotId) => void;
  onUpdateBackdrop: (patch: Partial<BackdropSettings>) => void;
  onUpdateLighting: (patch: Partial<LightingSettings>) => void;
  onUpdateInkOutline: (patch: Partial<InkOutlineSettings>) => void;
  onUpdateOverlays: (patch: Partial<OverlaySettings>) => void;
  onCameraChange: (cam: CameraState) => void;
  onSlotAnimationMeta: (slot: SlotId, animationNames: string[], duration: number) => void;
  onSlotGroundOffset: (slot: SlotId, yPosition: number) => void;
  onNotify: (message: string, tone: ToastTone) => void;
}

const SUB_TABS: Array<{ id: StageSubTabId; label: string; icon: typeof Users }> = [
  { id: 'characters', label: 'ตัวละคร', icon: Users },
  { id: 'backdrop', label: 'ฉากหลังเฉพาะตอน', icon: ImageIcon },
  { id: 'lighting', label: 'แสง & เส้น 2D', icon: Sun },
  { id: 'camera', label: 'กล้อง & Safe Zone', icon: Camera },
];

const BACKDROP_MODES: Array<{ id: BackdropMode; label: string; desc: string }> = [
  { id: 'custom_image', label: 'ฉากเฉพาะตอน (รูปอัปโหลด)', desc: 'JPG / PNG / WebP' },
  { id: 'transparent', label: 'พื้นใส (Transparent)', desc: 'Alpha Grid' },
  { id: 'chroma_green', label: 'ฉากเขียว (Chroma Key #00FF00)', desc: 'ตัดพื้นหลังง่าย' },
  { id: 'studio_dark', label: 'พื้นมืดสตูดิโอ (#0F172A)', desc: 'โทนเข้มคมชัด' },
];

export function DirectorStageModule({
  stageRef,
  slots,
  backdrop,
  lighting,
  inkOutline,
  overlays,
  cameraFov,
  onLoadDemoPair,
  onLoadDemoSlot,
  onUploadSlotGlb,
  onOpenLibrary,
  onUpdateSlot,
  onClearSlot,
  onUpdateBackdrop,
  onUpdateLighting,
  onUpdateInkOutline,
  onUpdateOverlays,
  onCameraChange,
  onSlotAnimationMeta,
  onSlotGroundOffset,
  onNotify,
}: DirectorStageModuleProps) {
  const [subTab, setSubTab] = useState<StageSubTabId>('characters');
  const [activeSlot, setActiveSlot] = useState<SlotId>('A');
  const backdropInputRef = useRef<HTMLInputElement | null>(null);
  const slotFileInputRef = useRef<HTMLInputElement | null>(null);

  const currentSlot = slots[activeSlot === 'A' ? 0 : 1];

  const handleBackdropFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (backdrop.imageUrl) {
      safeRevokeObjectURL(backdrop.imageUrl);
    }
    const url = URL.createObjectURL(file);
    onUpdateBackdrop({
      mode: 'custom_image',
      imageUrl: url,
      imageName: file.name,
    });
    onNotify(`ตั้งฉากหลังเฉพาะตอน: ${file.name}`, 'success');
    e.target.value = '';
  };

  const handleSlotFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadSlotGlb(activeSlot, file);
    }
    e.target.value = '';
  };

  const updateTransformAxis = (
    field: 'position' | 'rotationDeg',
    axisIdx: 0 | 1 | 2,
    value: number
  ) => {
    onUpdateSlot(activeSlot, (prev) => {
      const nextTuple = [...prev.transform[field]] as [number, number, number];
      nextTuple[axisIdx] = value;
      return {
        ...prev,
        transform: {
          ...prev.transform,
          [field]: nextTuple,
        },
      };
    });
  };

  const applyPreset = (preset: CameraPresetSpec) => {
    stageRef.current?.applyCameraPreset(preset);
    onNotify(`เปลี่ยนมุมกล้องเป็น "${preset.label}"`, 'info');
  };

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-3 py-4 sm:px-5">
      {/* Quick top toolbar */}
      <div className="studio-surface flex flex-wrap items-center justify-between gap-2.5 rounded-2xl p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="load-demo-rig-btn"
            onClick={onLoadDemoPair}
            className="flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-extrabold text-slate-950 transition hover:bg-amber-400"
          >
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>โหลดตัวละครตัวอย่าง (Host + แมวส้ม)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              stageRef.current?.resetCamera();
              onNotify('รีเซ็ตมุมกล้องกลับค่าเริ่มต้นแล้ว', 'info');
            }}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-600 bg-[#161F30] px-3.5 text-sm font-semibold text-slate-200 transition hover:border-cyan-400 hover:text-cyan-200"
          >
            <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>รีเซ็ตกล้อง</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {slots.map((s) => (
            <span
              key={s.slot}
              className={`rounded-full border px-3 py-1 font-semibold ${
                s.sourceType === 'empty'
                  ? 'border-slate-700 bg-[#0B0F17] text-slate-400'
                  : 'border-cyan-400/45 bg-cyan-500/15 text-cyan-200'
              }`}
            >
              Slot {s.slot}: {s.sourceType === 'empty' ? 'ว่าง' : s.name}
            </span>
          ))}
        </div>
      </div>

      {/* Main layout: Desktop side-by-side / iPad Portrait stacked */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* 9:16 Viewport Column */}
        <section className="studio-surface flex flex-col items-center gap-3 rounded-2xl p-3.5 sm:p-4 lg:col-span-5 lg:sticky lg:top-20">
          <div className="flex w-full items-center justify-between text-xs text-slate-300">
            <span className="font-bold text-amber-400">
              เวทีจัดมุมกล้อง 9:16 (ไม่มีฉาก 3D สำเร็จรูป)
            </span>
            <span className="text-slate-400">ลากเพื่อหมุน / ซูมเพื่อจัดเฟรม</span>
          </div>

          <StageCanvas
            ref={stageRef}
            slots={slots}
            backdrop={backdrop}
            lighting={lighting}
            inkOutline={inkOutline}
            overlays={overlays}
            onCameraChange={onCameraChange}
            onSlotAnimationMeta={onSlotAnimationMeta}
            onSlotGroundOffset={onSlotGroundOffset}
            onNotify={onNotify}
          />
        </section>

        {/* Controls Panel Column */}
        <section className="studio-surface flex flex-col overflow-hidden rounded-2xl lg:col-span-7">
          {/* Sub-tabs */}
          <div
            role="tablist"
            aria-label="แผงควบคุมเวที 9:16"
            className="tablist-scroll border-b border-slate-700/70 bg-[#0B0F17]/70 px-2 pt-1.5"
          >
            {SUB_TABS.map((t) => {
              const Icon = t.icon;
              const selected = subTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-testid={`stage-subtab-${t.id}`}
                  onClick={() => setSubTab(t.id)}
                  className={`flex min-h-[44px] flex-none snap-start items-center gap-1.5 rounded-t-xl px-3.5 text-sm font-semibold whitespace-nowrap transition ${
                    selected
                      ? 'bg-[#161F30] text-amber-400'
                      : 'text-slate-300 hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-4 sm:p-5">
            {/* Sub-tab 1: Characters (Slot A / Slot B) */}
            {subTab === 'characters' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5">
                  {(['A', 'B'] as SlotId[]).map((slotId) => {
                    const st = slots[slotId === 'A' ? 0 : 1];
                    const active = activeSlot === slotId;
                    return (
                      <button
                        key={slotId}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setActiveSlot(slotId)}
                        className={`flex min-h-[48px] flex-col items-start rounded-xl border px-3.5 py-2 text-left transition ${
                          active
                            ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                            : 'border-slate-700 bg-[#0B0F17]/60 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <span className="text-sm font-extrabold">Slot {slotId}</span>
                        <span className="truncate w-full text-xs text-slate-400">
                          {st.sourceType === 'empty' ? 'ว่าง (สูงสุด 2 โมเดล)' : st.name}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Load source buttons */}
                <div className="studio-surface-elevated space-y-2.5 rounded-xl p-3.5">
                  <p className="text-xs font-bold text-slate-300">
                    โหลดตัวละครลงใน Slot {activeSlot}
                  </p>
                  <input
                    ref={slotFileInputRef}
                    type="file"
                    data-testid="slot-glb-file-input"
                    onChange={handleSlotFileChange}
                    className="visually-hidden"
                  />
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <button
                      type="button"
                      onClick={() => onLoadDemoSlot(activeSlot, 'demo_host')}
                      className="flex min-h-[44px] items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 px-2.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
                    >
                      Host ตัวอย่าง
                    </button>
                    <button
                      type="button"
                      onClick={() => onLoadDemoSlot(activeSlot, 'demo_cat')}
                      className="flex min-h-[44px] items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 px-2.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
                    >
                      แมวส้ม ตัวอย่าง
                    </button>
                    <button
                      type="button"
                      onClick={() => slotFileInputRef.current?.click()}
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-600 bg-[#0B0F17] px-2.5 text-xs font-bold text-slate-200 transition hover:border-cyan-400"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>อัปโหลด .glb</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenLibrary}
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-cyan-400/45 bg-cyan-500/15 px-2.5 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25"
                    >
                      <FolderArchive className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>จากคลัง</span>
                    </button>
                  </div>
                </div>

                {/* Slot actions & transform controls */}
                {currentSlot.sourceType !== 'empty' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        data-testid="center-slot-btn"
                        onClick={() => {
                          onUpdateSlot(activeSlot, (p) => ({
                            ...p,
                            transform: {
                              ...p.transform,
                              position: [0, p.transform.position[1], 0],
                            },
                          }));
                          onNotify(`จัดกึ่งกลาง Slot ${activeSlot} (X=0, Z=0) เรียบร้อย`, 'success');
                        }}
                        className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
                      >
                        <Crosshair className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>จัดกึ่งกลาง (Center)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => stageRef.current?.autoGroundSlot(activeSlot)}
                        className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/45 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25"
                      >
                        <ArrowDownToLine className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>จัดวางชิดพื้น (Y=0)</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={currentSlot.visible}
                        onClick={() =>
                          onUpdateSlot(activeSlot, (p) => ({ ...p, visible: !p.visible }))
                        }
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-600 bg-[#161F30] px-3.5 text-xs font-bold text-slate-200 transition hover:border-cyan-400"
                      >
                        {currentSlot.visible ? (
                          <>
                            <Eye className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                            <span>กำลังแสดง</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-4 w-4 text-slate-400" aria-hidden="true" />
                            <span>ซ่อนอยู่</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onClearSlot(activeSlot)}
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/15 px-3.5 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        <span>ลบและคืนหน่วยความจำ</span>
                      </button>
                    </div>

                    <div className="studio-surface-elevated grid grid-cols-1 gap-3.5 rounded-xl p-4 sm:grid-cols-2">
                      {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                        <div key={`pos-${axis}`} className="space-y-0.5">
                          <div className="flex justify-between text-xs font-semibold">
                            <label htmlFor={`slot-pos-${axis}`}>ตำแหน่ง Position {axis}</label>
                            <span className="text-amber-400">
                              {currentSlot.transform.position[idx as 0 | 1 | 2].toFixed(2)} m
                            </span>
                          </div>
                          <input
                            id={`slot-pos-${axis}`}
                            type="range"
                            min={-2.5}
                            max={2.5}
                            step={0.02}
                            value={currentSlot.transform.position[idx as 0 | 1 | 2]}
                            onChange={(e) =>
                              updateTransformAxis('position', idx as 0 | 1 | 2, Number(e.target.value))
                            }
                            className="studio-slider"
                          />
                        </div>
                      ))}

                      <div className="space-y-0.5">
                        <div className="flex justify-between text-xs font-semibold">
                          <label htmlFor="slot-scale">ขนาดตัวละคร (Scale)</label>
                          <span className="text-cyan-300">
                            {currentSlot.transform.scale.toFixed(2)}×
                          </span>
                        </div>
                        <input
                          id="slot-scale"
                          type="range"
                          min={0.1}
                          max={3.0}
                          step={0.05}
                          value={currentSlot.transform.scale}
                          onChange={(e) =>
                            onUpdateSlot(activeSlot, (p) => ({
                              ...p,
                              transform: { ...p.transform, scale: Number(e.target.value) },
                            }))
                          }
                          className="studio-slider"
                        />
                      </div>

                      {(
                        [
                          { label: 'ก้ม/เงย Pitch (X)', idx: 0 },
                          { label: 'หันซ้าย/ขวา Yaw (Y)', idx: 1 },
                          { label: 'เอียง Roll (Z)', idx: 2 },
                        ] as const
                      ).map((rot) => (
                        <div key={rot.label} className="space-y-0.5">
                          <div className="flex justify-between text-xs font-semibold">
                            <label htmlFor={`slot-rot-${rot.idx}`}>{rot.label}</label>
                            <span className="text-amber-400">
                              {Math.round(currentSlot.transform.rotationDeg[rot.idx])}°
                            </span>
                          </div>
                          <input
                            id={`slot-rot-${rot.idx}`}
                            type="range"
                            min={-180}
                            max={180}
                            step={1}
                            value={currentSlot.transform.rotationDeg[rot.idx]}
                            onChange={(e) =>
                              updateTransformAxis('rotationDeg', rot.idx, Number(e.target.value))
                            }
                            className="studio-slider"
                          />
                        </div>
                      ))}
                    </div>

                    {/* Animation Controls (only shown when clips exist) */}
                    {currentSlot.animationNames.length > 0 && (
                      <div className="studio-surface-elevated space-y-3 rounded-xl p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-bold text-cyan-300">
                            ควบคุมแอนิเมชัน ({currentSlot.animationNames.length} คลิป)
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateSlot(activeSlot, (p) => ({
                                ...p,
                                isPlaying: !p.isPlaying,
                              }))
                            }
                            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3.5 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25"
                          >
                            {currentSlot.isPlaying ? (
                              <>
                                <Pause className="h-4 w-4" aria-hidden="true" />
                                <span>หยุดชั่วคราว (Pause)</span>
                              </>
                            ) : (
                              <>
                                <Play className="h-4 w-4" aria-hidden="true" />
                                <span>เล่นต่อ (Play)</span>
                              </>
                            )}
                          </button>
                        </div>

                        <div className="space-y-1">
                          <label htmlFor="slot-clip-select" className="block text-xs font-semibold">
                            เลือกคลิปท่าทาง
                          </label>
                          <select
                            id="slot-clip-select"
                            value={currentSlot.activeClipIndex}
                            onChange={(e) =>
                              onUpdateSlot(activeSlot, (p) => ({
                                ...p,
                                activeClipIndex: Number(e.target.value),
                              }))
                            }
                            className="min-h-[44px] w-full rounded-xl border border-slate-600 bg-[#0B0F17] px-3 text-sm text-slate-100"
                          >
                            {currentSlot.animationNames.map((name, i) => (
                              <option key={`${name}-${i}`} value={i}>
                                {name}
                              </option>
                            ))}
                          </select>
                        </div>

                        {currentSlot.animDuration > 0 && (
                          <div className="space-y-0.5">
                            <div className="flex justify-between text-xs font-semibold">
                              <label htmlFor="slot-anim-scrub">ไทม์ไลน์ (Scrubber)</label>
                              <span className="text-slate-300">
                                {currentSlot.animTime.toFixed(2)} /{' '}
                                {currentSlot.animDuration.toFixed(2)} วินาที
                              </span>
                            </div>
                            <input
                              id="slot-anim-scrub"
                              type="range"
                              min={0}
                              max={currentSlot.animDuration}
                              step={0.02}
                              value={currentSlot.animTime}
                              onChange={(e) => {
                                const t = Number(e.target.value);
                                onUpdateSlot(activeSlot, (p) => ({
                                  ...p,
                                  isPlaying: false,
                                  animTime: t,
                                }));
                                stageRef.current?.scrubSlotAnimation(activeSlot, t);
                              }}
                              className="studio-slider"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Sub-tab 2: Custom Episode Backdrop */}
            {subTab === 'backdrop' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {BACKDROP_MODES.map((m) => {
                    const active = backdrop.mode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onUpdateBackdrop({ mode: m.id })}
                        className={`flex min-h-[48px] flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition ${
                          active
                            ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                            : 'border-slate-700 bg-[#0B0F17]/60 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <span className="text-sm font-bold">{m.label}</span>
                        <span className="text-[11px] text-slate-400">{m.desc}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="studio-surface-elevated space-y-3.5 rounded-xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-cyan-300">
                      อัปโหลดรูปฉากหลังเฉพาะตอน (JPG / PNG / WebP)
                    </p>
                    {backdrop.imageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          safeRevokeObjectURL(backdrop.imageUrl);
                          onUpdateBackdrop({
                            imageUrl: null,
                            imageName: null,
                            mode: 'studio_dark',
                          });
                        }}
                        className="flex min-h-[44px] items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>ลบรูปฉาก</span>
                      </button>
                    )}
                  </div>

                  <input
                    ref={backdropInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleBackdropFileChange}
                    className="visually-hidden"
                  />
                  <button
                    type="button"
                    onClick={() => backdropInputRef.current?.click()}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-cyan-400/60 bg-[#0B0F17] px-4 text-sm font-bold text-cyan-200 transition hover:bg-cyan-500/10"
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {backdrop.imageName
                        ? `เปลี่ยนรูปฉาก (${backdrop.imageName})`
                        : 'เลือกรูปฉากเฉพาะตอนจากเครื่อง'}
                    </span>
                  </button>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label htmlFor="backdrop-fit" className="block text-xs font-semibold">
                        การจัดวางรูป (Fit Mode)
                      </label>
                      <select
                        id="backdrop-fit"
                        value={backdrop.fit}
                        onChange={(e) =>
                          onUpdateBackdrop({ fit: e.target.value as BackdropFitMode })
                        }
                        className="min-h-[44px] w-full rounded-xl border border-slate-600 bg-[#0B0F17] px-3 text-sm text-slate-100"
                      >
                        <option value="cover">Cover (เต็มกรอบ 9:16)</option>
                        <option value="contain">Contain (เห็นรูปครบทั้งใบ)</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs font-semibold">
                        <label htmlFor="backdrop-tint">สีเคลือบ (Color Tint Overlay)</label>
                        <span className="text-slate-300">
                          {Math.round(backdrop.tintOpacity * 100)}%
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          id="backdrop-tint-color"
                          type="color"
                          aria-label="เลือกสี Color Tint"
                          value={backdrop.tintColor}
                          onChange={(e) => onUpdateBackdrop({ tintColor: e.target.value })}
                          className="h-11 w-14 cursor-pointer rounded-lg border border-slate-600 bg-[#0B0F17] p-1"
                        />
                        <input
                          id="backdrop-tint"
                          type="range"
                          min={0}
                          max={0.6}
                          step={0.02}
                          value={backdrop.tintOpacity}
                          onChange={(e) =>
                            onUpdateBackdrop({ tintOpacity: Number(e.target.value) })
                          }
                          className="studio-slider"
                        />
                      </div>
                    </div>

                    <div className="space-y-0.5">
                      <div className="flex justify-between text-xs font-semibold">
                        <label htmlFor="backdrop-blur">ความเบลอ (Blur)</label>
                        <span className="text-amber-400">{backdrop.blur} px</span>
                      </div>
                      <input
                        id="backdrop-blur"
                        type="range"
                        min={0}
                        max={20}
                        step={1}
                        value={backdrop.blur}
                        onChange={(e) => onUpdateBackdrop({ blur: Number(e.target.value) })}
                        className="studio-slider"
                      />
                    </div>

                    <div className="space-y-0.5">
                      <div className="flex justify-between text-xs font-semibold">
                        <label htmlFor="backdrop-vignette">ขอบมืด (Vignette)</label>
                        <span className="text-amber-400">{backdrop.vignette}%</span>
                      </div>
                      <input
                        id="backdrop-vignette"
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={backdrop.vignette}
                        onChange={(e) =>
                          onUpdateBackdrop({ vignette: Number(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>

                    <div className="space-y-0.5 sm:col-span-2">
                      <div className="flex justify-between text-xs font-semibold">
                        <label htmlFor="backdrop-brightness">ความสว่างฉากหลัง (Brightness)</label>
                        <span className="text-cyan-300">{backdrop.brightness}%</span>
                      </div>
                      <input
                        id="backdrop-brightness"
                        type="range"
                        min={50}
                        max={150}
                        step={1}
                        value={backdrop.brightness}
                        onChange={(e) =>
                          onUpdateBackdrop({ brightness: Number(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Sub-tab 3: 3ds Style & Lighting */}
            {subTab === 'lighting' && (
              <div className="space-y-4">
                <div className="studio-surface-elevated space-y-3 rounded-xl p-4">
                  <p className="text-xs font-bold text-amber-400">
                    สไตล์ภาพ 3ds &amp; เส้นหมึก 2D Ink Outline
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      data-testid="toggle-toon-shading"
                      aria-pressed={lighting.toonEnabled}
                      onClick={() =>
                        onUpdateLighting({ toonEnabled: !lighting.toonEnabled })
                      }
                      className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3.5 text-sm font-bold transition ${
                        lighting.toonEnabled
                          ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                          : 'border-slate-700 bg-[#0B0F17] text-slate-300'
                      }`}
                    >
                      <span>Toon Shading (เซลเฉด)</span>
                      <span>{lighting.toonEnabled ? 'เปิด' : 'ปิด'}</span>
                    </button>

                    <button
                      type="button"
                      data-testid="toggle-ink-outline"
                      aria-pressed={inkOutline.enabled}
                      onClick={() =>
                        onUpdateInkOutline({ enabled: !inkOutline.enabled })
                      }
                      className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3.5 text-sm font-bold transition ${
                        inkOutline.enabled
                          ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                          : 'border-slate-700 bg-[#0B0F17] text-slate-300'
                      }`}
                    >
                      <span>2D Ink Outline (BackSide)</span>
                      <span>{inkOutline.enabled ? 'เปิด' : 'ปิด'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 pt-1 sm:grid-cols-2">
                    <div className="space-y-0.5">
                      <div className="flex justify-between text-xs font-semibold">
                        <label htmlFor="ink-thickness">ความหนาเส้นหมึก (Thickness)</label>
                        <span className="text-cyan-300">{inkOutline.thickness.toFixed(3)}</span>
                      </div>
                      <input
                        id="ink-thickness"
                        type="range"
                        min={0.005}
                        max={0.05}
                        step={0.001}
                        value={inkOutline.thickness}
                        onChange={(e) =>
                          onUpdateInkOutline({ thickness: Number(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-700 bg-[#0B0F17] px-3 py-2">
                      <label htmlFor="ink-color" className="text-xs font-semibold">
                        สีเส้นหมึก ({inkOutline.color})
                      </label>
                      <input
                        id="ink-color"
                        type="color"
                        value={inkOutline.color}
                        onChange={(e) => onUpdateInkOutline({ color: e.target.value })}
                        className="h-10 w-14 cursor-pointer rounded border border-slate-600 bg-transparent p-0.5"
                      />
                    </div>
                  </div>
                </div>

                {/* Lighting Rig */}
                <div className="studio-surface-elevated space-y-3.5 rounded-xl p-4">
                  <p className="text-xs font-bold text-cyan-300">
                    ชุดไฟ 3 จุด (Key / Rim / Ambient)
                  </p>
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div className="space-y-0.5">
                      <div className="flex justify-between text-xs font-semibold">
                        <label htmlFor="key-intensity">ความเข้ม Key Light</label>
                        <span className="text-amber-400">
                          {lighting.keyIntensity.toFixed(2)}
                        </span>
                      </div>
                      <input
                        id="key-intensity"
                        type="range"
                        min={0}
                        max={3.5}
                        step={0.05}
                        value={lighting.keyIntensity}
                        onChange={(e) =>
                          onUpdateLighting({ keyIntensity: Number(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-700 bg-[#0B0F17] px-3 py-2">
                      <label htmlFor="key-color" className="text-xs font-semibold">
                        สี Key Light
                      </label>
                      <input
                        id="key-color"
                        type="color"
                        value={lighting.keyColor}
                        onChange={(e) => onUpdateLighting({ keyColor: e.target.value })}
                        className="h-10 w-14 cursor-pointer rounded border border-slate-600 bg-transparent p-0.5"
                      />
                    </div>

                    <div className="space-y-0.5">
                      <div className="flex justify-between text-xs font-semibold">
                        <label htmlFor="key-azimuth">มุมแนวนอน Key (Azimuth)</label>
                        <span className="text-amber-400">{lighting.keyAzimuth}°</span>
                      </div>
                      <input
                        id="key-azimuth"
                        type="range"
                        min={-180}
                        max={180}
                        step={1}
                        value={lighting.keyAzimuth}
                        onChange={(e) =>
                          onUpdateLighting({ keyAzimuth: Number(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>

                    <div className="space-y-0.5">
                      <div className="flex justify-between text-xs font-semibold">
                        <label htmlFor="key-elevation">มุมสูง Key (Elevation)</label>
                        <span className="text-amber-400">{lighting.keyElevation}°</span>
                      </div>
                      <input
                        id="key-elevation"
                        type="range"
                        min={5}
                        max={85}
                        step={1}
                        value={lighting.keyElevation}
                        onChange={(e) =>
                          onUpdateLighting({ keyElevation: Number(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>

                    <div className="space-y-0.5">
                      <div className="flex justify-between text-xs font-semibold">
                        <label htmlFor="rim-intensity">ความเข้ม Rim Light (ตัดขอบตัวละคร)</label>
                        <span className="text-cyan-300">
                          {lighting.rimIntensity.toFixed(2)}
                        </span>
                      </div>
                      <input
                        id="rim-intensity"
                        type="range"
                        min={0}
                        max={3.0}
                        step={0.05}
                        value={lighting.rimIntensity}
                        onChange={(e) =>
                          onUpdateLighting({ rimIntensity: Number(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-700 bg-[#0B0F17] px-3 py-2">
                      <label htmlFor="rim-color" className="text-xs font-semibold">
                        สี Rim Light
                      </label>
                      <input
                        id="rim-color"
                        type="color"
                        value={lighting.rimColor}
                        onChange={(e) => onUpdateLighting({ rimColor: e.target.value })}
                        className="h-10 w-14 cursor-pointer rounded border border-slate-600 bg-transparent p-0.5"
                      />
                    </div>

                    <div className="space-y-0.5 sm:col-span-2">
                      <div className="flex justify-between text-xs font-semibold">
                        <label htmlFor="ambient-intensity">แสงรอบข้าง Ambient Fill</label>
                        <span className="text-slate-200">
                          {lighting.ambientIntensity.toFixed(2)}
                        </span>
                      </div>
                      <input
                        id="ambient-intensity"
                        type="range"
                        min={0}
                        max={2.0}
                        step={0.05}
                        value={lighting.ambientIntensity}
                        onChange={(e) =>
                          onUpdateLighting({ ambientIntensity: Number(e.target.value) })
                        }
                        className="studio-slider"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Sub-tab 4: Camera Presets & Shorts Safe Zones */}
            {subTab === 'camera' && (
              <div className="space-y-4">
                <div className="studio-surface-elevated space-y-2 rounded-xl p-4">
                  <div className="flex justify-between text-xs font-semibold">
                    <label htmlFor="camera-fov">ระยะเลนส์ / มุมมอง (FOV)</label>
                    <span className="text-amber-400">{Math.round(cameraFov)}°</span>
                  </div>
                  <input
                    id="camera-fov"
                    type="range"
                    min={20}
                    max={75}
                    step={1}
                    value={cameraFov}
                    onChange={(e) => stageRef.current?.setFov(Number(e.target.value))}
                    className="studio-slider"
                  />
                </div>

                <div className="studio-surface-elevated space-y-2.5 rounded-xl p-4">
                  <p className="text-xs font-bold text-amber-400">พรีเซ็ตมุมกล้องด่วน</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {CAMERA_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPreset(p)}
                        className="flex min-h-[44px] items-center justify-center rounded-xl border border-slate-600 bg-[#0B0F17] px-3 text-xs font-bold text-slate-200 transition hover:border-amber-400 hover:text-amber-200"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="studio-surface-elevated space-y-2.5 rounded-xl p-4">
                  <p className="text-xs font-bold text-cyan-300">
                    เส้นนำสายตา &amp; Safe Zone (YouTube Shorts / TikTok)
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      data-testid="toggle-yt-safezone"
                      aria-pressed={overlays.youtubeShortsSafeZone}
                      onClick={() =>
                        onUpdateOverlays({
                          youtubeShortsSafeZone: !overlays.youtubeShortsSafeZone,
                        })
                      }
                      className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3.5 text-sm font-bold transition ${
                        overlays.youtubeShortsSafeZone
                          ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                          : 'border-slate-700 bg-[#0B0F17] text-slate-300'
                      }`}
                    >
                      <span>YouTube Shorts Safe Zone</span>
                      <span>{overlays.youtubeShortsSafeZone ? 'เปิด' : 'ปิด'}</span>
                    </button>

                    <button
                      type="button"
                      data-testid="toggle-tiktok-safezone"
                      aria-pressed={overlays.tiktokSafeZone}
                      onClick={() =>
                        onUpdateOverlays({ tiktokSafeZone: !overlays.tiktokSafeZone })
                      }
                      className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3.5 text-sm font-bold transition ${
                        overlays.tiktokSafeZone
                          ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                          : 'border-slate-700 bg-[#0B0F17] text-slate-300'
                      }`}
                    >
                      <span>TikTok Safe Zone</span>
                      <span>{overlays.tiktokSafeZone ? 'เปิด' : 'ปิด'}</span>
                    </button>

                    <button
                      type="button"
                      data-testid="toggle-thirds"
                      aria-pressed={overlays.ruleOfThirds}
                      onClick={() =>
                        onUpdateOverlays({ ruleOfThirds: !overlays.ruleOfThirds })
                      }
                      className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3.5 text-sm font-bold transition ${
                        overlays.ruleOfThirds
                          ? 'border-slate-300 bg-slate-700/40 text-white'
                          : 'border-slate-700 bg-[#0B0F17] text-slate-300'
                      }`}
                    >
                      <span>เส้นกฎสามส่วน (Rule of Thirds)</span>
                      <span>{overlays.ruleOfThirds ? 'เปิด' : 'ปิด'}</span>
                    </button>

                    <button
                      type="button"
                      data-testid="toggle-karaoke-preview"
                      aria-pressed={overlays.thaiKaraokePreview}
                      onClick={() =>
                        onUpdateOverlays({
                          thaiKaraokePreview: !overlays.thaiKaraokePreview,
                        })
                      }
                      className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3.5 text-sm font-bold transition ${
                        overlays.thaiKaraokePreview
                          ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                          : 'border-slate-700 bg-[#0B0F17] text-slate-300'
                      }`}
                    >
                      <span>ซับคาราโอเกะไทย 62px</span>
                      <span>{overlays.thaiKaraokePreview ? 'เปิด' : 'ปิด'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
