import { Crown, Volume2, VolumeX } from "lucide-react";
import { StickerBadge } from "../components/ui/StickerBadge";
import { ROUND_SECONDS } from "./engine";

interface GameHudProps {
  score: number;
  timeLeft: number;
  personalBest: number;
  comboActive: boolean;
  badFlash: boolean;
  muted: boolean;
  onToggleMute: () => void;
}

export function GameHud({
  score,
  timeLeft,
  personalBest,
  comboActive,
  badFlash,
  muted,
  onToggleMute,
}: GameHudProps) {
  const isLowTime = timeLeft <= 5 && timeLeft > 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 bg-card rounded-full px-4 py-2 flex-1 justify-between">
          <div className="flex items-baseline gap-3">
            <span
              aria-live="polite"
              className={`font-display-upper font-extrabold text-2xl leading-none transition-colors duration-150 ${
                badFlash ? "text-coral" : "text-lime"
              }`}
            >
              {score}
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-cream/80">
              <Crown className="w-3.5 h-3.5 text-lime" strokeWidth={2.2} />
              BEST {Math.max(personalBest, score)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {comboActive && <StickerBadge rotate="-rotate-6">COMBO x2</StickerBadge>}
            <span
              className={`font-display-upper font-extrabold text-lg tabular-nums ${
                isLowTime ? "text-coral animate-pulse" : "text-cream"
              }`}
            >
              {timeLeft}S
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-pressed={!muted}
          aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
          className="w-11 h-11 rounded-full bg-card text-cream/85 hover:text-cream flex items-center justify-center shrink-0 cursor-pointer"
        >
          {muted ? (
            <VolumeX className="w-5 h-5" />
          ) : (
            <Volume2 className="w-5 h-5 text-lime" />
          )}
        </button>
      </div>

      {/* Thin timer bar */}
      <div className="w-full h-1.5 bg-card rounded-full overflow-hidden">
        <div
          className={`h-full transition-all duration-150 ${
            isLowTime ? "bg-coral animate-pulse" : "bg-lime"
          }`}
          style={{ width: `${(timeLeft / ROUND_SECONDS) * 100}%` }}
        />
      </div>
    </div>
  );
}
