import { useId, useState } from "react";
import { AlertCircle, Calendar as CalendarIcon, X } from "lucide-react";
import { formatDisplayDate, formatDisplayTime, joinDateTime, splitDateTime } from "../../lib/dateTime";
import { DatePicker } from "./DatePicker";
import { TimePicker } from "./TimePicker";

export interface DateTimePickerProps {
  value: string; // YYYY-MM-DDTHH:mm or ""
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  error?: string;
  clearable?: boolean;
  id?: string;
  surface?: "card" | "blue";
}

export function DateTimePicker({
  value,
  onChange,
  label,
  placeholder = "Pick date & time",
  min,
  max,
  disabled = false,
  error,
  clearable = true,
  id,
  surface = "card",
}: DateTimePickerProps) {
  const autoId = useId();
  const fieldId = id || autoId;
  const [editing, setEditing] = useState(false);

  const { date, time } = splitDateTime(value);
  const bgClass = surface === "blue" ? "bg-ink" : "bg-card";
  const borderClass = error
    ? "border-coral"
    : editing
    ? "border-lime"
    : "border-cream/30 hover:border-cream/60";

  const displayText = date
    ? `${formatDisplayDate(date)} · ${formatDisplayTime(time || "13:00")}`
    : placeholder;

  return (
    <div className="w-full space-y-2">
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-xs font-bold uppercase tracking-wider text-cream/80"
        >
          {label}
        </label>
      )}
      <button
        id={fieldId}
        type="button"
        role="combobox"
        aria-haspopup="dialog"
        aria-expanded={editing}
        disabled={disabled}
        onClick={() => !disabled && setEditing((e) => !e)}
        className={`w-full h-[52px] rounded-full border-2 ${borderClass} ${bgClass} px-4 flex items-center justify-between gap-2 text-base font-bold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-lime focus-visible:ring-offset-2 focus-visible:ring-offset-ink disabled:opacity-50`}
      >
        <span className="flex items-center gap-2.5 min-w-0 truncate">
          <CalendarIcon className="w-5 h-5 text-cream shrink-0" />
          <span className={date ? "text-cream truncate" : "text-cream/70 truncate"}>
            {displayText}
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

      {editing && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          <DatePicker
            value={date}
            min={min}
            max={max}
            clearable={clearable}
            surface={surface}
            onChange={(d) => onChange(d ? joinDateTime(d, time || "13:00") : "")}
          />
          <TimePicker
            value={time || "13:00"}
            presets={["12:00", "13:00", "16:00"]}
            clearable={false}
            surface={surface}
            disabled={!date}
            onChange={(t) => date && onChange(joinDateTime(date, t))}
          />
        </div>
      )}

      {error && (
        <p className="text-[13px] font-medium text-coral flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
