import { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  CloudUpload,
  Copy,
  Download,
  FileJson,
  Image as ImageIcon,
  Loader2,
  PackageOpen,
  Share2,
} from 'lucide-react';
import { buildPngPackZip } from '../lib/pngPackExporter';
import { buildShotJson } from '../lib/shotExporter';
import type {
  BackdropSettings,
  CameraState,
  CapturedAnglePng,
  CharacterSlotState,
  ExportResolution,
  InkOutlineSettings,
  LightingSettings,
  ToastTone,
} from '../types/studio';

interface ExporterModuleProps {
  camera: CameraState;
  lighting: LightingSettings;
  inkOutline: InkOutlineSettings;
  backdrop: BackdropSettings;
  slots: [CharacterSlotState, CharacterSlotState];
  onCaptureMultiAngle: (resolution: ExportResolution) => Promise<CapturedAnglePng[]>;
  onGetLiveCamera: () => CameraState;
  onShareToDrive: (blob: Blob, filename: string, mimeType: string) => Promise<void>;
  onDirectSaveToDrive: (blob: Blob, filename: string, mimeType: string) => Promise<boolean>;
  onNotify: (message: string, tone: ToastTone) => void;
}

export function ExporterModule({
  camera,
  lighting,
  inkOutline,
  backdrop,
  slots,
  onCaptureMultiAngle,
  onGetLiveCamera,
  onShareToDrive,
  onDirectSaveToDrive,
  onNotify,
}: ExporterModuleProps) {
  const [copied, setCopied] = useState(false);
  const [resolution, setResolution] = useState<ExportResolution>('1080x1920');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [isUploadingJson, setIsUploadingJson] = useState(false);
  const [isUploadingZip, setIsUploadingZip] = useState(false);
  const [capturedAngles, setCapturedAngles] = useState<CapturedAnglePng[]>([]);
  const [exportError, setExportError] = useState<string | null>(null);

  const shotJsonString = useMemo(() => {
    const payload = buildShotJson({
      camera,
      lighting,
      inkOutline,
      backdrop,
      slots,
    });
    return JSON.stringify(payload, null, 2);
  }, [camera, lighting, inkOutline, backdrop, slots]);

  const getFreshShotJsonString = (): string => {
    const liveCam = onGetLiveCamera();
    return JSON.stringify(
      buildShotJson({
        camera: liveCam,
        lighting,
        inkOutline,
        backdrop,
        slots,
      }),
      null,
      2
    );
  };

  const buildShotJsonArtifact = () => {
    const freshJson = getFreshShotJsonString();
    return {
      filename: `ineedafatcat_shot_${Date.now()}.json`,
      mimeType: 'application/json',
      blob: new Blob([freshJson], { type: 'application/json;charset=utf-8' }),
    };
  };

  const handleCopyJson = async () => {
    const freshJson = getFreshShotJsonString();
    try {
      await navigator.clipboard.writeText(freshJson);
      setCopied(true);
      onNotify('คัดลอก 3ds Shot JSON ไปยังคลิปบอร์ดแล้ว', 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('เบราว์เซอร์ไม่อนุญาตให้คัดลอกอัตโนมัติ กรุณากดดาวน์โหลด .json แทน', 'warning');
    }
  };

  const handleDownloadJson = () => {
    const built = buildShotJsonArtifact();
    const url = URL.createObjectURL(built.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = built.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify('ดาวน์โหลดไฟล์ 3ds Shot JSON สำเร็จ', 'success');
  };

  const handleShareJson = async () => {
    const built = buildShotJsonArtifact();
    await onShareToDrive(built.blob, built.filename, built.mimeType);
  };

  const handleDirectDriveJson = async () => {
    const built = buildShotJsonArtifact();
    setIsUploadingJson(true);
    try {
      await onDirectSaveToDrive(built.blob, built.filename, built.mimeType);
    } finally {
      setIsUploadingJson(false);
    }
  };

  const handleGeneratePngPack = async () => {
    setExportError(null);
    setIsGenerating(true);
    try {
      const results = await onCaptureMultiAngle(resolution);
      setCapturedAngles(results);
      onNotify(`สร้างชุด PNG พื้นใสครบทั้ง ${results.length} มุมสำเร็จ`, 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'ไม่สามารถเรนเดอร์ชุดภาพ PNG พื้นใสได้';
      setExportError(msg);
      onNotify(msg, 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadSinglePng = (angle: CapturedAnglePng) => {
    const a = document.createElement('a');
    a.href = angle.dataUrl;
    a.download = angle.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownloadZip = async () => {
    if (capturedAngles.length === 0) return;
    setIsZipping(true);
    try {
      const zipBlob = await buildPngPackZip(capturedAngles, getFreshShotJsonString());
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ineedafatcat_2ds_pack_${resolution}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      onNotify('ดาวน์โหลดแพ็ก 2ds (.zip) พร้อม JSON เรียบร้อยแล้ว', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'สร้างไฟล์ .zip ไม่สำเร็จ';
      onNotify(msg, 'error');
    } finally {
      setIsZipping(false);
    }
  };

  const handleShareZip = async () => {
    if (capturedAngles.length === 0) return;
    setIsZipping(true);
    try {
      const zipBlob = await buildPngPackZip(capturedAngles, getFreshShotJsonString());
      await onShareToDrive(
        zipBlob,
        `ineedafatcat_2ds_pack_${resolution}.zip`,
        'application/zip'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'สร้างไฟล์ .zip ไม่สำเร็จ';
      onNotify(msg, 'error');
    } finally {
      setIsZipping(false);
    }
  };

  const handleDirectDriveZip = async () => {
    if (capturedAngles.length === 0) return;
    setIsUploadingZip(true);
    try {
      const zipBlob = await buildPngPackZip(capturedAngles, getFreshShotJsonString());
      await onDirectSaveToDrive(
        zipBlob,
        `ineedafatcat_2ds_pack_${resolution}.zip`,
        'application/zip'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'สร้างไฟล์ .zip ไม่สำเร็จ';
      onNotify(msg, 'error');
    } finally {
      setIsUploadingZip(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-5 px-3 py-5 sm:px-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* 3ds Shot JSON Exporter */}
        <section className="studio-surface flex flex-col gap-4 rounded-2xl p-4 sm:p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileJson className="h-5 w-5 text-amber-400" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-100">
                ส่งออก 3ds Shot JSON (v1.0)
              </h2>
            </div>
            <span className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-300">
              9:16
            </span>
          </div>

          <p className="text-xs leading-relaxed text-slate-400">
            บันทึกมุมกล้อง (Position / Target / FOV), แสง Key/Rim/Ambient, เส้นขอบ 2D Ink Outline,
            โหมดฉากหลัง และพิกัดตัวละคร Slot A / B เพื่อนำไปเรนเดอร์จริงในไปป์ไลน์ 3ds
          </p>

          <pre
            data-testid="shot-json-preview"
            className="max-h-[420px] overflow-auto rounded-xl border border-slate-700/80 bg-[#0B0F17] p-3.5 text-xs leading-relaxed text-cyan-200"
          >
            {shotJsonString}
          </pre>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              data-testid="copy-json-btn"
              onClick={() => void handleCopyJson()}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>คัดลอกแล้ว</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>คัดลอก JSON</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="download-json-btn"
              onClick={handleDownloadJson}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-4 text-sm font-bold text-cyan-200 transition hover:bg-cyan-500/25"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>ดาวน์โหลด .json</span>
            </button>

            <button
              type="button"
              data-testid="export-json-share-drive-btn"
              onClick={() => void handleShareJson()}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-600 bg-[#161F30] px-4 text-sm font-bold text-slate-100 transition hover:border-emerald-400 hover:text-emerald-200"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              <span>แชร์ไป Drive</span>
            </button>

            <button
              type="button"
              data-testid="export-json-direct-drive-btn"
              disabled={isUploadingJson}
              onClick={() => void handleDirectDriveJson()}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-4 text-sm font-bold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
            >
              {isUploadingJson ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <CloudUpload className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isUploadingJson ? 'กำลังอัปโหลด...' : 'เซฟลง Drive ทันที'}</span>
            </button>
          </div>
        </section>

        {/* 2ds Multi-Angle Transparent PNG Exporter */}
        <section className="studio-surface flex flex-col gap-4 rounded-2xl p-4 sm:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ImageIcon className="h-5 w-5 text-cyan-400" aria-hidden="true" />
              <h2 className="text-base font-bold text-slate-100">
                ส่งออก 2ds Multi-Angle Transparent PNG (6 มุม)
              </h2>
            </div>
            <span className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-0.5 text-xs font-bold text-cyan-300">
              Alpha โปร่งใส 100%
            </span>
          </div>

          <p className="text-xs leading-relaxed text-slate-400">
            ระบบจะซ่อนฉากหลังและ Safe Zone ชั่วคราว แล้วจับภาพตัวละครบนเวทีพร้อมแสงและเส้น 2D Ink Outline
            ทั้งหมด 6 มุม: หน้าตรง, เฉียง 3/4 ซ้าย, เฉียง 3/4 ขวา, ด้านข้างซ้าย, ด้านหลัง และ Close-up
          </p>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1">
              <label htmlFor="export-resolution" className="block text-xs font-semibold text-slate-300">
                ความละเอียดภาพที่ต้องการส่งออก
              </label>
              <select
                id="export-resolution"
                value={resolution}
                onChange={(e) => setResolution(e.target.value as ExportResolution)}
                className="min-h-[44px] w-full rounded-xl border border-slate-600 bg-[#0B0F17] px-3 text-sm text-slate-100"
              >
                <option value="1080x1920">1080 × 1920 px (9:16 เต็มจอ Shorts)</option>
                <option value="1024x1024">1024 × 1024 px (Square Sprite สำหรับ 2ds)</option>
              </select>
            </div>

            <button
              type="button"
              data-testid="generate-png-pack-btn"
              disabled={isGenerating}
              onClick={() => void handleGeneratePngPack()}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-extrabold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>กำลังเรนเดอร์ 6 มุม...</span>
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>สร้างชุด PNG พื้นใส 6 มุม</span>
                </>
              )}
            </button>
          </div>

          {exportError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/50 bg-rose-950/60 px-3.5 py-2.5 text-sm text-rose-200"
            >
              {exportError}
            </div>
          )}

          {capturedAngles.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-600 bg-[#0B0F17]/50 px-4 py-12 text-center">
              <PackageOpen className="h-8 w-8 text-slate-500" aria-hidden="true" />
              <p className="text-sm font-semibold text-slate-300">
                ยังไม่มีภาพชุด PNG 6 มุม
              </p>
              <p className="text-xs text-slate-400">
                โหลดตัวละครบนเวที 9:16 ก่อน แล้วกดปุ่ม &ldquo;สร้างชุด PNG พื้นใส 6 มุม&rdquo; ด้านบน
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-2.5">
                <p className="text-xs font-semibold text-emerald-300">
                  พร้อมดาวน์โหลด {capturedAngles.length} ภาพ ({resolution})
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    data-testid="download-zip-btn"
                    disabled={isZipping}
                    onClick={() => void handleDownloadZip()}
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3.5 text-sm font-extrabold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {isZipping ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>ดาวน์โหลด (.zip)</span>
                  </button>

                  <button
                    type="button"
                    data-testid="export-zip-share-drive-btn"
                    disabled={isZipping}
                    onClick={() => void handleShareZip()}
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-600 bg-[#161F30] px-3.5 text-sm font-bold text-slate-100 transition hover:border-emerald-400 hover:text-emerald-200 disabled:opacity-50"
                  >
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                    <span>แชร์ไป Drive</span>
                  </button>

                  <button
                    type="button"
                    data-testid="export-zip-direct-drive-btn"
                    disabled={isUploadingZip}
                    onClick={() => void handleDirectDriveZip()}
                    className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-3.5 text-sm font-bold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    {isUploadingZip ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <CloudUpload className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{isUploadingZip ? 'กำลังอัปโหลด...' : 'เซฟลง Drive ทันที'}</span>
                  </button>
                </div>
              </div>

              <div
                data-testid="png-pack-grid"
                className="grid grid-cols-2 gap-3 sm:grid-cols-3"
              >
                {capturedAngles.map((angle) => (
                  <div
                    key={angle.key}
                    data-testid={`png-card-${angle.key}`}
                    className="studio-surface-elevated flex flex-col overflow-hidden rounded-xl"
                  >
                    <div className="checkerboard-bg flex aspect-[9/12] items-center justify-center p-2">
                      <img
                        src={angle.dataUrl}
                        alt={`ภาพพื้นใส มุม${angle.label}`}
                        className="max-h-full max-w-full object-contain drop-shadow-md"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 p-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-100">
                          {angle.label}
                        </p>
                        <p className="truncate text-[10px] text-slate-400">
                          {angle.width}×{angle.height}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadSinglePng(angle)}
                        aria-label={`ดาวน์โหลดภาพ ${angle.label}`}
                        className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-600 bg-[#0B0F17] text-cyan-300 transition hover:border-cyan-400 hover:text-cyan-200"
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
