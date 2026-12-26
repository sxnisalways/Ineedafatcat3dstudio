import { useEffect, useRef, useState } from 'react';
import { Check, Cloud, Copy, Trash2, X } from 'lucide-react';
import {
  APPS_SCRIPT_TEMPLATE,
  MASTER_ASSETS_FOLDER_ID,
  isValidDriveBridgeUrl,
  type DriveBridgeConfig,
} from '../lib/driveBridge';

interface DriveSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: DriveBridgeConfig;
  promptMessage?: string | null;
  onSaveConfig: (next: DriveBridgeConfig) => void;
  onClearConfig: () => void;
}

function legacyCopyText(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}

export function DriveSettingsModal({
  isOpen,
  onClose,
  config,
  promptMessage,
  onSaveConfig,
  onClearConfig,
}: DriveSettingsModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const lastAnnouncementRef = useRef('');

  const [bridgeUrl, setBridgeUrl] = useState(config.bridgeUrl);
  const [secretToken, setSecretToken] = useState(config.secretToken);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [copyStatusText, setCopyStatusText] = useState('');

  useEffect(() => {
    if (isOpen) {
      setBridgeUrl(config.bridgeUrl);
      setSecretToken(config.secretToken);
      setValidationError(null);
      setCopyState('idle');
      setCopyStatusText('');
    }
  }, [isOpen, config.bridgeUrl, config.secretToken]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Safari fallback for <dialog closedby="any"> light-dismiss
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = outside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && outside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleDialogClose = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = '';
    }
    onClose();
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = bridgeUrl.trim();
    if (!trimmed) {
      setValidationError('กรุณากรอก URL ของ Google Apps Script Web App');
      return;
    }
    if (!isValidDriveBridgeUrl(trimmed)) {
      setValidationError('URL ไม่ถูกต้อง ต้องขึ้นต้นด้วย https:// (เช่น https://script.google.com/macros/s/.../exec)');
      return;
    }
    setValidationError(null);
    onSaveConfig({
      bridgeUrl: trimmed,
      secretToken: secretToken.trim(),
    });
    onClose();
  };

  const handleClear = () => {
    setBridgeUrl('');
    setSecretToken('');
    setValidationError(null);
    onClearConfig();
  };

  const announceCopy = (ok: boolean) => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    let msg = ok ? 'คัดลอกโค้ดแล้ว' : 'คัดลอกไม่สำเร็จ';
    if (msg === lastAnnouncementRef.current) {
      msg += '\u00A0';
    }
    lastAnnouncementRef.current = msg;
    setCopyState(ok ? 'copied' : 'failed');
    setCopyStatusText('');
    window.requestAnimationFrame(() => {
      setCopyStatusText(msg);
    });
    copyTimerRef.current = window.setTimeout(() => {
      setCopyState('idle');
      setCopyStatusText('');
    }, 2200);
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE);
      announceCopy(true);
    } catch {
      const ok = legacyCopyText(APPS_SCRIPT_TEMPLATE);
      announceCopy(ok);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={handleDialogClose}
      aria-labelledby="drive-settings-title"
      data-testid="drive-settings-modal"
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto w-[min(94vw,720px)] rounded-2xl border border-slate-600/60 bg-[#111827] p-0 text-slate-100 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-700/70 px-5 py-3.5">
        <div className="flex items-center gap-2.5">
          <Cloud className="h-5 w-5 text-emerald-400" aria-hidden="true" />
          <h1 id="drive-settings-title" className="text-lg font-bold">
            ตั้งค่า Google Drive Bridge (1-Click Save)
          </h1>
        </div>
        <button
          type="button"
          onClick={handleDialogClose}
          aria-label="ปิดหน้าต่างตั้งค่า Google Drive"
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5">
        {promptMessage && (
          <div
            role="status"
            className="rounded-xl border border-amber-400/50 bg-amber-950/50 px-3.5 py-2.5 text-sm text-amber-100"
          >
            {promptMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1">
            <label htmlFor="drive-bridge-url" className="block text-xs font-bold text-slate-200">
              Google Apps Script Web App URL
            </label>
            <input
              id="drive-bridge-url"
              type="url"
              autoFocus
              data-testid="drive-bridge-url-input"
              value={bridgeUrl}
              onChange={(e) => {
                setBridgeUrl(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="min-h-[44px] w-full rounded-xl border border-slate-600 bg-[#0B0F17] px-3 text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="drive-bridge-token" className="block text-xs font-bold text-slate-200">
              รหัสลับเพิ่มเติม (Optional Secret Token — เว้นว่างได้)
            </label>
            <input
              id="drive-bridge-token"
              type="password"
              autoComplete="off"
              data-testid="drive-bridge-token-input"
              value={secretToken}
              onChange={(e) => setSecretToken(e.target.value)}
              placeholder="ตรงกับค่า SECRET_TOKEN ใน Apps Script"
              className="min-h-[44px] w-full rounded-xl border border-slate-600 bg-[#0B0F17] px-3 text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>

          {validationError && (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/50 bg-rose-950/60 px-3 py-2 text-xs text-rose-200"
            >
              {validationError}
            </p>
          )}

          <div className="flex flex-wrap gap-2.5">
            <button
              type="submit"
              data-testid="save-drive-settings-btn"
              className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-extrabold text-slate-950 transition hover:bg-emerald-400"
            >
              บันทึกการตั้งค่า
            </button>
            <button
              type="button"
              data-testid="clear-drive-settings-btn"
              onClick={handleClear}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/10 px-4 text-sm font-bold text-rose-200 transition hover:bg-rose-500/20"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>ล้างค่า</span>
            </button>
          </div>
        </form>

        <details
          open={!config.bridgeUrl}
          className="rounded-xl border border-slate-700/80 bg-[#161F30]/80"
        >
          <summary className="flex min-h-[44px] cursor-pointer items-center justify-between px-4 py-2.5 text-sm font-bold text-cyan-300">
            <span>คู่มือติดตั้ง Drive Bridge ใน 60 วินาที (3 ขั้นตอน)</span>
          </summary>

          <div className="space-y-3 border-t border-slate-700/70 px-4 py-3.5 text-xs leading-relaxed text-slate-300">
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>
                เปิด <span className="font-semibold text-slate-100">script.google.com</span> แล้วกด{' '}
                <span className="font-semibold text-amber-300">New project</span> วางโค้ดด้านล่างนี้ (ผูกปลายทางเข้าโฟลเดอร์{' '}
                <span className="font-semibold text-emerald-300">3D_Master_Assets</span>{' '}
                รหัส <code className="rounded bg-[#0B0F17] px-1 py-0.5 text-cyan-200">{MASTER_ASSETS_FOLDER_ID}</code> ไว้ให้แล้ว)
              </li>
              <li>
                กด <span className="font-semibold text-amber-300">Deploy → New deployment → Web app</span>{' '}
                ตั้งค่า Execute as: <span className="font-semibold text-slate-100">Me</span> และ Who has access:{' '}
                <span className="font-semibold text-slate-100">Anyone</span>
              </li>
              <li>
                คัดลอก <span className="font-semibold text-emerald-300">Web app URL</span>{' '}
                มาวางในช่องด้านบนแล้วกดบันทึก ก็ใช้ปุ่ม &ldquo;เซฟลง Drive ทันที&rdquo; ได้เลย (หรือใช้ปุ่ม &ldquo;แชร์ไป Drive&rdquo; บน iPhone/iPad โดยไม่ต้องตั้งค่า)
              </li>
            </ol>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="copy-apps-script-btn"
                data-copied={copyState === 'copied' ? '' : undefined}
                data-failed={copyState === 'failed' ? '' : undefined}
                onClick={() => void handleCopyScript()}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-4 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25"
              >
                {copyState === 'copied' ? (
                  <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
                <span>คัดลอกโค้ด Apps Script</span>
              </button>
              <span
                role="status"
                className={`text-xs font-semibold transition-opacity ${
                  copyStatusText ? 'opacity-100' : 'opacity-0'
                } ${copyState === 'failed' ? 'text-rose-300' : 'text-emerald-300'}`}
              >
                {copyStatusText}
              </span>
            </div>

            <pre
              tabIndex={0}
              data-testid="apps-script-code"
              className="max-h-[240px] overflow-auto rounded-xl border border-slate-700 bg-[#0B0F17] p-3 text-[11px] leading-relaxed text-cyan-100"
            >
              <code>{APPS_SCRIPT_TEMPLATE}</code>
            </pre>
          </div>
        </details>
      </div>
    </dialog>
  );
}
