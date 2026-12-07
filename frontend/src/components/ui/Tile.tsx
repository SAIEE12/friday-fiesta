import { ReactNode } from "react";
import { motion } from "framer-motion";

interface TileProps {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  delay?: number;
  asButton?: boolean;
  ariaPressed?: boolean;
}

export function Tile({
  children,
  className = "",
  onClick,
  delay = 0,
  asButton = false,
  ariaPressed,
}: TileProps) {
  const baseClass = `rounded-tile p-4 transition-transform duration-150 ${className}`;

  if (asButton) {
    return (
      <motion.button
        type="button"
        onClick={onClick}
        aria-pressed={ariaPressed}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, delay }}
        whileTap={{ scale: 0.97 }}
        className={`${baseClass} text-left cursor-pointer min-h-[44px]`}
      >
        {children}
      </motion.button>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay }}
      className={baseClass}
    >
      {children}
    </motion.div>
  );
}
