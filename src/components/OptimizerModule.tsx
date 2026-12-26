import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  ArrowRight,
  Box,
  CheckCircle2,
  CloudUpload,
  Download,
  FileUp,
  Layers,
  Loader2,
  Save,
  Send,
  Share2,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { OPTIMIZE_PRESETS } from '../constants/studio';
import { formatBytesCompact, validateGlbFile } from '../lib/glbForensics';
import { optimizerClient } from '../lib/optimizerClient';
import type {
  DriveLimitStatus,
  GlbForensicReport,
  MaxTextureSize,
  OptimizeOptions,
  OptimizePresetId,
  OptimizeResult,
  SlotId,
  TextureFormat,
  ToastTone,
} from '../types/studio';

interface OptimizerModuleProps {
  onSaveToLibrary: (result: OptimizeResult) => Promise<void>;
  onSendToStage: (bytes: Uint8Array, fileName: string, slot: SlotId) => void;
  onShareToDrive: (blob: Blob, filename: string, mimeType: string) => Promise<void>;
  onDirectSaveToDrive: (blob: Blob, filename: string, mimeType: string) => Promise<boolean>;
  onNotify: (message: string, tone: ToastTone) => void;
}

const DRIVE_BADGE_STYLE: Record<DriveLimitStatus, string> = {
  green: 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300',
  amber: 'border-amber-500/45 bg-amber-500/15 text-amber-300',
  red: 'border-rose-500/45 bg-rose-500/15 text-rose-300',
};

