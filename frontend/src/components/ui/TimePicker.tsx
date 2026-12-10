import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Clock, X } from "lucide-react";
import { formatDisplayTime, to12Hour, to24Hour } from "../../lib/dateTime";

export interface TimePickerProps {
  value: string; // HH:mm
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  minuteStep?: number;
  presets?: string[]; // HH:mm[]
  showNow?: boolean;
  disabled?: boolean;
  error?: string;
  required?: boolean;
  clearable?: boolean;
  id?: string;
  surface?: "card" | "blue";
}

export function TimePicker({
  value,
  onChange,
  label,
  placeholder = "Pick a time",
  minuteStep = 5,
  presets,
  showNow = false,
  disabled = false,
  error,
  required = false,
  clearable = false,
  id,
  surface = "card",
}: TimePickerProps) {
  const autoId = useId();
  const fieldId = id || autoId;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const dragStartY = useRef<number | null>(null);

  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false
  );
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const parsed = useMemo(() => to12Hour(value || "16:00"), [value]);
  const [hour12, setHour12] = useState(parsed.hour12);
  const [minute, setMinute] = useState(parsed.minute);
  const [period, setPeriod] = useState<"AM" | "PM">(parsed.period);

  useEffect(() => {
    setHour12(parsed.hour12);
    setMinute(parsed.minute);
    setPeriod(parsed.period);
  }, [parsed]);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!open) return;
    if (isMobile) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prev;
      };
    }
    const updatePos = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popW = 280;
      const popH = 380;
      const spaceBelow = window.innerHeight - rect.bottom;
      const flipUp = spaceBelow < popH && rect.top > spaceBelow;
      const top = flipUp ? Math.max(8, rect.top - popH - 8) : rect.bottom + 8;
      const left = Math.min(Math.max(8, rect.left), window.innerWidth - popW - 8);
      setPos({ top, left });
    };
    updatePos();
    window.addEventListener("scroll", updatePos, true);
    window.addEventListener("resize", updatePos);
    return () => {
      window.removeEventListener("scroll", updatePos, true);
      window.removeEventListener("resize", updatePos);
    };
  }, [open, isMobile]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (isMobile) return;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node) &&
        triggerRef.current &&
        !triggerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [open, isMobile]);

  const hours = useMemo(() => [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], []);
  const minutes = useMemo(() => {
    const list: number[] = [];
    for (let m = 0; m < 60; m += Math.max(1, minuteStep)) list.push(m);
    return list;
  }, [minuteStep]);

  const commit = (h: number, m: number, p: "AM" | "PM") => {
    setHour12(h);
    setMinute(m);
    setPeriod(p);
    onChange(to24Hour(h, m, p));
  };

  const live24 = to24Hour(hour12, minute, period);
  const bgClass = surface === "blue" ? "bg-ink" : "bg-card";
  const borderClass = error
    ? "border-coral"
    : open
    ? "border-lime"
    : "border-cream/30 hover:border-cream/60";

  const timeBody = (
    <div className="space-y-3">
      <div className="text-center font-display-upper font-extrabold text-[28px] text-ink leading-none">
        {formatDisplayTime(live24)}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {/* Hours */}
        <div
          role="listbox"
          aria-label="Hour"
          className="h-[176px] overflow-y-auto snap-y snap-mandatory space-y-1 pr-1"
        >
          {hours.map((h) => (
            <button
              key={h}
              type="button"
              role="option"
              aria-selected={h === hour12}
              onClick={() => commit(h, minute, period)}
              className={`w-full h-11 snap-center rounded-full text-lg font-bold flex items-center justify-center transition-colors ${
                h === hour12 ? "bg-ink text-lime" : "text-ink hover:bg-[#E9E2D2]"
              }`}
            >
              {h}
            </button>
          ))}
        </div>

        {/* Minutes */}
        <div
          role="listbox"
          aria-label="Minute"
          className="h-[176px] overflow-y-auto snap-y snap-mandatory space-y-1 pr-1"
        >
          {minutes.map((m) => (
            <button
              key={m}
              type="button"
              role="option"
              aria-selected={m === minute}
              onClick={() => commit(hour12, m, period)}
              className={`w-full h-11 snap-center rounded-full text-lg font-bold flex items-center justify-center transition-colors ${
                m === minute ? "bg-ink text-lime" : "text-ink hover:bg-[#E9E2D2]"
              }`}
            >
              {String(m).padStart(2, "0")}
            </button>
          ))}
        </div>

        {/* AM / PM */}
        <div role="listbox" aria-label="AM or PM" className="flex flex-col justify-center gap-2">
          {(["AM", "PM"] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="option"
              aria-selected={p === period}
              onClick={() => commit(hour12, minute, p)}
              className={`w-full h-11 rounded-full text-base font-bold flex items-center justify-center border-2 border-ink transition-colors ${
                p === period ? "bg-ink text-lime" : "bg-transparent text-ink"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {presets && presets.length > 0 && (
        <div className="flex flex-wrap gap-1.5 justify-center">
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onChange(p)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 border-ink ${
                value === p ? "bg-ink text-lime" : "bg-transparent text-ink"
              }`}
            >
              {formatDisplayTime(p)}
            </button>
          ))}
        </div>
      )}

      {!isMobile && (
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-ink/15">
          <div className="flex items-center gap-2">
            {showNow && (
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  const hh = String(now.getHours()).padStart(2, "0");
                  const mm = String(now.getMinutes()).padStart(2, "0");
                  onChange(`${hh}:${mm}`);
                }}
                className="text-sm font-bold text-ink hover:underline min-h-[44px] px-1"
              >
                Now
              </button>
            )}
            {clearable && (
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                className="text-sm font-bold text-ink hover:underline min-h-[44px] px-1"
              >
                Clear
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              if (!value) onChange(live24);
              setOpen(false);
              triggerRef.current?.focus();
            }}
            className="h-11 px-5 rounded-full bg-lime text-ink font-display-upper font-extrabold text-xs shadow-[0_3px_0_#8AA300]"
          >
            DONE
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-xs font-bold uppercase tracking-wider text-cream/80 mb-1.5"
        >
          {label}
          {required && <span className="text-coral ml-1">*</span>}
        </label>
      )}
      <button
        ref={triggerRef}
        id={fieldId}
        type="button"
        role="combobox"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => !disabled && setOpen((o) => !o)}
        className={`w-full h-[52px] rounded-full border-2 ${borderClass} ${bgClass} px-4 flex items-center justify-between gap-2 text-base font-bold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-lime focus-visible:ring-offset-2 focus-visible:ring-offset-ink disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        <span className="flex items-center gap-2.5 min-w-0 truncate">
          <Clock className="w-5 h-5 text-cream shrink-0" />
          <span className={value ? "text-cream truncate" : "text-cream/70 truncate"}>
            {value ? formatDisplayTime(value) : placeholder}
          </span>
        </span>
        {clearable && value && !disabled && (
          <span
            role="button"
            tabIndex={0}
            aria-label="Clear"
            onClick={(e) => {
              e.stopPropagation();
              onChange("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.stopPropagation();
                e.preventDefault();
                onChange("");
              }
            }}
            className="w-11 h-11 -mr-2 flex items-center justify-center text-cream/70 hover:text-cream rounded-full shrink-0"
          >
            <X className="w-4 h-4" />
          </span>
        )}
      </button>

      {error && (
        <p className="mt-1.5 text-[13px] font-medium text-coral flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {open &&
        createPortal(
          isMobile ? (
            <div
              className="fixed inset-0 z-[70] bg-ink/60 flex items-end justify-center"
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Pick a time"
                onClick={(e) => e.stopPropagation()}
                onTouchStart={(e) => {
                  dragStartY.current = e.touches[0].clientY;
                }}
                onTouchEnd={(e) => {
                  if (
                    dragStartY.current !== null &&
                    e.changedTouches[0].clientY - dragStartY.current > 60
                  ) {
                    setOpen(false);
                    triggerRef.current?.focus();
                  }
                  dragStartY.current = null;
                }}
                className="w-full max-h-[85dvh] bg-cream text-ink rounded-t-[28px] border-t-2 border-ink flex flex-col overflow-hidden"
              >
                <div className="pt-2.5 pb-2 px-5 flex flex-col items-center">
                  <div className="w-10 h-1 rounded-full bg-ink/30 mb-3" />
                  <div className="w-full flex items-center justify-between">
                    <span className="font-display-upper font-extrabold text-lg">PICK A TIME</span>
                    <button
                      type="button"
                      aria-label="Close"
                      onClick={() => {
                        setOpen(false);
                        triggerRef.current?.focus();
                      }}
                      className="w-11 h-11 flex items-center justify-center rounded-full hover:bg-ink/10"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                </div>
                <div className="px-5 pb-4 overflow-y-auto">{timeBody}</div>
                <div
                  className="px-5 pt-2 pb-4 border-t border-ink/15 flex items-center gap-3 bg-cream"
                  style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)" }}
                >
                  {clearable && (
                    <button
                      type="button"
                      onClick={() => {
                        onChange("");
                        setOpen(false);
                        triggerRef.current?.focus();
                      }}
                      className="text-sm font-bold text-ink min-h-[44px] px-2"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!value) onChange(live24);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className="flex-1 h-14 rounded-full bg-lime text-ink font-display-upper font-extrabold text-sm shadow-[0_4px_0_#8AA300]"
                  >
                    DONE
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div
              ref={popoverRef}
              role="dialog"
              aria-modal="false"
              aria-label="Pick a time"
              style={{ top: pos.top, left: pos.left }}
              className="fixed z-[70] w-[280px] bg-cream text-ink rounded-[28px] border-2 border-ink shadow-[6px_6px_0_#0E0E10] p-4"
            >
              {timeBody}
            </div>
          ),
          document.body
        )}
    </div>
  );
}
