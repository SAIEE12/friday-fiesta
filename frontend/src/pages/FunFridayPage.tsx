import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CalendarPlus } from "lucide-react";
import { apiFetch, FunFriday } from "../lib/api";
import { formatName } from "../lib/formatName";
import { Ticker } from "../components/ui/Ticker";
import { Tile } from "../components/ui/Tile";
import { StickerBadge } from "../components/ui/StickerBadge";
import { PillButton } from "../components/ui/PillButton";

function formatDateLong(dateStr: string): string {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatTime12(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = parseInt(hStr, 10);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${h12}:${mStr} ${suffix}`;
}

function add90Min(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const total = parseInt(hStr, 10) * 60 + parseInt(mStr, 10) + 90;
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return formatTime12(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
}

function getCountdownLabel(dateStr: string): { label: string; isToday: boolean } {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${dateStr}T00:00:00`);
  const days = Math.round((target.getTime() - today.getTime()) / 86400000);
  if (days <= 0) return { label: "TODAY", isToday: true };
  if (days === 1) return { label: "TOMORROW", isToday: false };
  return { label: `IN ${days} DAYS`, isToday: false };
}

function downloadIcs(ff: FunFriday) {
  const [h, m] = ff.start_time.split(":").map((x) => parseInt(x, 10));
  const ymd = ff.event_date.replace(/-/g, "");
  const start = `${ymd}T${String(h).padStart(2, "0")}${String(m).padStart(2, "0")}00`;
  const endMin = h * 60 + m + 90;
  const endH = String(Math.floor(endMin / 60) % 24).padStart(2, "0");
  const endM = String(endMin % 60).padStart(2, "0");
  const end = `${ymd}T${endH}${endM}00`;
  const hosts = ff.conductors.map((c) => formatName(c.name)).join(" & ") || "TBD";
  const summary = `Fun Friday: ${ff.activity_name || "Team Activity"}`;
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Fiesta//Fun Friday//EN",
    "BEGIN:VEVENT",
    `DTSTART;TZID=Asia/Kolkata:${start}`,
    `DTEND;TZID=Asia/Kolkata:${end}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:Hosts: ${hosts}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `fun-friday-${ff.event_date}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function FunFridayPage() {
  const [showAllPast, setShowAllPast] = useState(false);

  const { data: nextFF, isLoading: nextLoading } = useQuery<FunFriday | null>({
    queryKey: ["funfriday", "current"],
    queryFn: () => apiFetch("/api/funfriday/current"),
  });

  const { data: pastFFs = [], isLoading: pastLoading } = useQuery<FunFriday[]>({
    queryKey: ["funfriday", "history"],
    queryFn: () => apiFetch("/api/funfriday/history"),
  });

  const visiblePast = showAllPast ? pastFFs : pastFFs.slice(0, 10);
  const cd = nextFF ? getCountdownLabel(nextFF.event_date) : null;

  return (
    <div className="min-h-[100dvh] bg-ink text-cream pb-10">
      <header className="max-w-[430px] mx-auto px-4 pt-5 pb-3 flex items-center justify-between">
        <Link to="/" className="font-display-upper font-extrabold text-xl tracking-tight">
          FIESTA<span className="text-lime">.</span>
        </Link>
        <Link
          to="/"
          className="text-sm font-medium text-cream/85 hover:text-cream underline underline-offset-4 min-h-[44px] inline-flex items-center"
        >
          Back to Poll
        </Link>
      </header>

      <Ticker text="FUN FRIDAY · LAST 90 MINUTES ·" />

      <main className="max-w-[430px] mx-auto px-4 pt-5 space-y-3.5">
        {nextLoading ? (
          <div className="h-[180px] rounded-tile bg-card animate-pulse" />
        ) : !nextFF ? (
          <Tile className="bg-card text-cream py-8 text-center">
            <p className="font-display-upper font-extrabold text-lg text-lime">
              NO FUN FRIDAY SCHEDULED YET.
            </p>
            <p className="text-xs text-cream/75 mt-1">ADMIN WILL ANNOUNCE IT HERE.</p>
          </Tile>
        ) : (
          <>
            {/* Hero Tile */}
            <Tile className={cd?.isToday ? "bg-lime text-ink" : "bg-blue text-cream"}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider opacity-80">
                    NEXT FUN FRIDAY
                  </p>
                  <h1 className="font-display-upper font-extrabold text-3xl leading-none mt-1">
                    {formatDateLong(nextFF.event_date)}
                  </h1>
                </div>
                {cd && (
                  <StickerBadge rotate="rotate-3" className="whitespace-nowrap">
                    {cd.label}
                  </StickerBadge>
                )}
              </div>
              <div className="mt-3">
                <span className="inline-block bg-cream text-ink text-xs font-bold px-3 py-1 rounded-full">
                  {formatTime12(nextFF.start_time)} to {add90Min(nextFF.start_time)}
                </span>
              </div>
            </Tile>

            {/* Activity Tile */}
            <Tile className="bg-cream text-ink">
              <p className="text-xs font-bold uppercase opacity-70">ACTIVITY</p>
              {nextFF.activity_name ? (
                <>
                  <p className="font-display-upper font-extrabold text-xl mt-1">
                    {nextFF.activity_name}
                  </p>
                  {nextFF.activity_description && (
                    <p className="text-sm mt-1 opacity-80">{nextFF.activity_description}</p>
                  )}
                </>
              ) : (
                <p className="font-display-upper font-extrabold text-base mt-1 opacity-75">
                  ACTIVITY TO BE ANNOUNCED
                </p>
              )}
            </Tile>

            {/* Hosts */}
            {nextFF.announced && nextFF.conductors.length === 2 ? (
              <div className="grid grid-cols-2 gap-3">
                {nextFF.conductors.map((c, idx) => (
                  <Tile
                    key={c.id}
                    className={idx === 0 ? "bg-coral text-ink" : "bg-cream text-ink"}
                  >
                    <div className="w-10 h-10 rounded-full bg-ink text-lime font-display-upper font-extrabold flex items-center justify-center text-base mb-3">
                      {formatName(c.name).charAt(0)}
                    </div>
                    <p
                      style={{ fontFamily: '"Unbounded", sans-serif' }}
                      className="font-extrabold text-[clamp(14px,4.2vw,18px)] leading-tight break-words min-w-0"
                    >
                      {formatName(c.name)}
                    </p>
                    <p className="text-xs font-bold mt-1 opacity-75">Conductor</p>
                  </Tile>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-3">
                  {[0, 1].map((i) => (
                    <Tile key={i} className="bg-card text-cream text-center py-6">
                      <span className="font-display-upper font-extrabold text-2xl text-lime">
                        ?
                      </span>
                    </Tile>
                  ))}
                </div>
                <div className="flex justify-center">
                  <StickerBadge rotate="-rotate-2">HOSTS DROPPING SOON</StickerBadge>
                </div>
              </div>
            )}

            <PillButton fullWidth onClick={() => downloadIcs(nextFF)}>
              <CalendarPlus className="w-4 h-4" />
              ADD TO CALENDAR
            </PillButton>
          </>
        )}

        {/* Past Fun Fridays */}
        <Tile className="bg-card text-cream space-y-3 mt-4">
          <h2 className="font-display-upper font-extrabold text-base">PAST FUN FRIDAYS</h2>
          {pastLoading ? (
            <div className="h-20 rounded-2xl bg-ink animate-pulse" />
          ) : visiblePast.length === 0 ? (
            <p className="text-xs font-bold text-cream/65 py-2">NO PAST FUN FRIDAYS YET.</p>
          ) : (
            <div className="space-y-2">
              {visiblePast.map((ff) => (
                <div key={ff.id} className="bg-ink rounded-2xl p-3.5">
                  <p className="text-xs font-bold text-lime">{formatDateLong(ff.event_date)}</p>
                  <p className="font-display-upper font-bold text-sm mt-0.5">
                    {ff.activity_name || "Fun Friday"}
                  </p>
                  <p className="text-xs text-cream/75 mt-1">
                    Hosts:{" "}
                    {ff.conductors.length > 0
                      ? ff.conductors.map((c) => formatName(c.name)).join(" & ")
                      : "TBD"}
                  </p>
                </div>
              ))}
              {pastFFs.length > 10 && !showAllPast && (
                <button
                  type="button"
                  onClick={() => setShowAllPast(true)}
                  className="w-full text-center text-xs font-bold text-lime underline py-2 min-h-[44px]"
                >
                  Show more
                </button>
              )}
            </div>
          )}
        </Tile>
      </main>
    </div>
  );
}
