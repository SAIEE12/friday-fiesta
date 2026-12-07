import { ReactNode } from "react";

interface StickerBadgeProps {
  children: ReactNode;
  rotate?: string;
  className?: string;
}

export function StickerBadge({
  children,
  rotate = "-rotate-6",
  className = "",
}: StickerBadgeProps) {
  return (
    <span
      className={`inline-block bg-lime text-ink font-display-upper font-extrabold text-[11px] leading-none px-2.5 py-1.5 rounded-full border-2 border-ink shadow-[3px_3px_0_#0E0E10] select-none ${rotate} ${className}`}
    >
      {children}
    </span>
  );
}