function DriveBadge({ status, label }: { status: DriveLimitStatus; label: string }) {
  return (
    <span
      data-testid="drive-limit-badge"
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${DRIVE_BADGE_STYLE[status]}`}
    >
      {status === 'green' ? (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}

export function OptimizerModule({
  onSaveToLibrary,
  onSendToStage,
  onShareToDrive,
  onDirectSaveToDrive,
  onNotify,
}: OptimizerModuleProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [rawBytes, setRawBytes] = useState<Uint8Array | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [forensic, setForensic] = useState<GlbForensicReport | null>(null);

  const [preset, setPreset] = useState<OptimizePresetId>('3ds_ready');
  const [options, setOptions] = useState<OptimizeOptions>(
    OPTIMIZE_PRESETS['3ds_ready'].defaults
  );

  const [isInspecting, setIsInspecting] = useState(false);
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressMsg, setProgressMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [result, setResult] = useState<OptimizeResult | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingDrive, setIsUploadingDrive] = useState(false);

  const handleLoadFile = async (file: File) => {
    setErrorMsg(null);
    setResult(null);

    const check = await validateGlbFile(file);
    if (!check.ok) {
      setErrorMsg(check.reason);
      onNotify(check.reason, 'warning');
      return;
    }

    setIsInspecting(true);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const report = await optimizerClient.inspect(bytes, file.name);
      setRawBytes(bytes);
      setFileName(file.name);
      setForensic(report);
      onNotify(`ตรวจสอบไฟล์ ${file.name} สำเร็จ (${report.fileSizeMB} MB)`, 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์ GLB นี้ได้';
      setErrorMsg(msg);
      onNotify(msg, 'error');
    } finally {
      setIsInspecting(false);
    }
  };

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleLoadFile(file);
    }
    e.target.value = '';
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleLoadFile(file);
    }
  };

  const selectPreset = (nextPreset: OptimizePresetId) => {
    setPreset(nextPreset);
    setOptions({ ...OPTIMIZE_PRESETS[nextPreset].defaults });
  };

  const handleRunOptimize = async () => {
    if (!rawBytes || !fileName) return;
    setErrorMsg(null);
    setIsOptimizing(true);
    setProgress(2);
    setProgressMsg('กำลังเริ่มงานใน Web Worker...');

    try {
      const optResult = await optimizerClient.optimize(
        rawBytes,
        fileName,
        options,
        (pct, message) => {
          setProgress(pct);
          setProgressMsg(message);
        }
      );
      setResult(optResult);
      onNotify(
        `ย่อไฟล์สำเร็จ! ลดขนาดได้ ${optResult.savings.bytesSavedPct}% (${optResult.afterReport.fileSizeMB} MB)`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างย่อไฟล์ GLB';
      setErrorMsg(msg);
      onNotify(msg, 'error');
    } finally {
      setIsOptimizing(false);
    }
  };

  const buildOptimizedBlob = () => {
    if (!result) return null;
    const baseName = result.afterReport.fileName.replace(/\.glb$/i, '');
    const copy = new Uint8Array(result.optimizedBytes.byteLength);
    copy.set(result.optimizedBytes);
    return {
      filename: `${baseName}_optimized.glb`,
      mimeType: 'model/gltf-binary',
      blob: new Blob([copy.buffer], { type: 'model/gltf-binary' }),
    };
  };

  const handleDownloadOptimized = () => {
    const built = buildOptimizedBlob();
    if (!built) return;
    const url = URL.createObjectURL(built.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = built.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify('เริ่มดาวน์โหลดไฟล์ GLB ที่ย่อแล้ว', 'success');
  };

  const handleShareOptimized = async () => {
    const built = buildOptimizedBlob();
    if (!built) return;
    await onShareToDrive(built.blob, built.filename, built.mimeType);
  };

  const handleDirectDriveOptimized = async () => {
    const built = buildOptimizedBlob();
    if (!built) return;
    setIsUploadingDrive(true);
    try {
      await onDirectSaveToDrive(built.blob, built.filename, built.mimeType);
    } finally {
      setIsUploadingDrive(false);
    }
  };

  const handleSaveLibrary = async () => {
    if (!result) return;
    setIsSaving(true);
    try {
      await onSaveToLibrary(result);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-5 px-3 py-5 sm:px-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left column: Upload & Forensic Inspector */}
        <section className="flex flex-col gap-5 lg:col-span-6">
          <div className="studio-surface rounded-2xl p-4 sm:p-5">
            <div className="mb-3 flex items-center gap-2">
              <FileUp className="h-5 w-5 text-amber-400" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-100">
                1. นำเข้าไฟล์โมเดล 3D (.glb)
              </h2>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={onDrop}
              className={`flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-4 py-7 text-center transition ${
                isDragging
                  ? 'border-amber-400 bg-amber-500/10'
                  : 'border-slate-600/80 bg-[#0B0F17]/70 hover:border-cyan-400/70'
              }`}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#161F30] text-amber-400">
                {isInspecting ? (
                  <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                ) : (
                  <Box className="h-6 w-6" aria-hidden="true" />
                )}
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-100">
                  ลากไฟล์ .glb มาวางที่นี่ หรือเลือกจากเครื่อง / iPad
                </p>
                <p className="text-xs text-slate-400">
                  ประมวลผลในเบราว์เซอร์ 100% ผ่าน Web Worker (ทีละ 1 ไฟล์ เพื่อความปลอดภัยของ RAM บน iPad)
                </p>
              </div>
              <input
                ref={fileInputRef}
                id="glb-file-input"
                type="file"
                data-testid="glb-file-input"
                onChange={onFileChange}
                className="visually-hidden"
              />
              <button
                type="button"
                disabled={isInspecting || isOptimizing}
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FileUp className="h-4 w-4" aria-hidden="true" />
                <span>เลือกไฟล์ .glb จากเครื่อง</span>
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-rose-500/50 bg-rose-950/60 px-3.5 py-2.5 text-sm text-rose-200"
              >
                {errorMsg}
              </div>
            )}
          </div>

          {/* Forensic Inspector Card */}
          <div
            data-testid="forensic-card"
            className="studio-surface rounded-2xl p-4 sm:p-5"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-5 w-5 text-cyan-400" aria-hidden="true" />
                <h2 className="text-base font-bold text-slate-100">
                  Forensic Inspector — รายงานวิเคราะห์ไฟล์ GLB
                </h2>
              </div>
              {forensic && (
                <DriveBadge status={forensic.driveStatus} label={forensic.driveBadgeLabel} />
              )}
            </div>

            {!forensic ? (
              <p className="rounded-xl border border-slate-700/60 bg-[#0B0F17]/50 px-4 py-8 text-center text-sm text-slate-400">
                ยังไม่ได้เลือกไฟล์ GLB — ระบบจะแยกวิเคราะห์ Mesh, Vertex, Triangle, เท็กซ์เจอร์, กระดูก (Rig) และเกณฑ์ Drive 10 MB ให้อัตโนมัติ
              </p>
            ) : (
              <div className="space-y-3">
                <p className="truncate text-sm font-semibold text-cyan-300">
                  ไฟล์: {forensic.fileName}
                </p>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  <div className="studio-surface-elevated rounded-xl p-3">
                    <p className="text-xs text-slate-400">ขนาดไฟล์</p>
                    <p className="mt-0.5 text-lg font-extrabold text-slate-100">
                      {forensic.fileSizeMB.toFixed(2)} MB
                    </p>
                  </div>
                  <div className="studio-surface-elevated rounded-xl p-3">
                    <p className="text-xs text-slate-400">สามเหลี่ยม (Tris)</p>
                    <p className="mt-0.5 text-lg font-extrabold text-amber-400">
                      {forensic.triangleCount.toLocaleString()}
                    </p>
                  </div>
                  <div className="studio-surface-elevated rounded-xl p-3">
                    <p className="text-xs text-slate-400">จุดยอด (Vertices)</p>
                    <p className="mt-0.5 text-lg font-extrabold text-slate-100">
                      {forensic.vertexCount.toLocaleString()}
                    </p>
                  </div>
                  <div className="studio-surface-elevated rounded-xl p-3">
                    <p className="text-xs text-slate-400">Mesh / Material</p>
                    <p className="mt-0.5 text-base font-bold text-slate-100">
                      {forensic.meshCount} / {forensic.materialCount}
                    </p>
                  </div>
                  <div className="studio-surface-elevated rounded-xl p-3">
                    <p className="text-xs text-slate-400">เท็กซ์เจอร์ ({forensic.textureCount})</p>
                    <p className="mt-0.5 text-sm font-bold text-slate-100">
                      {forensic.textureCount > 0
                        ? `${forensic.maxTextureWidth}×${forensic.maxTextureHeight}`
                        : 'ไม่มี'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {forensic.textureFormats.join(', ') || '-'} •{' '}
                      {formatBytesCompact(forensic.totalTextureBytes)}
                    </p>
                  </div>
                  <div className="studio-surface-elevated rounded-xl p-3">
                    <p className="text-xs text-slate-400">Bounding Box (W×H×D)</p>
                    <p className="mt-0.5 text-sm font-bold text-slate-100">
                      {forensic.boundingBox.width} × {forensic.boundingBox.height} ×{' '}
                      {forensic.boundingBox.depth} m
                    </p>
                  </div>
                </div>

                <div className="studio-surface-elevated flex flex-col gap-1.5 rounded-xl p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs text-slate-400">สถานะโครงกระดูก (Rig &amp; Animation)</p>
                    <p
                      className={`text-sm font-bold ${
                        forensic.isRigged ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {forensic.isRigged
                        ? `มีกระดูก (Rigged — ${forensic.boneCount} กระดูก / ${forensic.skinCount} Skin)`
                        : 'ยังไม่มีกระดูก (Static — แนะนำส่ง Mixamo/UniRig)'}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg border border-slate-600/70 bg-[#0B0F17] px-2.5 py-1 text-xs font-semibold text-slate-200">
                    Animation: {forensic.animationCount} คลิป
                  </span>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right column: Presets, Progress & Before/After */}
        <section className="flex flex-col gap-5 lg:col-span-6">
          <div className="studio-surface rounded-2xl p-4 sm:p-5">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-400" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-100">
                2. เลือกพรีเซ็ตการย่อไฟล์ GLB
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {(['3ds_ready', 'ultra_light_ipad', 'custom'] as OptimizePresetId[]).map(
                (id) => {
                  const meta = OPTIMIZE_PRESETS[id];
                  const active = preset === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      data-testid={`preset-${id}`}
                      aria-pressed={active}
                      onClick={() => selectPreset(id)}
                      className={`flex min-h-[44px] flex-col items-start rounded-xl border p-3 text-left transition ${
                        active
                          ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                          : 'border-slate-700 bg-[#0B0F17]/60 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <span className="text-sm font-bold">{meta.label}</span>
                      <span className="mt-1 text-[11px] leading-snug text-slate-400">
                        {meta.description}
                      </span>
                    </button>
                  );
                }
              )}
            </div>

            {preset === 'custom' && (
              <div className="studio-surface-elevated mt-4 grid grid-cols-1 gap-4 rounded-xl p-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold">
                    <label htmlFor="custom-tri-ratio">สัดส่วนสามเหลี่ยม (Triangle Ratio)</label>
                    <span className="text-amber-400">
                      {Math.round(options.triangleRatio * 100)}%
                    </span>
                  </div>
                  <input
                    id="custom-tri-ratio"
                    type="range"
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    value={options.triangleRatio}
                    onChange={(e) =>
                      setOptions((prev) => ({
                        ...prev,
                        triangleRatio: Number(e.target.value),
                      }))
                    }
                    className="studio-slider"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold">
                    <label htmlFor="custom-quality">คุณภาพภาพ (Quality)</label>
                    <span className="text-cyan-300">
                      {Math.round(options.quality * 100)}%
                    </span>
                  </div>
                  <input
                    id="custom-quality"
                    type="range"
                    min={0.6}
                    max={0.95}
                    step={0.05}
                    value={options.quality}
                    onChange={(e) =>
                      setOptions((prev) => ({
                        ...prev,
                        quality: Number(e.target.value),
                      }))
                    }
                    className="studio-slider"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="custom-max-tex" className="block text-xs font-semibold">
                    ขนาดเท็กซ์เจอร์สูงสุด (px)
                  </label>
                  <select
                    id="custom-max-tex"
                    value={options.maxTextureSize}
                    onChange={(e) =>
                      setOptions((prev) => ({
                        ...prev,
                        maxTextureSize: Number(e.target.value) as MaxTextureSize,
                      }))
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-600 bg-[#0B0F17] px-3 text-sm text-slate-100"
                  >
                    <option value={512}>512 × 512 px (เบาสุด)</option>
                    <option value={1024}>1024 × 1024 px (แนะนำสำหรับ 3ds)</option>
                    <option value={2048}>2048 × 2048 px (คมชัดสูง)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="custom-tex-fmt" className="block text-xs font-semibold">
                    ฟอร์แมตเท็กซ์เจอร์
                  </label>
                  <select
                    id="custom-tex-fmt"
                    value={options.textureFormat}
                    onChange={(e) =>
                      setOptions((prev) => ({
                        ...prev,
                        textureFormat: e.target.value as TextureFormat,
                      }))
                    }
                    className="min-h-[44px] w-full rounded-xl border border-slate-600 bg-[#0B0F17] px-3 text-sm text-slate-100"
                  >
                    <option value="webp">WebP (สลับเป็น JPEG อัตโนมัติหากไม่รองรับ)</option>
                    <option value="jpeg">JPEG</option>
                    <option value="png">PNG</option>
                  </select>
                </div>
              </div>
            )}

            <button
              type="button"
              data-testid="run-optimize-btn"
              disabled={!rawBytes || isOptimizing || isInspecting}
              onClick={() => void handleRunOptimize()}
              className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-base font-extrabold text-slate-950 shadow-lg shadow-amber-500/15 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {isOptimizing ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  <span>กำลังย่อไฟล์ผ่าน Web Worker ({progress}%)...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                  <span>เริ่มย่อไฟล์ GLB ({OPTIMIZE_PRESETS[preset].label})</span>
                </>
              )}
            </button>

            {(isOptimizing || progress > 0) && (
              <div className="mt-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>{progressMsg || 'พร้อมทำงาน'}</span>
                  <span className="font-bold text-amber-400">{progress}%</span>
                </div>
                <progress
                  className="studio-progress"
                  max={100}
                  value={progress}
                  aria-label="ความคืบหน้าการย่อไฟล์ GLB"
                >
                  {progress}%
                </progress>
              </div>
            )}
          </div>

          {/* Before vs. After Comparison Panel */}
          <div
            data-testid="comparison-panel"
            className="studio-surface rounded-2xl p-4 sm:p-5"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-100">
                3. ผลเปรียบเทียบ ก่อนย่อ vs หลังย่อ
              </h2>
              {result && (
                <DriveBadge
                  status={result.afterReport.driveStatus}
                  label={result.afterReport.driveBadgeLabel}
                />
              )}
            </div>

            {!result ? (
              <p className="rounded-xl border border-slate-700/60 bg-[#0B0F17]/50 px-4 py-8 text-center text-sm text-slate-400">
                กดปุ่ม &ldquo;เริ่มย่อไฟล์ GLB&rdquo; เพื่อเปรียบเทียบขนาดไฟล์ (MB), จำนวนสามเหลี่ยม และขนาดเท็กซ์เจอร์ก่อน/หลัง
              </p>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-700 bg-[#0B0F17]/80 p-3.5">
                    <p className="text-xs font-semibold text-slate-400">ขนาดไฟล์ (File Size)</p>
                    <div className="mt-1 flex items-center gap-2 text-sm">
                      <span className="text-slate-300">
                        {formatBytesCompact(result.beforeReport.fileSizeBytes)}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      <span className="text-base font-extrabold text-emerald-300">
                        {formatBytesCompact(result.afterReport.fileSizeBytes)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-bold text-emerald-400">
                      ประหยัดได้ {result.savings.bytesSavedPct}%
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-700 bg-[#0B0F17]/80 p-3.5">
                    <p className="text-xs font-semibold text-slate-400">สามเหลี่ยม (Triangles)</p>
                    <div className="mt-1 flex items-center gap-2 text-sm">
                      <span className="text-slate-300">
                        {result.beforeReport.triangleCount.toLocaleString()}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      <span className="text-base font-extrabold text-amber-300">
                        {result.afterReport.triangleCount.toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-bold text-amber-400">
                      ลดโพลิกอน {result.savings.trianglesSavedPct}%
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-700 bg-[#0B0F17]/80 p-3.5">
                    <p className="text-xs font-semibold text-slate-400">เท็กซ์เจอร์สูงสุด &amp; ฟอร์แมต</p>
                    <p className="mt-1 text-sm font-bold text-cyan-300">
                      {result.afterReport.textureCount > 0
                        ? `${result.afterReport.maxTextureWidth}×${result.afterReport.maxTextureHeight} (${result.effectiveTextureFormat})`
                        : 'ไม่มีเท็กซ์เจอร์'}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {formatBytesCompact(result.beforeReport.totalTextureBytes)} →{' '}
                      {formatBytesCompact(result.afterReport.totalTextureBytes)} (ประหยัด{' '}
                      {result.savings.textureBytesSavedPct}%)
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-700 bg-[#0B0F17]/80 p-3.5">
                    <p className="text-xs font-semibold text-slate-400">เวลาประมวลผล</p>
                    <p className="mt-1 text-base font-extrabold text-slate-100">
                      {(result.durationMs / 1000).toFixed(2)} วินาที
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      รันผ่าน Web Worker แยกเธรด UI ไม่ค้าง
                    </p>
                  </div>
                </div>

                {/* Action buttons */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    data-testid="download-optimized-btn"
                    onClick={handleDownloadOptimized}
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-extrabold text-slate-950 transition hover:bg-emerald-400"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>ดาวน์โหลด .glb ที่ย่อแล้ว</span>
                  </button>

                  <button
                    type="button"
                    data-testid="save-library-btn"
                    disabled={isSaving}
                    onClick={() => void handleSaveLibrary()}
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-4 text-sm font-bold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    <span>{isSaving ? 'กำลังบันทึก...' : 'บันทึกเข้าคลังในเครื่อง'}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="send-stage-a-btn"
                    onClick={() =>
                      onSendToStage(
                        result.optimizedBytes,
                        result.afterReport.fileName.replace(/\.glb$/i, '_opt.glb'),
                        'A'
                      )
                    }
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>ส่งเข้าเวที 9:16 (Slot A)</span>
                  </button>

                  <button
                    type="button"
                    data-testid="send-stage-b-btn"
                    onClick={() =>
                      onSendToStage(
                        result.optimizedBytes,
                        result.afterReport.fileName.replace(/\.glb$/i, '_opt.glb'),
                        'B'
                      )
                    }
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 text-sm font-bold text-amber-200 transition hover:bg-amber-500/25"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>ส่งเข้าเวที 9:16 (Slot B)</span>
                  </button>

                  <button
                    type="button"
                    data-testid="optimizer-share-drive-btn"
                    onClick={() => void handleShareOptimized()}
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-600 bg-[#161F30] px-4 text-sm font-bold text-slate-100 transition hover:border-emerald-400 hover:text-emerald-200"
                  >
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                    <span>แชร์ไป Drive</span>
                  </button>

                  <button
                    type="button"
                    data-testid="optimizer-direct-drive-btn"
                    disabled={isUploadingDrive}
                    onClick={() => void handleDirectDriveOptimized()}
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-4 text-sm font-bold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    {isUploadingDrive ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <CloudUpload className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{isUploadingDrive ? 'กำลังอัปโหลด...' : 'เซฟลง Drive ทันที'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
