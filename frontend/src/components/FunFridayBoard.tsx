import { useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { EmployeePublic, FunFriday } from "../lib/api";
import { formatName, shortName } from "../lib/formatName";
import { StickerBadge } from "./ui/StickerBadge";

interface FunFridayBoardProps {
  funFriday: FunFriday | null;
  allEmployees?: EmployeePublic[];
  isLoading?: boolean;
  onOpenDetails: () => void;
}

const SEEN_KEY = "fiesta_ff_board_seen";

function getCountdownLabel(dateStr: string): { label: string; isToday: boolean } {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${dateStr}T00:00:00`);
  const days = Math.round((target.getTime() - today.getTime()) / 86400000);
  if (days <= 0) return { label: "TODAY", isToday: true };
  if (days === 1) return { label: "TOMORROW", isToday: false };
  return { label: `IN ${days} DAYS`, isToday: false };
}

function formatTime12(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = parseInt(hStr, 10);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${h12}:${mStr} ${suffix}`;
}

export function FunFridayBoard({
  funFriday,
  allEmployees = [],
  isLoading,
  onOpenDetails,
}: FunFridayBoardProps) {
  const prefersReduced = useReducedMotion();
  const [expanded, setExpanded] = useState<boolean>(() => {
    if (!funFriday) return true;
    const { isToday } = getCountdownLabel(funFriday.event_date);
    if (isToday) return true;
    const seen = localStorage.getItem(SEEN_KEY);
    if (!seen) {
      localStorage.setItem(SEEN_KEY, "1");
      return true;
    }
    return false;
  });

  if (isLoading) {
    return (
      <div className="max-w-[430px] mx-auto px-4 pt-2">
        <div className="h-[140px] rounded-[28px] bg-card animate-pulse" />
      </div>
    );
  }

  if (!funFriday || funFriday.is_cancelled) {
    return null;
  }

  const { label: countdownLabel, isToday } = getCountdownLabel(funFriday.event_date);
  const dateObj = new Date(`${funFriday.event_date}T00:00:00`);
  const shortDate = dateObj
    .toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })
    .toUpperCase();
  const fullDate = dateObj.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const announced = funFriday.announced && funFriday.conductors.length === 2;
  const hostNames = announced
    ? funFriday.conductors.map((c) => formatName(c.name)).join(" and ")
    : "to be announced";

  if (!expanded && !isToday) {
    return (
      <div className="max-w-[430px] mx-auto px-4 pt-2">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="w-full h-14 rounded-2xl bg-blue text-cream border-2 border-ink shadow-[4px_4px_0_#0E0E10] px-4 flex items-center justify-between gap-2 min-h-[44px]"
        >
          <span className="font-display-upper font-extrabold text-xs truncate">
            FUN FRIDAY · {shortDate} · {countdownLabel}
          </span>
          <ChevronDown className="w-4 h-4 shrink-0 text-lime" />
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-[430px] mx-auto px-4 pb-2">
      <motion.div
        style={{ transformOrigin: "50% 0%" }}
        initial={prefersReduced ? false : { rotate: 5 }}
        animate={prefersReduced ? undefined : { rotate: [5, -3.5, 2, -1, 0] }}
        transition={{ duration: 2.2, ease: "easeOut" }}
        whileTap={prefersReduced ? undefined : { rotate: 3 }}
      >
      <Link
        to="/fun-friday"
        aria-label={`Next Fun Friday, ${fullDate}, ${countdownLabel.toLowerCase()}. Hosts: ${hostNames}. Tap for details.`}
        className="block focus-visible:outline-cream"
      >
        {/* Hooks overlapping ticker bottom + Straight twisted ropes */}
        <div className="relative h-7 sm:h-9 flex justify-between px-7 pointer-events-none">
          {[0, 1].map((idx) => (
            <div key={idx} className="flex flex-col items-center -mt-[5px]">
              <span className="w-2.5 h-2.5 rounded-full bg-ink border-2 border-lime z-10" />
              <div
                className="w-1 flex-1 -mt-0.5"
                style={{
                  backgroundImage:
                    "repeating-linear-gradient(45deg, #F5F0E6 0px, #F5F0E6 4px, rgba(14,14,16,0.3) 4px, rgba(14,14,16,0.3) 7px)",
                }}
              />
            </div>
          ))}
        </div>

        {/* Main Hanging Board */}
        <div
          className={`relative rounded-[28px] border-[3px] border-ink shadow-[6px_6px_0_#0E0E10] px-4 py-3 ${
            isToday ? "bg-lime text-ink" : "bg-blue text-cream"
          }`}
        >
          {/* Corner Rivets + Rope Knots */}
          <span className="absolute -top-1 left-6 w-3 h-3 rounded-full bg-ink border-2 border-cream" />
          <span className="absolute -top-1 right-6 w-3 h-3 rounded-full bg-ink border-2 border-cream" />

          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[12px] font-bold uppercase tracking-[0.08em]">
                NEXT FUN FRIDAY
              </p>
              <h2 className="font-display-upper font-extrabold text-[clamp(22px,6.8vw,34px)] leading-[0.95] mt-0.5">
                FUN <span className={isToday ? "text-blue" : "text-lime"}>FRI</span>DAY
              </h2>
            </div>
            <StickerBadge rotate="rotate-4" className="whitespace-nowrap shrink-0">
              {countdownLabel}
            </StickerBadge>
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-1.5">
            <span className="font-display-upper font-extrabold text-xs">{shortDate}</span>
            {funFriday.start_time && (
              <span className="bg-cream text-ink text-xs font-bold px-2.5 py-0.5 rounded-full">
                {formatTime12(funFriday.start_time)} · 90 MIN
              </span>
            )}
          </div>

          {funFriday.activity_name && (
            <p className="text-xs font-bold mt-1 truncate">
              ACTIVITY: {funFriday.activity_name}
            </p>
          )}
        </div>

        {/* Hanging Name Plates (exact board width, proportional flex) */}
        <div className="flex items-start gap-2.5">
          {[0, 1].map((idx) => {
            const conductor = announced ? funFriday.conductors[idx] : null;
            const display = conductor
              ? shortName(conductor, allEmployees)
              : "?";
            const initial = conductor ? formatName(conductor.name).charAt(0) : "?";
            const isFirst = idx === 0;

            return (
              <div
                key={idx}
                style={{ flex: `1 1 ${Math.max(40, display.length * 6)}%` }}
                className="flex flex-col items-center min-w-0"
              >
                {/* Two 12px dashed chains with end rings */}
                <div className="flex justify-between w-14 h-3 px-1">
                  {[0, 1].map((cIdx) => (
                    <div key={cIdx} className="flex flex-col items-center h-full">
                      <span className="w-1.5 h-1.5 rounded-full border border-cream bg-ink -mt-0.5" />
                      <span className="w-[3px] flex-1 border-l-[3px] border-dashed border-cream" />
                      <span className="w-1.5 h-1.5 rounded-full border border-cream bg-ink -mb-0.5" />
                    </div>
                  ))}
                </div>

                <motion.div
                  animate={
                    !announced && !prefersReduced
                      ? { rotate: [isFirst ? -2 : 2, isFirst ? 1 : -1, isFirst ? -2 : 2] }
                      : undefined
                  }
                  transition={
                    !announced && !prefersReduced
                      ? { duration: 0.6, repeat: Infinity, repeatDelay: 7.4 }
                      : undefined
                  }
                  className={`w-full min-h-[40px] rounded-2xl border-2 border-ink shadow-[3px_3px_0_#0E0E10] px-2.5 py-1.5 flex items-center gap-2 min-w-0 ${
                    isFirst ? "bg-cream text-ink -rotate-2" : "bg-lime text-ink rotate-2"
                  }`}
                >
                  <span className="w-7 h-7 rounded-full bg-ink text-lime font-display-upper font-extrabold text-xs flex items-center justify-center shrink-0">
                    {initial}
                  </span>
                  <div className="min-w-0">
                    <p
                      style={{ fontFamily: '"Unbounded", sans-serif' }}
                      className="font-extrabold text-[clamp(10px,2.8vw,14px)] leading-tight whitespace-nowrap"
                    >
                      {display}
                    </p>
                    <p className="text-[12px] font-bold tracking-[0.08em] leading-none mt-0.5">
                      CONDUCTOR
                    </p>
                  </div>
                </motion.div>
              </div>
            );
          })}
        </div>

        {!announced && (
          <div className="flex justify-center mt-2">
            <span className="inline-block bg-coral text-ink font-display-upper font-extrabold text-[11px] px-2.5 py-1 rounded-full border-2 border-ink shadow-[2px_2px_0_#0E0E10] -rotate-2">
              HOSTS DROPPING SOON
            </span>
          </div>
        )}
      </Link>
      </motion.div>
    </div>
  );
}
