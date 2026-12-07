import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { EmployeePublic } from "../../lib/api";
import { formatName } from "../../lib/formatName";

interface NamePickerProps {
  employees: EmployeePublic[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
}

export function NamePicker({
  employees,
  value,
  onChange,
  placeholder = "Select your name...",
}: NamePickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStartY = useRef<number | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const sorted = useMemo(
    () => [...employees].sort((a, b) => a.name.localeCompare(b.name)),
    [employees]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((e) => e.name.toLowerCase().includes(q));
  }, [sorted, query]);

  const showGroupHeaders = filtered.length > 15;
  const selected = sorted.find((e) => String(e.id) === value);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    document.body.style.overflow = "hidden";
    if (window.innerWidth >= 768) {
      setTimeout(() => searchRef.current?.focus(), 20);
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    setQuery("");
    triggerRef.current?.focus();
  };

  const selectItem = (emp: EmployeePublic) => {
    onChange(String(emp.id));
    close();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && filtered[activeIndex]) {
      e.preventDefault();
      selectItem(filtered[activeIndex]);
    }
  };

  const activeOptionId = filtered[activeIndex]
    ? `${listboxId}-opt-${filtered[activeIndex].id}`
    : undefined;

  let lastLetter = "";

  return (
    <div className="relative w-full" onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        aria-activedescendant={open ? activeOptionId : undefined}
        onClick={() => setOpen((o) => !o)}
        className="w-full bg-ink text-cream border-2 border-cream/80 rounded-full px-5 py-3 min-h-[48px] font-medium text-base flex items-center justify-between gap-2 cursor-pointer"
      >
        <span className={selected ? "text-cream truncate" : "text-cream/60 truncate"}>
          {selected ? formatName(selected.name) : placeholder}
        </span>
        <ChevronDown className="w-5 h-5 shrink-0 text-cream/80" />
      </button>

      {open && (
        <>
          <div
            onClick={close}
            className="fixed inset-0 bg-ink/60 z-40 transition-opacity duration-150 md:bg-transparent"
            aria-hidden="true"
          />

          <div className="fixed inset-x-0 bottom-0 z-50 bg-card rounded-t-[28px] max-h-[75dvh] flex flex-col pb-[env(safe-area-inset-bottom)] md:absolute md:inset-x-auto md:bottom-auto md:top-full md:left-0 md:right-0 md:mt-2 md:rounded-[28px] md:max-h-[360px] md:border-2 md:border-cream/12">
            {/* Swipe-down handle + Title row */}
            <div
              onTouchStart={(e) => {
                touchStartY.current = e.touches[0].clientY;
              }}
              onTouchEnd={(e) => {
                if (
                  touchStartY.current !== null &&
                  e.changedTouches[0].clientY - touchStartY.current > 50
                ) {
                  close();
                }
                touchStartY.current = null;
              }}
              className="px-5 pt-3 pb-2"
            >
              <div className="md:hidden flex justify-center pb-2">
                <span className="w-10 h-1 rounded-full bg-cream/30" />
              </div>
              <div className="flex items-center justify-between">
                <span className="font-display-upper font-extrabold text-lg text-cream">
                  WHO&apos;S PLAYING?
                </span>
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close"
                  className="w-11 h-11 flex items-center justify-center text-cream/75 hover:text-cream rounded-full"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Search input */}
            <div className="px-4 pb-3 border-b border-cream/10 flex items-center gap-2">
              <Search className="w-4 h-4 text-cream/60 shrink-0" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                placeholder="Search your name"
                className="w-full bg-transparent text-cream text-sm py-2 focus:outline-none placeholder:text-cream/50"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="p-2 text-cream/70 hover:text-cream min-h-[40px] min-w-[40px] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Listbox */}
            <ul id={listboxId} role="listbox" className="overflow-y-auto flex-1 p-2 space-y-1">
              {filtered.length === 0 ? (
                <li className="py-8 px-4 text-center font-display-upper font-bold text-xs text-cream/70">
                  NO MATCH. ASK ADMIN TO ADD YOU.
                </li>
              ) : (
                filtered.map((emp, idx) => {
                  const formatted = formatName(emp.name);
                  const letter = formatted.charAt(0).toUpperCase();
                  const showHeader = showGroupHeaders && letter !== lastLetter;
                  lastLetter = letter;
                  const isSelected = String(emp.id) === value;
                  const isActive = idx === activeIndex;

                  return (
                    <li key={emp.id}>
                      {showHeader && (
                        <div className="sticky top-0 bg-card/95 px-3 py-1 text-[11px] font-display-upper font-bold text-lime">
                          {letter}
                        </div>
                      )}
                      <div
                        id={`${listboxId}-opt-${emp.id}`}
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => selectItem(emp)}
                        className={`h-[52px] px-4 rounded-2xl flex items-center justify-between cursor-pointer font-bold text-sm transition-colors ${
                          isSelected
                            ? "border-l-2 border-lime bg-lime/10 text-cream"
                            : isActive
                            ? "bg-ink/70 text-cream"
                            : "text-cream/90 hover:bg-ink/50"
                        }`}
                      >
                        <span className="truncate">{formatted}</span>
                        {isSelected && <Check className="w-5 h-5 text-lime shrink-0" />}
                      </div>
                    </li>
                  );
                })
              )}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
