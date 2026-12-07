import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { Crown } from "lucide-react";
import { createSpriteCache, ItemKind } from "../game/sprites";

function formatSmartCountdown(targetIso: string): {
  display: string;
  aria: string;
  isLiveSeconds: boolean;
} {
  const diffMs = Math.max(0, new Date(targetIso).getTime() - Date.now());
  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (days >= 1) {
    return {
      display: `${days}D ${hours}H`,
      aria: `Next poll opens in ${days} days ${hours} hours`,
      isLiveSeconds: false,
    };
  }
  if (hours >= 1) {
    return {
      display: `${String(hours).padStart(2, "0")}H ${String(mins).padStart(2, "0")}M`,
      aria: `Next poll opens in ${hours} hours ${mins} minutes`,
      isLiveSeconds: false,
    };
  }
  return {
    display: `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`,
    aria: `Next poll opens in ${mins} minutes ${secs} seconds`,
    isLiveSeconds: true,
  };
}

function FloatingGameSprites() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = 180 * dpr;
    c.height = 56 * dpr;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const cache = createSpriteCache(dpr);
    const kinds: ItemKind[] = ["samosa", "burger", "chai"];
    kinds.forEach((k, i) => {
      ctx.drawImage(cache[k], i * 60 * dpr, 0, 52 * dpr, 52 * dpr);
    });
  }, []);
  return <canvas ref={ref} className="w-[180px] h-[56px] shrink-0" aria-hidden="true" />;
}
import {
  apiFetch,
  Choice,
  EmployeePublic,
  FunFriday,
  LeaderboardEntry,
  PollPublic,
  PublicSettings,
} from "../lib/api";
import { Ticker } from "../components/ui/Ticker";
import { Tile } from "../components/ui/Tile";
import { StickerBadge } from "../components/ui/StickerBadge";
import { FoodMark } from "../components/ui/FoodMark";
import { CountUp } from "../components/ui/CountUp";
import { PillButton } from "../components/ui/PillButton";

const STORAGE_NAME_KEY = "fiesta_selected_employee_id";
const STORAGE_CHOICE_KEY = "fiesta_selected_choice";
const STORAGE_LOCKED_POLL_KEY = "fiesta_locked_poll_id";

function formatCountdown(closesAtIso: string): { text: string; expired: boolean } {
  const diff = new Date(closesAtIso).getTime() - Date.now();
  if (diff <= 0) return { text: "00:00:00", expired: true };
  const totalSec = Math.floor(diff / 1000);
  const h = String(Math.floor(totalSec / 3600)).padStart(2, "0");
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, "0");
  const s = String(totalSec % 60).padStart(2, "0");
  return { text: `${h}:${m}:${s}`, expired: false };
}

