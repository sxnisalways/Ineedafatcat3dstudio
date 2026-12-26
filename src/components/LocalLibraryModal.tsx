import { useEffect, useRef } from 'react';
import { FolderArchive, Trash2, Upload, X } from 'lucide-react';
import { formatBytesCompact, getDriveLimitBadge } from '../lib/glbForensics';
import type { LibraryAssetRecord, SlotId } from '../types/studio';

interface LocalLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  assets: LibraryAssetRecord[];
  onLoadToSlot: (asset: LibraryAssetRecord, slot: SlotId) => void;
  onDeleteAsset: (id: string) => void;
}

const BADGE_CLASSES = {
  green: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  amber: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  red: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
} as const;

export function LocalLibraryModal({
  isOpen,
  onClose,
  assets,
  onLoadToSlot,
  onDeleteAsset,
}: LocalLibraryModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="local-library-title"
      className="m-auto w-[min(94vw,680px)] rounded-2xl border border-slate-600/60 bg-[#111827] p-0 text-slate-100 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-700/70 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <FolderArchive className="h-5 w-5 text-cyan-400" aria-hidden="true" />
          <h2 id="local-library-title" className="text-lg font-bold">
            คลังโมเดลในเครื่อง (IndexedDB)
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดหน้าต่างคลังโมเดล"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-[70vh] overflow-y-auto p-5">
        {assets.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-600 bg-[#0B0F17]/60 px-4 py-10 text-center">
            <FolderArchive className="h-8 w-8 text-slate-500" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-300">
              ยังไม่มีไฟล์โมเดลที่บันทึกไว้ในเครื่อง
            </p>
            <p className="text-xs text-slate-400">
              ย่อไฟล์ GLB ในหน้า &ldquo;ย่อและตรวจ GLB&rdquo; แล้วกดบันทึกเข้าคลัง เพื่อใช้แบบออฟไลน์บน iPad
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {assets.map((asset) => {
              const badge = getDriveLimitBadge(asset.sizeBytes);
              return (
                <li
                  key={asset.id}
                  className="rounded-xl border border-slate-700/70 bg-[#161F30] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-100">{asset.name}</p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {formatBytesCompact(asset.sizeBytes)} •{' '}
                        {asset.triangleCount.toLocaleString()} tris • {asset.textureInfo} •{' '}
                        {asset.isRigged ? 'มีกระดูก (Rigged)' : 'Static'}
                      </p>
                    </div>
                    <span
                      className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${BADGE_CLASSES[badge.status]}`}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onLoadToSlot(asset, 'A');
                        onClose();
                      }}
                      className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      ส่งเข้าเวที Slot A
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onLoadToSlot(asset, 'B');
                        onClose();
                      }}
                      className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3 text-sm font-bold text-cyan-200 transition hover:bg-cyan-500/25"
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      ส่งเข้าเวที Slot B
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAsset(asset.id)}
                      aria-label={`ลบ ${asset.name} ออกจากเครื่อง`}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 text-sm font-semibold text-rose-300 transition hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </dialog>
  );
}
