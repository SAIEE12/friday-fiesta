import { Delete, ArrowRight } from "lucide-react";

interface PinPadProps {
  pin: string;
  onChange: (pin: string) => void;
  onSubmit: () => void;
  shake: boolean;
  disabled?: boolean;
}

export function PinPad({ pin, onChange, onSubmit, shake, disabled }: PinPadProps) {
  const digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

  const handleDigit = (d: string) => {
    if (disabled || pin.length >= 6) return;
    onChange(pin + d);
  };

  const handleDelete = () => {
    if (disabled || pin.length === 0) return;
    onChange(pin.slice(0, -1));
  };

  return (
    <div className={`w-full max-w-[300px] mx-auto ${shake ? "animate-shake" : ""}`}>
      {/* PIN dots */}
      <div className="flex justify-center gap-3 mb-6" aria-label={`PIN length ${pin.length}`}>
        {Array.from({ length: 6 }).map((_, idx) => (
          <span
            key={idx}
            className={`w-4 h-4 rounded-full transition-colors duration-150 ${
              idx < pin.length ? "bg-lime" : "bg-card border-2 border-cream/25"
            }`}
          />
        ))}
      </div>

      {/* Keypad */}
      <div className="grid grid-cols-3 gap-3">
        {digits.map((d) => (
          <button
            key={d}
            type="button"
            disabled={disabled}
            onClick={() => handleDigit(d)}
            className="bg-card hover:bg-card/80 active:scale-95 text-cream font-display-upper font-extrabold text-2xl h-16 rounded-tile transition-transform min-h-[44px] cursor-pointer disabled:opacity-40"
          >
            {d}
          </button>
        ))}

        <button
          type="button"
          disabled={disabled}
          onClick={handleDelete}
          aria-label="Delete digit"
          className="bg-card hover:bg-card/80 active:scale-95 text-cream/80 flex items-center justify-center h-16 rounded-tile transition-transform min-h-[44px] cursor-pointer disabled:opacity-40"
        >
          <Delete className="w-6 h-6" />
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => handleDigit("0")}
          className="bg-card hover:bg-card/80 active:scale-95 text-cream font-display-upper font-extrabold text-2xl h-16 rounded-tile transition-transform min-h-[44px] cursor-pointer disabled:opacity-40"
        >
          0
        </button>

        <button
          type="button"
          disabled={disabled || pin.length < 4}
          onClick={onSubmit}
          aria-label="Submit PIN"
          className="bg-lime text-ink active:translate-y-[2px] flex items-center justify-center h-16 rounded-tile font-display-upper font-extrabold transition-all min-h-[44px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <ArrowRight className="w-6 h-6 stroke-[2.5]" />
        </button>
      </div>
    </div>
  );
}