function formatTime12(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = parseInt(hStr, 10);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${h12}:${mStr} ${suffix}`;
}

export function PollPage() {
  const queryClient = useQueryClient();
  const pollSectionRef = useRef<HTMLDivElement>(null);

  const [selectedEmpId, setSelectedEmpId] = useState<string>(
    () => localStorage.getItem(STORAGE_NAME_KEY) || ""
  );
  const [selectedChoice, setSelectedChoice] = useState<Choice>(
    () => (localStorage.getItem(STORAGE_CHOICE_KEY) as Choice) || "veg"
  );
  const [countdown, setCountdown] = useState({ text: "--:--:--", expired: false });
  const [burstKey, setBurstKey] = useState(0);
  const [showPastFF, setShowPastFF] = useState(false);
  const [vegImgErr, setVegImgErr] = useState(false);
  const [nonVegImgErr, setNonVegImgErr] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [lockedPollId, setLockedPollId] = useState<string>(
    () => localStorage.getItem(STORAGE_LOCKED_POLL_KEY) || ""
  );

  const { data: poll, isLoading: pollLoading } = useQuery<PollPublic | null>({
    queryKey: ["poll", "current"],
    queryFn: () => apiFetch("/api/poll/current"),
    refetchInterval: 10000,
  });

  const { data: employees = [] } = useQuery<EmployeePublic[]>({
    queryKey: ["employees", "public"],
    queryFn: () => apiFetch("/api/employees"),
  });

  const { data: funFriday } = useQuery<FunFriday | null>({
    queryKey: ["funfriday", "current"],
    queryFn: () => apiFetch("/api/funfriday/current"),
    refetchInterval: 30000,
  });

  const { data: ffHistory = [], isLoading: ffHistoryLoading } = useQuery<FunFriday[]>({
    queryKey: ["funfriday", "history"],
    queryFn: () => apiFetch("/api/funfriday/history"),
  });

  const nextFunFriday = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const upcoming = ffHistory
      .filter((f) => !f.is_cancelled && f.event_date >= todayStr)
      .sort((a, b) => a.event_date.localeCompare(b.event_date));
    return upcoming[0] || funFriday || null;
  }, [ffHistory, funFriday]);

  const formatFunFridayCountdown = (dateStr: string) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(`${dateStr}T00:00:00`);
    const days = Math.round((target.getTime() - today.getTime()) / 86400000);
    if (days <= 0) return "TODAY";
    if (days === 1) return "TOMORROW";
    return `IN ${days} DAYS`;
  };

  const { data: pubSettings } = useQuery<PublicSettings>({
    queryKey: ["settings", "public"],
    queryFn: () => apiFetch("/api/settings/public"),
  });

  const { data: weeklyLeaders = [] } = useQuery<LeaderboardEntry[]>({
    queryKey: ["game", "leaderboard", "week"],
    queryFn: () => apiFetch("/api/game/leaderboard?scope=week"),
  });

  const [nextPollCd, setNextPollCd] = useState({
    display: "--",
    aria: "Next poll countdown",
    isLiveSeconds: false,
  });
  useEffect(() => {
    if (!pubSettings?.next_poll_at) return;
    setNextPollCd(formatSmartCountdown(pubSettings.next_poll_at));
    const t = setInterval(() => {
      setNextPollCd(formatSmartCountdown(pubSettings.next_poll_at));
    }, 1000);
    return () => clearInterval(t);
  }, [pubSettings?.next_poll_at]);

  useEffect(() => {
    if (!poll?.closes_at) return;
    setCountdown(formatCountdown(poll.closes_at));
    const timer = setInterval(() => {
      setCountdown(formatCountdown(poll.closes_at));
    }, 1000);
    return () => clearInterval(timer);
  }, [poll?.closes_at]);

  const handleSelectEmployee = (id: string) => {
    setSelectedEmpId(id);
    localStorage.setItem(STORAGE_NAME_KEY, id);
  };

  const handleSelectChoice = (choice: Choice) => {
    setSelectedChoice(choice);
    localStorage.setItem(STORAGE_CHOICE_KEY, choice);
  };

  const voteMutation = useMutation({
    mutationFn: (vars: { employee_id: number; choice: Choice }) =>
      apiFetch<PollPublic>("/api/vote", {
        method: "POST",
        body: JSON.stringify(vars),
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["poll", "current"], updated);
      localStorage.setItem(STORAGE_LOCKED_POLL_KEY, String(updated.id));
      setLockedPollId(String(updated.id));
      setBurstKey((k) => k + 1);
      setToast("Vote locked in!");
      setTimeout(() => setToast(null), 2400);
    },
    onError: (err: Error) => {
      setToast(err.message);
      setTimeout(() => setToast(null), 3000);
    },
  });

  const isClosed = !poll || poll.status === "closed" || countdown.expired;
  const isLocked = Boolean(poll && lockedPollId === String(poll.id));
  const isFunFriday = Boolean(funFriday && !funFriday.is_cancelled);

  const buttonLabel = useMemo(() => {
    if (isClosed) return "POLL CLOSED";
    if (isLocked) return "LOCKED IN ✓";
    if (selectedChoice === "veg") return "LOCK IN MY VEG →";
    if (selectedChoice === "non_veg") return "LOCK IN MY NON-VEG →";
    return "LOCK IN NOT COMING →";
  }, [isClosed, isLocked, selectedChoice]);

  const handleSubmit = () => {
    if (!selectedEmpId) {
      setToast("Pick your name first!");
      setTimeout(() => setToast(null), 2200);
      return;
    }
    voteMutation.mutate({
      employee_id: Number(selectedEmpId),
      choice: selectedChoice,
    });
  };

  return (
    <div className={`min-h-screen ${isFunFriday ? "bg-blue" : "bg-ink"} text-cream`}>
      {/* FUN FRIDAY MODE (shown only on a Fun Friday) */}
      {isFunFriday && funFriday && (
        <section className="min-h-screen flex flex-col justify-between pb-8">
          <div>
            <header className="max-w-[430px] mx-auto px-4 pt-5 pb-3 flex items-center justify-between">
              <span className="font-display-upper font-extrabold text-xl tracking-tight">
                FIESTA<span className="text-lime">.</span>
              </span>
              <div className="flex items-center gap-3">
                <StickerBadge rotate="rotate-6">TODAY</StickerBadge>
                <Link
                  to="/admin"
                  className="text-sm font-medium text-cream/85 hover:text-cream underline underline-offset-4 min-h-[44px] inline-flex items-center"
                >
                  Admin
                </Link>
              </div>
            </header>

            <Ticker text="FUN FRIDAY · LAST 90 MINUTES ·" />

            <div className="max-w-[430px] mx-auto px-4 pt-5 space-y-3">
              <h1 className="font-display-upper font-extrabold text-[52px] sm:text-[60px] leading-[0.95] tracking-tight">
                FUN
                <br />
                <span className="text-lime">FRI</span>DAY
              </h1>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <Tile className="bg-lime text-ink" delay={0.05}>
                  <p className="text-[11px] font-bold uppercase tracking-wider opacity-80">
                    STARTS
                  </p>
                  <p className="font-display-upper font-extrabold text-2xl mt-1 leading-tight">
                    {formatTime12(funFriday.start_time)}
                  </p>
                </Tile>
                <Tile className="bg-ink text-cream" delay={0.1}>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-cream/70">
                    RUNS FOR
                  </p>
                  <p className="font-display-upper font-extrabold text-2xl mt-1 leading-tight">
                    90 MIN
                  </p>
                </Tile>
              </div>

              <Tile className="bg-cream text-ink" delay={0.15}>
                <p className="text-[11px] font-bold uppercase tracking-wider opacity-70">
                  ACTIVITY
                </p>
                <p className="font-display-upper font-extrabold text-xl mt-1">
                  {funFriday.activity_name || "SURPRISE SESSION"}
                </p>
                <p className="text-sm mt-1 text-ink/80">
                  {funFriday.activity_description || "90 minutes of games, laughs & team fun."}
                </p>
              </Tile>

              {funFriday.announced && funFriday.conductors.length === 2 ? (
                <div className="grid grid-cols-2 gap-3">
                  {funFriday.conductors.map((c, idx) => (
                    <Tile
                      key={c.id}
                      className={idx === 0 ? "bg-coral text-ink" : "bg-cream text-ink"}
                      delay={0.2 + idx * 0.05}
                    >
                      <div className="w-10 h-10 rounded-full bg-ink text-lime font-display-upper font-extrabold flex items-center justify-center text-base mb-4">
                        {c.name.charAt(0)}
                      </div>
                      <p className="font-display-upper font-extrabold text-base leading-tight">
                        {c.name}
                      </p>
                      <p className="text-xs font-medium mt-1 opacity-75">Conductor</p>
                    </Tile>
                  ))}
                </div>
              ) : (
                <Tile className="bg-card text-cream animate-pulse" delay={0.2}>
                  <p className="font-display-upper font-extrabold text-base text-lime">
                    HOSTS DROPPING SOON
                  </p>
                  <p className="text-xs text-cream/70 mt-1">
                    Management is locking in today&apos;s 2 conductors.
                  </p>
                </Tile>
              )}

              <div className="pt-2 space-y-2">
                <PillButton
                  fullWidth
                  onClick={() =>
                    pollSectionRef.current?.scrollIntoView({ behavior: "smooth" })
                  }
                >
                  SNACKS POLL →
                </PillButton>
                <button
                  type="button"
                  onClick={() => setShowPastFF(true)}
                  className="w-full text-center text-xs text-cream/80 hover:text-cream underline underline-offset-4 py-2 min-h-[44px]"
                >
                  Past Fun Fridays
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SNACKS POLL SECTION */}
      <div
        ref={pollSectionRef}
        className={`min-h-[100dvh] bg-ink text-cream pb-8 ${isFunFriday ? "pt-4" : ""}`}
      >
        <header className="max-w-[1100px] mx-auto px-4 pt-5 pb-3 flex items-center justify-between">
          <span className="font-display-upper font-extrabold text-xl tracking-tight">
            FIESTA<span className="text-lime">.</span>
          </span>
          <Link
            to="/admin"
            className="text-sm font-medium text-cream/85 hover:text-cream underline underline-offset-4 min-h-[44px] inline-flex items-center"
          >
            Admin
          </Link>
        </header>

        <Ticker
          text={
            !poll || isClosed
              ? poll && isClosed
                ? "POLL CLOSED · SEE YOU NEXT FRIDAY ·"
                : `NEXT POLL ${(pubSettings?.auto_create_day || "THURSDAY").toUpperCase()} ${formatTime12(
                    pubSettings?.auto_create_time || "09:00"
                  )} ·`
              : "FRIDAY SNACKS · VOTE BEFORE 1 PM ·"
          }
        />

        {!pollLoading && (!poll || isClosed) ? (
          <main className="max-w-[1100px] mx-auto px-4 pt-6 pb-[calc(env(safe-area-inset-bottom)+24px)]">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              {/* Row 1 Left (5 cols): Headline + Countdown */}
              <div className="lg:col-span-5 flex flex-col justify-between gap-3">
                <h1 className="font-display-upper font-extrabold text-[clamp(34px,9vw,48px)] leading-[0.98] tracking-tight">
                  {poll && isClosed ? "POLL'S CLOSED." : "NO SNACK POLL YET."}
                </h1>

                <Tile className="bg-cream text-ink min-h-[96px] flex flex-col justify-center" delay={0.08}>
                  <p className="text-xs font-bold uppercase opacity-75">NEXT POLL OPENS</p>
                  <div className="flex items-baseline justify-between gap-2 mt-1">
                    <p
                      aria-label={nextPollCd.aria}
                      className={`font-display-upper font-extrabold text-[clamp(28px,8vw,40px)] leading-none tabular-nums ${
                        nextPollCd.isLiveSeconds ? "text-blue" : ""
                      }`}
                    >
                      {nextPollCd.display}
                    </p>
                    <p className="text-xs font-medium opacity-70 capitalize shrink-0">
                      {(pubSettings?.auto_create_day || "Thu").slice(0, 3)},{" "}
                      {formatTime12(pubSettings?.auto_create_time || "09:00")}
                    </p>
                  </div>
                </Tile>
              </div>

              {/* Row 1 Right (7 cols): Game Hero Tile */}
              {pubSettings?.enable_snack_catch !== false && (
                <div className="lg:col-span-7">
                  <Link
                    to="/play"
                    className="block rounded-tile bg-lime text-ink p-5 min-h-[200px] h-full flex flex-col justify-between transition-transform active:scale-[0.99] focus-visible:outline-cream"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <StickerBadge rotate="-rotate-3">MINI GAME</StickerBadge>
                      <FloatingGameSprites />
                    </div>
                    <div className="pt-4">
                      <p className="font-display-upper font-extrabold text-[clamp(26px,7vw,40px)] leading-none">
                        PLAY SNACK CATCH →
                      </p>
                      <p className="text-xs lg:text-sm font-medium opacity-80 mt-2">
                        30 seconds. Beat this week&apos;s champion.
                      </p>
                    </div>
                  </Link>
                </div>
              )}

              {/* Row 2 Left (5 cols): Champion Tile (directly below game on mobile) */}
              <div className="lg:col-span-5">
                <Tile className="bg-blue text-cream h-full flex flex-col justify-between" delay={0.16}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase text-cream/80">
                      SNACK CATCH CHAMPION
                    </span>
                    <StickerBadge rotate="rotate-3">THIS WEEK</StickerBadge>
                  </div>
                  {weeklyLeaders[0] ? (
                    <div className="pt-3">
                      <p className="font-display-upper font-extrabold text-xl lg:text-2xl truncate">
                        {weeklyLeaders[0].employee_name}
                      </p>
                      <p className="font-display-upper font-extrabold text-[clamp(26px,7vw,32px)] text-lime inline-flex items-center gap-2 mt-1">
                        <Crown className="w-5 h-5" />
                        {weeklyLeaders[0].best_score} PTS
                      </p>
                    </div>
                  ) : (
                    <p className="font-display-upper font-extrabold text-sm text-cream/90 pt-3">
                      NO CHAMPION YET. BE THE FIRST.
                    </p>
                  )}
                  <Link
                    to="/play"
                    className="inline-block text-xs font-bold text-lime underline underline-offset-4 mt-3 min-h-[44px] leading-[44px]"
                  >
                    SEE LEADERBOARD →
                  </Link>
                </Tile>
              </div>

              {/* Row 2 Right (7 cols): Next Fun Friday Tile */}
              <div className="lg:col-span-7">
                {ffHistoryLoading ? (
                  <div className="h-[156px] rounded-tile bg-card animate-pulse" />
                ) : (
                  <a
                    href="#fun-friday-details"
                    onClick={(e) => {
                      e.preventDefault();
                      setShowPastFF(true);
                    }}
                    className="block rounded-tile bg-cream text-ink p-5 h-full flex flex-col justify-between transition-transform active:scale-[0.99]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase opacity-75">
                        NEXT FUN FRIDAY
                      </span>
                      {nextFunFriday && (
                        <span className="text-xs font-display-upper font-extrabold text-blue">
                          {formatFunFridayCountdown(nextFunFriday.event_date)}
                        </span>
                      )}
                    </div>

                    {nextFunFriday ? (
                      <div className="pt-2 space-y-2">
                        <p className="font-display-upper font-extrabold text-[clamp(26px,7vw,36px)] leading-none">
                          {new Date(`${nextFunFriday.event_date}T00:00:00`)
                            .toLocaleDateString("en-IN", {
                              weekday: "short",
                              day: "numeric",
                              month: "short",
                            })
                            .toUpperCase()}
                        </p>
                        {nextFunFriday.activity_name && (
                          <p className="text-sm font-medium opacity-80">
                            {nextFunFriday.activity_name}
                          </p>
                        )}
                        <div className="pt-1 flex flex-wrap items-center gap-2">
                          {nextFunFriday.announced && nextFunFriday.conductors.length === 2 ? (
                            nextFunFriday.conductors.map((c) => (
                              <span
                                key={c.id}
                                className="inline-flex items-center gap-1.5 bg-ink text-cream text-xs font-bold px-3 py-1.5 rounded-full"
                              >
                                <span className="text-lime">{c.name.charAt(0)}</span>
                                <span>{c.name}</span>
                              </span>
                            ))
                          ) : (
                            <StickerBadge rotate="-rotate-2">HOSTS DROPPING SOON</StickerBadge>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="pt-3">
                        <p className="font-display-upper font-extrabold text-lg">
                          NO FUN FRIDAY SCHEDULED YET
                        </p>
                        <p className="text-xs opacity-75 mt-1">
                          Admin will announce it here.
                        </p>
                      </div>
                    )}
                  </a>
                )}
              </div>
            </div>
          </main>
        ) : (
        <main className="max-w-[430px] mx-auto px-4 pt-5 space-y-3.5">
          <h1 className="font-display-upper font-extrabold text-[38px] leading-[1.02] tracking-tight">
            VEG <span className="text-lime">OR</span>
            <br />
            NON-VEG?
          </h1>

          {pollLoading || !poll ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="h-[262px] rounded-tile bg-card animate-pulse" />
              <div className="h-[262px] rounded-tile bg-card animate-pulse" />
            </div>
          ) : (
            <>
              {/* Two big side-by-side tiles */}
              <div className="grid grid-cols-2 gap-3">
                {/* VEG TILE */}
                <Tile
                  asButton
                  ariaPressed={selectedChoice === "veg"}
                  onClick={() => handleSelectChoice("veg")}
                  delay={0.05}
                  className={`relative bg-lime text-ink h-[262px] flex flex-col justify-between overflow-hidden p-0 ${
                    selectedChoice === "veg" ? "ring-4 ring-cream ring-inset" : ""
                  }`}
                >
                  {selectedChoice === "veg" && (
                    <div className="absolute top-3 right-2 z-10">
                      <StickerBadge rotate="-rotate-6">YOUR PICK</StickerBadge>
                    </div>
                  )}
                  <div className="h-[116px] w-full bg-ink/10 overflow-hidden">
                    {!vegImgErr && pubSettings?.veg_photo_path ? (
                      <img
                        src={pubSettings.veg_photo_path}
                        alt="Vegetarian Indian snack platter"
                        loading="lazy"
                        onError={() => setVegImgErr(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs font-bold uppercase opacity-50">
                        Veg Snack
                      </div>
                    )}
                  </div>
                  <div className="p-4 pt-2 flex flex-col justify-between flex-1">
                    <div className="flex items-center gap-2">
                      <FoodMark type="veg" size={20} />
                      <span className="font-display-upper font-extrabold text-sm">VEG</span>
                    </div>
                    <div>
                      <CountUp
                        value={poll.counts.veg}
                        className="font-display-upper font-extrabold text-[54px] leading-none block"
                      />
                      <span className="text-xs font-medium opacity-80">voted so far</span>
                    </div>
                  </div>
                </Tile>

                {/* NON-VEG TILE */}
                <Tile
                  asButton
                  ariaPressed={selectedChoice === "non_veg"}
                  onClick={() => handleSelectChoice("non_veg")}
                  delay={0.1}
                  className={`relative bg-coral text-ink h-[262px] flex flex-col justify-between overflow-hidden p-0 ${
                    selectedChoice === "non_veg" ? "ring-4 ring-cream ring-inset" : ""
                  }`}
                >
                  {selectedChoice === "non_veg" && (
                    <div className="absolute top-3 right-2 z-10">
                      <StickerBadge rotate="rotate-6">YOUR PICK</StickerBadge>
                    </div>
                  )}
                  <div className="h-[116px] w-full bg-ink/10 overflow-hidden">
                    {!nonVegImgErr && pubSettings?.non_veg_photo_path ? (
                      <img
                        src={pubSettings.non_veg_photo_path}
                        alt="Non-vegetarian chicken tikka snack"
                        loading="lazy"
                        onError={() => setNonVegImgErr(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs font-bold uppercase opacity-50">
                        Non-Veg Snack
                      </div>
                    )}
                  </div>
                  <div className="p-4 pt-2 flex flex-col justify-between flex-1">
                    <div className="flex items-center gap-2">
                      <FoodMark type="non_veg" size={20} />
                      <span className="font-display-upper font-extrabold text-sm leading-tight">
                        NON-VEG
                      </span>
                    </div>
                    <div>
                      <CountUp
                        value={poll.counts.non_veg}
                        className="font-display-upper font-extrabold text-[54px] leading-none block"
                      />
                      <span className="text-xs font-medium opacity-80">voted so far</span>
                    </div>
                  </div>
                </Tile>
              </div>

              {/* Second row: Not coming today */}
              <div>
                <Tile
                  asButton
                  ariaPressed={selectedChoice === "not_coming"}
                  onClick={() => !isLocked && handleSelectChoice("not_coming")}
                  delay={0.2}
                  className={`w-full bg-card text-cream flex items-center justify-between ${
                    selectedChoice === "not_coming" ? "ring-4 ring-cream ring-inset" : ""
                  }`}
                >
                  <span className="font-bold text-sm">Not coming today</span>
                  <span className="text-xs text-cream/60">
                    {poll.counts.not_coming} skipping
                  </span>
                </Tile>
              </div>

              {/* Name dropdown */}
              <div className="pt-1">
                <label
                  htmlFor="engineer-select"
                  className="block font-display-upper font-semibold text-[11px] tracking-wider text-cream/80 mb-2"
                >
                  YOUR NAME
                </label>
                <select
                  id="engineer-select"
                  value={selectedEmpId}
                  onChange={(e) => handleSelectEmployee(e.target.value)}
                  className="w-full bg-ink text-cream border-2 border-cream rounded-full px-5 py-3.5 min-h-[48px] font-medium text-base appearance-none cursor-pointer"
                >
                  <option value="">Select your name...</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Submit button + micro confetti burst */}
              <div className="relative pt-2">
                <AnimatePresence>
                  {burstKey > 0 && (
                    <motion.div
                      key={burstKey}
                      initial={{ opacity: 1, scale: 0.6 }}
                      animate={{ opacity: 0, scale: 1.5 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.7 }}
                      className="pointer-events-none absolute inset-0 flex items-center justify-center"
                      aria-hidden="true"
                    >
                      <div className="w-24 h-24 rounded-full border-4 border-lime/80" />
                    </motion.div>
                  )}
                </AnimatePresence>

                <PillButton
                  fullWidth
                  disabled={isClosed || isLocked || voteMutation.isPending}
                  onClick={handleSubmit}
                >
                  {voteMutation.isPending ? "SAVING..." : buttonLabel}
                </PillButton>
              </div>
            </>
          )}

          {toast && (
            <div
              role="status"
              className="fixed bottom-5 left-1/2 -translate-x-1/2 bg-cream text-ink font-display-upper font-bold text-xs px-4 py-2.5 rounded-full border-2 border-ink shadow-[3px_3px_0_#0E0E10] z-50"
            >
              {toast}
            </div>
          )}
        </main>
        )}
      </div>

      {/* Past Fun Fridays Modal */}
      {showPastFF && (
        <div className="fixed inset-0 bg-ink/90 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-card text-cream rounded-tile w-full max-w-[430px] p-5 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display-upper font-extrabold text-lg">PAST FUN FRIDAYS</h2>
              <button
                type="button"
                onClick={() => setShowPastFF(false)}
                className="text-sm font-bold text-lime min-h-[44px] px-2"
              >
                Close
              </button>
            </div>
            <div className="space-y-2.5">
              {ffHistory.map((ff) => (
                <div key={ff.id} className="bg-ink rounded-2xl p-3.5">
                  <p className="text-xs text-lime font-bold">{ff.event_date}</p>
                  <p className="font-display-upper font-bold text-sm mt-0.5">
                    {ff.activity_name || "Fun Friday"}
                  </p>
                  <p className="text-xs text-cream/75 mt-1">
                    Conductors:{" "}
                    {ff.conductors.length > 0
                      ? ff.conductors.map((c) => c.name).join(" & ")
                      : "TBD"}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
