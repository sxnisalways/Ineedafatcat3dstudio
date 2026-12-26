import { Box, Camera, Cloud, Download, FolderArchive } from 'lucide-react';
import type { StudioTabId } from '../types/studio';

interface HeaderProps {
  activeTab: StudioTabId;
  onSelectTab: (tab: StudioTabId) => void;
  libraryCount: number;
  onOpenLibrary: () => void;
  driveConfigured: boolean;
  onOpenDriveSettings: () => void;
}

const TABS: Array<{ id: StudioTabId; label: string; shortLabel: string; icon: typeof Box }> = [
  { id: 'optimizer', label: 'ย่อและตรวจ GLB', shortLabel: 'ย่อ GLB', icon: Box },
  { id: 'stage', label: 'เวที 9:16 Director', shortLabel: 'เวที 9:16', icon: Camera },
  { id: 'export', label: 'ส่งออก 3ds / 2ds', shortLabel: 'ส่งออก', icon: Download },
];

export function Header({
  activeTab,
  onSelectTab,
  libraryCount,
  onOpenLibrary,
  driveConfigured,
  onOpenDriveSettings,
}: HeaderProps) {
  return (
    <header
      data-testid="studio-header"
      className="studio-header-safe sticky top-0 z-30 border-b border-slate-700/60 bg-[#0B0F17]/95 backdrop-blur-md"
    >
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-1.5 px-3 pt-1 sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:gap-4 lg:pt-0.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <img
              src="/icon-192.svg"
              alt=""
              className="h-9 w-9 shrink-0 rounded-xl border border-amber-500/30 sm:h-10 sm:w-10"
            />
            <div className="min-w-0">
              <h1 className="truncate text-sm font-extrabold tracking-tight text-slate-50 sm:text-lg">
                Ineedafatcat 3D Director Studio
              </h1>
              <p className="truncate text-[11px] text-slate-400 sm:text-xs">
                สตูดิโอ 9:16 • ย่อไฟล์ GLB • ส่งออก 3ds JSON &amp; 2ds PNG
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 lg:hidden">
            <button
              type="button"
              onClick={onOpenDriveSettings}
              data-testid="open-drive-settings-btn"
              aria-label="ตั้งค่า Drive"
              className="relative flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-[#161F30] px-2.5 text-xs font-semibold whitespace-nowrap text-emerald-200 transition hover:border-emerald-400 hover:bg-emerald-500/15"
            >
              <Cloud className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">ตั้งค่า Drive</span>
              <span className="sm:hidden">Drive</span>
              {driveConfigured && (
                <span
                  aria-label="เชื่อมต่อแล้ว"
                  className="h-2 w-2 shrink-0 rounded-full bg-emerald-400"
                />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenLibrary}
              data-testid="open-library-btn"
              className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-[#161F30] px-2.5 text-xs font-semibold whitespace-nowrap text-cyan-200 transition hover:border-cyan-400 hover:bg-cyan-500/15 sm:px-3 sm:text-sm"
            >
              <FolderArchive className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>คลัง ({libraryCount})</span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2.5">
          <div
            role="tablist"
            aria-label="โมดูลหลักของสตูดิโอ"
            className="tablist-scroll flex min-w-0 flex-1 items-stretch gap-1 lg:flex-none"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  data-testid={`nav-tab-${tab.id}`}
                  onClick={() => onSelectTab(tab.id)}
                  className={`flex min-h-[44px] flex-none snap-start items-center gap-2 rounded-t-xl px-3.5 text-sm font-semibold whitespace-nowrap transition sm:px-4 ${
                    isSelected
                      ? 'bg-[#161F30]/90 text-amber-400'
                      : 'text-slate-300 hover:bg-slate-800/60 hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="hidden shrink-0 items-center gap-2 lg:flex">
            <button
              type="button"
              onClick={onOpenDriveSettings}
              data-testid="open-drive-settings-btn-desktop"
              className="flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-emerald-500/40 bg-[#161F30] px-3.5 text-sm font-semibold whitespace-nowrap text-emerald-200 transition hover:border-emerald-400 hover:bg-emerald-500/15"
            >
              <Cloud className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>ตั้งค่า Drive</span>
              {driveConfigured && (
                <span
                  aria-label="เชื่อมต่อแล้ว"
                  className="h-2 w-2 shrink-0 rounded-full bg-emerald-400"
                />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenLibrary}
              data-testid="open-library-btn-desktop"
              className="flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border border-cyan-400/35 bg-[#161F30] px-3.5 text-sm font-semibold whitespace-nowrap text-cyan-200 transition hover:border-cyan-400 hover:bg-cyan-500/15"
            >
              <FolderArchive className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>คลังในเครื่อง ({libraryCount})</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
