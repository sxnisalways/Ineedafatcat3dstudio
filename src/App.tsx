import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_BACKDROP_SETTINGS,
  DEFAULT_CAMERA_STATE,
  DEFAULT_INK_OUTLINE_SETTINGS,
  DEFAULT_LIGHTING_SETTINGS,
  DEFAULT_OVERLAY_SETTINGS,
  createInitialSlotState,
} from './constants/studio';
import { deleteAsset, listAssets, saveAsset } from './lib/assetDb';
import { optimizerClient } from './lib/optimizerClient';
import { safeRevokeObjectURL } from './lib/threeDisposal';
import { DirectorStageModule } from './components/DirectorStageModule';
import { ExporterModule } from './components/ExporterModule';
import { Header } from './components/Header';
import { LocalLibraryModal } from './components/LocalLibraryModal';
import { OptimizerModule } from './components/OptimizerModule';
import { ToastRegion } from './components/ToastRegion';
import type {
  BackdropSettings,
  CameraState,
  CharacterSlotState,
  ExportResolution,
  InkOutlineSettings,
  LibraryAssetRecord,
  LightingSettings,
  OptimizeResult,
  OverlaySettings,
  SlotId,
  StageCanvasHandle,
  StudioTabId,
  ToastItem,
  ToastTone,
} from './types/studio';

