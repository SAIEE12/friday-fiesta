import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Calendar as CalendarIcon, ChevronLeft, ChevronRight, Star, X } from "lucide-react";
import {
  addDays,
  buildMonthGrid,
  formatAccessibleDate,
  formatDisplayDate,
  getMonthTitle,
  getShortMonthName,
  getTodayIST,
  isDateDisabled,
  parseDateParts,
} from "../../lib/dateTime";

export interface DatePickerProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  error?: string;
  warning?: string;
  required?: boolean;
  clearable?: boolean;
  id?: string;
  name?: string;
  surface?: "card" | "blue";
  showAutoFunFriday?: boolean;
  quickChips?: { label: string; value: string }[];
}

export function DatePicker({
  value,
  onChange,
  label,
  placeholder = "Pick a date",
  min,
  max,
  disabled = false,
  error,
  warning,
  required = false,
  clearable = false,
  id,
  surface = "card",
  showAutoFunFriday = false,
  quickChips,
}: DatePickerProps) {
  const autoId = useId();
  const fieldId = id || autoId;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 768 : false
  );
  const [pos, setPos] = useState<{ top: number; left: number; flipUp: boolean }>({
    top: 0,
    left: 0,
    flipUp: false,
  });
  const [monthMode, setMonthMode] = useState(false);
  const dragStartY = useRef<number | null>(null);

  const todayStr = useMemo(() => getTodayIST(), []);
  const initialParts = useMemo(
    () => parseDateParts(value) || parseDateParts(todayStr)!,
    [value, todayStr]
  );
  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);
  const [focusedDate, setFocusedDate] = useState(value || todayStr);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!open) return;
    const parts = parseDateParts(value) || parseDateParts(todayStr)!;
    setViewYear(parts.year);
    setViewMonth(parts.month);
    setFocusedDate(value || todayStr);
    setMonthMode(false);

    if (isMobile) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }

    const updatePos = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popW = 336;
      const popH = 420;
      const spaceBelow = window.innerHeight - rect.bottom;
      const flipUp = spaceBelow < popH && rect.top > spaceBelow;
      const top = flipUp ? Math.max(8, rect.top - popH - 8) : rect.bottom + 8;
      const left = Math.min(Math.max(8, rect.left), window.innerWidth - popW - 8);
      setPos({ top, left, flipUp });
    };
    updatePos();
    window.addEventListener("scroll", updatePos, true);
    window.addEventListener("resize", updatePos);
    return () => {
      window.removeEventListener("scroll", updatePos, true);
      window.removeEventListener("resize", updatePos);
    };
  }, [open, isMobile, value, todayStr]);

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

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth, todayStr),
    [viewYear, viewMonth, todayStr]
  );

  const shiftMonth = (delta: number) => {
    let m = viewMonth + delta;
    let y = viewYear;
    while (m < 1) {
      m += 12;
      y -= 1;
    }
    while (m > 12) {
      m -= 12;
      y += 1;
    }
    setViewYear(y);
    setViewMonth(m);
  };

  const handleSelect = (dateStr: string) => {
    if (isDateDisabled(dateStr, min, max)) return;
    onChange(dateStr);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleGridKeyDown = (e: React.KeyboardEvent) => {
    let next: string | null = null;
    if (e.key === "ArrowRight") next = addDays(focusedDate, 1);
    else if (e.key === "ArrowLeft") next = addDays(focusedDate, -1);
    else if (e.key === "ArrowDown") next = addDays(focusedDate, 7);
    else if (e.key === "ArrowUp") next = addDays(focusedDate, -7);
    else if (e.key === "PageUp") {
      e.preventDefault();
      shiftMonth(e.shiftKey ? -12 : -1);
      return;
    } else if (e.key === "PageDown") {
      e.preventDefault();
      shiftMonth(e.shiftKey ? 12 : 1);
      return;
    } else if (e.key === "Home") {
      const p = parseDateParts(focusedDate);
      if (p) {
        const wd = (new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() + 6) % 7;
        next = addDays(focusedDate, -wd);
      }
    } else if (e.key === "End") {
      const p = parseDateParts(focusedDate);
      if (p) {
        const wd = (new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay() + 6) % 7;
        next = addDays(focusedDate, 6 - wd);
      }
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      handleSelect(focusedDate);
      return;
    }

    if (next) {
      e.preventDefault();
      setFocusedDate(next);
      const np = parseDateParts(next);
      if (np && (np.year !== viewYear || np.month !== viewMonth)) {
        setViewYear(np.year);
        setViewMonth(np.month);
      }
    }
  };

  const bgClass = surface === "blue" ? "bg-ink" : "bg-card";
  const borderClass = error
    ? "border-coral"
    : open
    ? "border-lime"
    : "border-cream/30 hover:border-cream/60";

  const calendarBody = (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          aria-label="Previous month"
          className="w-11 h-11 rounded-full border-2 border-ink flex items-center justify-center hover:bg-ink hover:text-lime transition-colors"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => setMonthMode((m) => !m)}
          className="font-display-upper font-extrabold text-base text-ink px-3 py-2 rounded-full hover:bg-ink/10"
        >
          {getMonthTitle(viewYear, viewMonth)}
        </button>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          aria-label="Next month"
          className="w-11 h-11 rounded-full border-2 border-ink flex items-center justify-center hover:bg-ink hover:text-lime transition-colors"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {monthMode ? (
        <div className="space-y-3">
          <div className="flex items-center justify-center gap-2">
            {[viewYear - 1, viewYear, viewYear + 1].map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => setViewYear(yr)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold ${
                  yr === viewYear ? "bg-ink text-lime" : "border border-ink/30 text-ink"
                }`}
              >
                {yr}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setViewMonth(m);
                  setMonthMode(false);
                }}
                className={`h-11 rounded-2xl text-sm font-bold ${
                  m === viewMonth ? "bg-ink text-lime" : "hover:bg-[#E9E2D2] text-ink"
                }`}
              >
                {getShortMonthName(m)}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          {/* Weekday row */}
          <div className="grid grid-cols-7 text-center text-xs font-bold">
            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
              <div key={i} className={i === 4 ? "text-ink" : "text-ink/70"}>
                {d}
              </div>
            ))}
          </div>

          {/* Day grid */}
          <div
            ref={gridRef}
            role="grid"
            aria-label={getMonthTitle(viewYear, viewMonth)}
            onKeyDown={handleGridKeyDown}
            className="grid grid-cols-7 gap-1 place-items-center"
          >
            {cells.map((cell) => {
              const isDisabled = isDateDisabled(cell.dateStr, min, max);
              const isSelected = cell.dateStr === value;
              const isFocused = cell.dateStr === focusedDate;
              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  role="gridcell"
                  aria-selected={isSelected}
                  aria-disabled={isDisabled}
                  aria-label={formatAccessibleDate(cell.dateStr)}
                  disabled={isDisabled}
                  tabIndex={isFocused ? 0 : -1}
                  onClick={() => handleSelect(cell.dateStr)}
                  title={
                    showAutoFunFriday && cell.isLastFridayOfMonth ? "Auto Fun Friday" : undefined
                  }
                  className={`relative ${
                    isMobile ? "w-12 h-12" : "w-11 h-11"
                  } rounded-[14px] text-[15px] font-bold flex flex-col items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ink ${
                    isDisabled
                      ? "text-ink/25 line-through cursor-not-allowed"
                      : isSelected
                      ? "bg-ink text-lime rounded-full"
                      : cell.isToday
                      ? "border-2 border-ink text-ink hover:bg-[#E9E2D2]"
                      : cell.isCurrentMonth
                      ? "text-ink hover:bg-[#E9E2D2]"
                      : "text-ink/35 hover:bg-[#E9E2D2]"
                  }`}
                >
                  <span>{cell.day}</span>
                  {cell.isFriday && !isDisabled && (
                    <span className="w-1.5 h-1.5 rounded-full bg-lime border border-ink mt-0.5" />
                  )}
                  {showAutoFunFriday && cell.isLastFridayOfMonth && !isDisabled && (
                    <Star className="w-2.5 h-2.5 text-blue fill-blue absolute top-1 right-1" />
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}

      {quickChips && quickChips.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {quickChips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => handleSelect(chip.value)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 border-ink ${
                value === chip.value ? "bg-ink text-lime" : "bg-transparent text-ink"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}

      {!isMobile && (
        <div className="flex items-center justify-between pt-1 border-t border-ink/15">
          <button
            type="button"
            onClick={() => handleSelect(todayStr)}
            disabled={isDateDisabled(todayStr, min, max)}
            className="text-sm font-bold text-ink hover:underline min-h-[44px] px-2 disabled:opacity-30"
          >
            Today
          </button>
          {clearable && (
            <button
              type="button"
              onClick={() => {
                onChange("");
                setOpen(false);
                triggerRef.current?.focus();
              }}
              className="text-sm font-bold text-ink hover:underline min-h-[44px] px-2"
            >
              Clear
            </button>
          )}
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
      <div className="relative">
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
            <CalendarIcon className="w-5 h-5 text-cream shrink-0" />
            <span className={value ? "text-cream truncate" : "text-cream/70 truncate"}>
              {value ? formatDisplayDate(value) : placeholder}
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
      </div>

      {error && (
        <p className="mt-1.5 text-[13px] font-medium text-coral flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}
      {!error && warning && (
        <p className="mt-1.5 text-[13px] font-medium text-lime flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{warning}</span>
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
                aria-label="Pick a date"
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
                    <span className="font-display-upper font-extrabold text-lg">PICK A DATE</span>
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
                <div className="px-5 pb-4 overflow-y-auto">{calendarBody}</div>
                <div
                  className="px-5 pt-2 pb-4 border-t border-ink/15 flex items-center gap-3 bg-cream"
                  style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)" }}
                >
                  <button
                    type="button"
                    onClick={() => handleSelect(todayStr)}
                    className="text-sm font-bold text-ink min-h-[44px] px-2"
                  >
                    Today
                  </button>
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
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className="ml-auto flex-1 h-14 rounded-full bg-lime text-ink font-display-upper font-extrabold text-sm shadow-[0_4px_0_#8AA300]"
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
              aria-label="Pick a date"
              style={{ top: pos.top, left: pos.left }}
              className="fixed z-[70] w-[336px] bg-cream text-ink rounded-[28px] border-2 border-ink shadow-[6px_6px_0_#0E0E10] p-4"
            >
              {calendarBody}
            </div>
          ),
          document.body
        )}
    </div>
  );
}
