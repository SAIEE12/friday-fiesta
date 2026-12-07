import { ButtonHTMLAttributes, ReactNode } from "react";

interface PillButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: "lime" | "dark" | "cream";
  fullWidth?: boolean;
}

export function PillButton({
  children,
  variant = "lime",
  fullWidth = false,
  className = "",
  disabled,
  ...props
}: PillButtonProps) {
  const variants = {
    lime: "bg-lime text-ink shadow-[0_4px_0_#8AA300] active:translate-y-[4px] active:shadow-none",
    dark: "bg-card text-cream shadow-[0_4px_0_#000000] active:translate-y-[4px] active:shadow-none",
    cream: "bg-cream text-ink shadow-[0_4px_0_#B8B0A0] active:translate-y-[4px] active:shadow-none",
  };

  return (
    <button
      disabled={disabled}
      className={`font-display-upper font-extrabold rounded-full px-6 py-3.5 min-h-[48px] text-sm tracking-tight transition-all duration-100 inline-flex items-center justify-center gap-2 ${
        fullWidth ? "w-full" : ""
      } ${
        disabled
          ? "bg-card text-cream/40 shadow-none cursor-not-allowed"
          : `${variants[variant]} cursor-pointer`
      } ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
