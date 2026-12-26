import { X, CheckCircle2, AlertTriangle, Info, XCircle } from 'lucide-react';
import type { ToastItem } from '../types/studio';

interface ToastRegionProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const TONE_STYLES = {
  success: {
    bg: 'bg-emerald-950/95 border-emerald-500/50 text-emerald-100',
    icon: CheckCircle2,
    iconColor: 'text-emerald-400',
  },
  info: {
    bg: 'bg-slate-900/95 border-cyan-400/50 text-cyan-50',
    icon: Info,
    iconColor: 'text-cyan-400',
  },
  warning: {
    bg: 'bg-amber-950/95 border-amber-400/50 text-amber-100',
    icon: AlertTriangle,
    iconColor: 'text-amber-400',
  },
  error: {
    bg: 'bg-rose-950/95 border-rose-500/50 text-rose-100',
    icon: XCircle,
    iconColor: 'text-rose-400',
  },
} as const;

export function ToastRegion({ toasts, onDismiss }: ToastRegionProps) {
  return (
    <div
      role="region"
      aria-label="การแจ้งเตือน"
      data-testid="toast-region"
      className="studio-toast-safe pointer-events-none fixed right-3 z-50 flex w-[min(92vw,360px)] flex-col gap-2 sm:right-5"
    >
      <div aria-live="polite" className="flex flex-col gap-2">
        {toasts.map((toast) => {
          const style = TONE_STYLES[toast.tone];
          const Icon = style.icon;
          return (
            <div
              key={toast.id}
              data-testid="toast-item"
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-3.5 py-2.5 shadow-2xl backdrop-blur-md ${style.bg}`}
            >
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconColor}`} aria-hidden="true" />
              <p className="min-w-0 flex-1 text-sm leading-snug">{toast.message}</p>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="ปิดการแจ้งเตือน"
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-slate-300 transition hover:bg-white/10 hover:text-white -my-1.5 -mr-2"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
