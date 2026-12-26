import type { OverlaySettings } from '../types/studio';

interface StageOverlaysProps {
  overlays: OverlaySettings;
}

export function StageOverlays({ overlays }: StageOverlaysProps) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {/* Rule of Thirds 3x3 grid */}
      {overlays.ruleOfThirds && (
        <div
          aria-hidden="true"
          data-testid="overlay-thirds"
          className="absolute inset-0"
        >
          <div className="absolute top-0 bottom-0 left-1/3 w-px bg-white/25" />
          <div className="absolute top-0 bottom-0 left-2/3 w-px bg-white/25" />
          <div className="absolute right-0 left-0 top-1/3 h-px bg-white/25" />
          <div className="absolute right-0 left-0 top-2/3 h-px bg-white/25" />
        </div>
      )}

      {/* YouTube Shorts Safe Zone */}
      {overlays.youtubeShortsSafeZone && (
        <div
          aria-hidden="true"
          data-testid="overlay-yt-safezone"
          className="absolute inset-0"
        >
          {/* Top header danger zone (~11%) */}
          <div className="absolute top-0 right-0 left-0 h-[11%] bg-rose-500/18 border-b border-dashed border-rose-400/70">
            <span className="absolute top-1.5 left-2 rounded bg-rose-950/80 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
              YT Top UI
            </span>
          </div>
          {/* Bottom title/audio danger zone (~22%) */}
          <div className="absolute right-0 bottom-0 left-0 h-[22%] bg-rose-500/18 border-t border-dashed border-rose-400/70">
            <span className="absolute bottom-1.5 left-2 rounded bg-rose-950/80 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
              YT Shorts Title &amp; Nav Zone
            </span>
          </div>
          {/* Right action buttons danger zone (~16%) */}
          <div className="absolute top-[38%] right-0 bottom-[22%] w-[16%] bg-rose-500/18 border-l border-dashed border-rose-400/70 flex items-center justify-center">
            <span className="rotate-90 whitespace-nowrap text-[9px] font-bold text-rose-200">
              Like / Comment
            </span>
          </div>
          {/* Safe area outline */}
          <div className="absolute top-[11%] right-[16%] bottom-[22%] left-[4%] rounded-lg border-2 border-emerald-400/65" />
        </div>
      )}

      {/* TikTok Safe Zone */}
      {overlays.tiktokSafeZone && (
        <div
          aria-hidden="true"
          data-testid="overlay-tiktok-safezone"
          className="absolute inset-0"
        >
          <div className="absolute top-[8%] right-[19%] bottom-[26%] left-[4%] rounded-lg border-2 border-dashed border-cyan-300/80">
            <span className="absolute top-1.5 left-1.5 rounded bg-cyan-950/85 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">
              TikTok Safe Area
            </span>
          </div>
        </div>
      )}

      {/* 62px Thai Karaoke Subtitle Clash Preview (exact 62/1080 cqw proportional scale) */}
      {overlays.thaiKaraokePreview && (
        <div
          data-testid="overlay-karaoke"
          className="absolute right-[6%] bottom-[13%] left-[6%] flex flex-col items-center text-center"
        >
          <p className="thai-karaoke-preview rounded-xl px-2 py-1 tracking-tight text-white">
            <span className="text-amber-400">สวัสดี</span>{' '}
            <span>น้องแมวส้มอ้วน</span>
          </p>
          <span className="mt-0.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
            ตัวอย่างซับคาราโอเกะไทย 62px (@1080p)
          </span>
        </div>
      )}
    </div>
  );
}