export function App() {
  const [activeTab, setActiveTab] = useState<StudioTabId>('optimizer');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryAssets, setLibraryAssets] = useState<LibraryAssetRecord[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const stageRef = useRef<StageCanvasHandle | null>(null);
  const loadTokenCounter = useRef(1);
  const backdropUrlRef = useRef<string | null>(null);

  const [slots, setSlots] = useState<[CharacterSlotState, CharacterSlotState]>([
    createInitialSlotState('A'),
    createInitialSlotState('B'),
  ]);
  const [backdrop, setBackdrop] = useState<BackdropSettings>(DEFAULT_BACKDROP_SETTINGS);
  const [lighting, setLighting] = useState<LightingSettings>(DEFAULT_LIGHTING_SETTINGS);
  const [inkOutline, setInkOutline] = useState<InkOutlineSettings>(
    DEFAULT_INK_OUTLINE_SETTINGS
  );
  const [overlays, setOverlays] = useState<OverlaySettings>(DEFAULT_OVERLAY_SETTINGS);
  const [cameraState, setCameraState] = useState<CameraState>(DEFAULT_CAMERA_STATE);

  backdropUrlRef.current = backdrop.imageUrl;

  const notify = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-1), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshLibrary = useCallback(async () => {
    try {
      const items = await listAssets();
      setLibraryAssets(items);
    } catch {
      // IndexedDB unavailable (private mode or blocked); degrade gracefully
    }
  }, []);

  useEffect(() => {
    void refreshLibrary();
    return () => {
      safeRevokeObjectURL(backdropUrlRef.current);
      optimizerClient.terminate();
    };
  }, [refreshLibrary]);

  // Trigger WebGL viewport resize sync whenever switching back to Stage tab
  useEffect(() => {
    if (activeTab === 'stage') {
      const id = window.requestAnimationFrame(() => {
        stageRef.current?.triggerResize();
      });
      return () => window.cancelAnimationFrame(id);
    }
    return undefined;
  }, [activeTab]);

  const updateSlot = useCallback(
    (slot: SlotId, updater: (prev: CharacterSlotState) => CharacterSlotState) => {
      setSlots((prev) =>
        slot === 'A' ? [updater(prev[0]), prev[1]] : [prev[0], updater(prev[1])]
      );
    },
    []
  );

  const handleLoadDemoPair = useCallback(() => {
    const tokA = (loadTokenCounter.current += 1);
    const tokB = (loadTokenCounter.current += 1);
    setSlots([
      {
        ...createInitialSlotState('A'),
        sourceType: 'demo_host',
        name: 'Host ตัวอย่าง',
        transform: {
          position: [-0.36, 0, 0],
          rotationDeg: [0, 12, 0],
          scale: 1.0,
        },
        loadToken: tokA,
      },
      {
        ...createInitialSlotState('B'),
        sourceType: 'demo_cat',
        name: 'Fat Orange Cat ตัวอย่าง',
        transform: {
          position: [0.46, 0, 0.16],
          rotationDeg: [0, -16, 0],
          scale: 1.0,
        },
        loadToken: tokB,
      },
    ]);
    notify('โหลดตัวละครตัวอย่าง (Host + แมวส้ม) ลงเวที 9:16 เรียบร้อยแล้ว', 'success');
  }, [notify]);

  const handleLoadDemoSlot = useCallback(
    (slot: SlotId, kind: 'demo_host' | 'demo_cat') => {
      const tok = (loadTokenCounter.current += 1);
      updateSlot(slot, (prev) => ({
        ...prev,
        sourceType: kind,
        name: kind === 'demo_host' ? 'Host ตัวอย่าง' : 'Fat Orange Cat ตัวอย่าง',
        glbBytes: undefined,
        assetId: undefined,
        visible: true,
        loadToken: tok,
      }));
      notify(
        `โหลด${kind === 'demo_host' ? 'Host ตัวอย่าง' : 'แมวส้มตัวอย่าง'}เข้า Slot ${slot} แล้ว`,
        'success'
      );
    },
    [updateSlot, notify]
  );

  const handleSendToStage = useCallback(
    (bytes: Uint8Array, fileName: string, slot: SlotId) => {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const tok = (loadTokenCounter.current += 1);
      updateSlot(slot, (prev) => ({
        ...prev,
        sourceType: 'uploaded',
        name: fileName,
        glbBytes: copy,
        visible: true,
        loadToken: tok,
      }));
      setActiveTab('stage');
      notify(`ส่ง "${fileName}" เข้าเวที 9:16 Slot ${slot} แล้ว`, 'success');
    },
    [updateSlot, notify]
  );

  const handleUploadSlotGlb = useCallback(
    async (slot: SlotId, file: File) => {
      if (!file.name.toLowerCase().endsWith('.glb')) {
        notify('กรุณาเลือกไฟล์นามสกุล .glb เท่านั้น', 'warning');
        return;
      }
      try {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const tok = (loadTokenCounter.current += 1);
        updateSlot(slot, (prev) => ({
          ...prev,
          sourceType: 'uploaded',
          name: file.name,
          glbBytes: bytes,
          visible: true,
          loadToken: tok,
        }));
        notify(`โหลด "${file.name}" เข้า Slot ${slot} สำเร็จ`, 'success');
      } catch {
        notify('อ่านไฟล์ GLB ไม่สำเร็จ', 'error');
      }
    },
    [updateSlot, notify]
  );

  const handleClearSlot = useCallback(
    (slot: SlotId) => {
      const tok = (loadTokenCounter.current += 1);
      updateSlot(slot, () => ({
        ...createInitialSlotState(slot),
        loadToken: tok,
      }));
      notify(`ลบโมเดลและคืนหน่วยความจำ Slot ${slot} แล้ว`, 'info');
    },
    [updateSlot, notify]
  );

  const handleSlotAnimationMeta = useCallback(
    (slot: SlotId, animationNames: string[], duration: number) => {
      updateSlot(slot, (prev) => ({
        ...prev,
        animationNames,
        animDuration: duration,
        activeClipIndex: 0,
        animTime: 0,
      }));
    },
    [updateSlot]
  );

  const handleSlotGroundOffset = useCallback(
    (slot: SlotId, yPosition: number) => {
      updateSlot(slot, (prev) => ({
        ...prev,
        transform: {
          ...prev.transform,
          position: [prev.transform.position[0], yPosition, prev.transform.position[2]],
        },
      }));
      notify(`จัดวาง Slot ${slot} ชิดพื้น Y=0 เรียบร้อย`, 'success');
    },
    [updateSlot, notify]
  );

  const handleSaveToLibrary = useCallback(
    async (result: OptimizeResult) => {
      try {
        const copy = new Uint8Array(result.optimizedBytes.byteLength);
        copy.set(result.optimizedBytes);
        const record: LibraryAssetRecord = {
          id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: result.afterReport.fileName.replace(/\.glb$/i, '_opt.glb'),
          sizeBytes: result.afterReport.fileSizeBytes,
          triangleCount: result.afterReport.triangleCount,
          vertexCount: result.afterReport.vertexCount,
          textureInfo:
            result.afterReport.textureCount > 0
              ? `${result.afterReport.maxTextureWidth}px ${result.effectiveTextureFormat}`
              : 'ไม่มีเท็กซ์เจอร์',
          isRigged: result.afterReport.isRigged,
          animationCount: result.afterReport.animationCount,
          createdAt: new Date().toISOString(),
          bytes: copy.buffer,
        };
        await saveAsset(record);
        await refreshLibrary();
        notify(`บันทึก "${record.name}" ลงคลังในเครื่องแล้ว`, 'success');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'ไม่สามารถบันทึกลง IndexedDB ได้';
        notify(msg, 'error');
      }
    },
    [refreshLibrary, notify]
  );

  const handleLoadLibraryAssetToSlot = useCallback(
    (asset: LibraryAssetRecord, slot: SlotId) => {
      const bytes = new Uint8Array(asset.bytes.slice(0));
      const tok = (loadTokenCounter.current += 1);
      updateSlot(slot, (prev) => ({
        ...prev,
        sourceType: 'library',
        name: asset.name,
        glbBytes: bytes,
        assetId: asset.id,
        visible: true,
        loadToken: tok,
      }));
      setActiveTab('stage');
      notify(`โหลด "${asset.name}" จากคลังเข้าเวที Slot ${slot} แล้ว`, 'success');
    },
    [updateSlot, notify]
  );

  const handleDeleteLibraryAsset = useCallback(
    async (id: string) => {
      try {
        await deleteAsset(id);
        await refreshLibrary();
        notify('ลบไฟล์ออกจากคลังในเครื่องแล้ว', 'info');
      } catch {
        notify('ไม่สามารถลบไฟล์ออกจากคลังได้', 'error');
      }
    },
    [refreshLibrary, notify]
  );

  const handleCaptureMultiAngle = useCallback(
    async (resolution: ExportResolution) => {
      if (!stageRef.current) {
        throw new Error('เวที 3D ยังไม่พร้อมใช้งาน');
      }
      return stageRef.current.captureMultiAnglePack(resolution);
    },
    []
  );

  const handleGetLiveCamera = useCallback(() => {
    return stageRef.current?.getLiveCameraState() ?? cameraState;
  }, [cameraState]);

  return (
    <div className="flex min-h-dvh flex-col bg-[#0B0F17] text-slate-100">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        libraryCount={libraryAssets.length}
        onOpenLibrary={() => setLibraryOpen(true)}
      />

      <main className="flex-1">
        {/* Module 1: GLB Optimizer */}
        <div
          role="tabpanel"
          aria-labelledby="tab-optimizer"
          hidden={activeTab !== 'optimizer'}
        >
          <OptimizerModule
            onSaveToLibrary={handleSaveToLibrary}
            onSendToStage={handleSendToStage}
            onNotify={notify}
          />
        </div>

        {/* Module 2: Keep mounted so single WebGLRenderer & character rigs persist for Module 3 export */}
        <div
          role="tabpanel"
          aria-labelledby="tab-stage"
          className={activeTab === 'stage' ? 'block' : 'hidden'}
        >
          <DirectorStageModule
            stageRef={stageRef}
            slots={slots}
            backdrop={backdrop}
            lighting={lighting}
            inkOutline={inkOutline}
            overlays={overlays}
            cameraFov={cameraState.fov}
            onLoadDemoPair={handleLoadDemoPair}
            onLoadDemoSlot={handleLoadDemoSlot}
            onUploadSlotGlb={(slot, file) => void handleUploadSlotGlb(slot, file)}
            onOpenLibrary={() => setLibraryOpen(true)}
            onUpdateSlot={updateSlot}
            onClearSlot={handleClearSlot}
            onUpdateBackdrop={(patch) => setBackdrop((p) => ({ ...p, ...patch }))}
            onUpdateLighting={(patch) => setLighting((p) => ({ ...p, ...patch }))}
            onUpdateInkOutline={(patch) => setInkOutline((p) => ({ ...p, ...patch }))}
            onUpdateOverlays={(patch) => setOverlays((p) => ({ ...p, ...patch }))}
            onCameraChange={setCameraState}
            onSlotAnimationMeta={handleSlotAnimationMeta}
            onSlotGroundOffset={handleSlotGroundOffset}
            onNotify={notify}
          />
        </div>

        {/* Module 3: Dual Exporter */}
        <div
          role="tabpanel"
          aria-labelledby="tab-export"
          hidden={activeTab !== 'export'}
        >
          <ExporterModule
            camera={cameraState}
            lighting={lighting}
            inkOutline={inkOutline}
            backdrop={backdrop}
            slots={slots}
            onCaptureMultiAngle={handleCaptureMultiAngle}
            onGetLiveCamera={handleGetLiveCamera}
            onNotify={notify}
          />
        </div>
      </main>

      <footer className="border-t border-slate-800/80 px-4 py-3 text-center text-xs text-slate-500">
        Ineedafatcat 3D Director Studio • ประมวลผลบนอุปกรณ์ 100% (iPad Safari Ready • DPR ≤ 1.5 • Max 2 Slots)
      </footer>

      <LocalLibraryModal
        isOpen={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        assets={libraryAssets}
        onLoadToSlot={handleLoadLibraryAssetToSlot}
        onDeleteAsset={(id) => void handleDeleteLibraryAsset(id)}
      />

      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default App;
