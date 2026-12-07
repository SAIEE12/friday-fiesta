import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Crown } from "lucide-react";
import { motion } from "framer-motion";
import {
  apiFetch,
  EmployeePublic,
  GameScoreResult,
  LeaderboardEntry,
} from "../lib/api";
import { Tile } from "../components/ui/Tile";
import { StickerBadge } from "../components/ui/StickerBadge";
import { PillButton } from "../components/ui/PillButton";
import { NamePicker } from "../components/ui/NamePicker";
import { GameStats, ROUND_SECONDS, SnackCatchEngine } from "../game/engine";
import { GameHud } from "../game/GameHud";
import { createSpriteCache, ITEM_META, ItemKind } from "../game/sprites";
import { formatName } from "../lib/formatName";

const STORAGE_NAME_KEY = "fiesta_selected_employee_id";
const STORAGE_MUTE_KEY = "fiesta_game_muted";

function SpriteThumb({ kind }: { kind: ItemKind }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cache = createSpriteCache(dpr);
    c.width = 36 * dpr;
    c.height = 36 * dpr;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(cache[kind], 0, 0, 36 * dpr, 36 * dpr);
  }, [kind]);
  return <canvas ref={ref} className="w-9 h-9 shrink-0" />;
}

export default function SnackCatchPage() {
  const queryClient = useQueryClient();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<SnackCatchEngine | null>(null);

  const [selectedEmpId, setSelectedEmpId] = useState<string>(
    () => localStorage.getItem(STORAGE_NAME_KEY) || ""
  );
  const [muted, setMuted] = useState<boolean>(
    () => localStorage.getItem(STORAGE_MUTE_KEY) !== "false"
  );
  const [phase, setPhase] = useState<"ready" | "countdown" | "playing" | "ended">("ready");
  const [countdownNum, setCountdownNum] = useState(3);
  const [stats, setStats] = useState<GameStats>({
    score: 0,
    timeLeft: ROUND_SECONDS,
    streak: 0,
    comboActive: false,
    bestCombo: 0,
    catches: 0,
    misses: 0,
    badFlash: false,
    goldenFlash: false,
  });
  const [shake, setShake] = useState(false);
  const [result, setResult] = useState<GameScoreResult | null>(null);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [scope, setScope] = useState<"week" | "all">("week");

  const [changingName, setChangingName] = useState(false);

  const { data: gameConfig } = useQuery<{ enable_snack_catch: boolean }>({
    queryKey: ["game", "config"],
    queryFn: () => apiFetch("/api/game/config"),
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });

  const { data: employees = [] } = useQuery<EmployeePublic[]>({
    queryKey: ["employees", "public"],
    queryFn: () => apiFetch("/api/employees"),
  });

  const { data: weeklyBoard = [] } = useQuery<LeaderboardEntry[]>({
    queryKey: ["game", "leaderboard", "week"],
    queryFn: () => apiFetch("/api/game/leaderboard?scope=week"),
  });

  const { data: allTimeBoard = [] } = useQuery<LeaderboardEntry[]>({
    queryKey: ["game", "leaderboard", "all"],
    queryFn: () => apiFetch("/api/game/leaderboard?scope=all"),
  });

  const leaderboard = scope === "week" ? weeklyBoard : allTimeBoard;
  const selectedEmployee = employees.find((e) => String(e.id) === selectedEmpId);
  const myWeekEntry = weeklyBoard.find((e) => String(e.employee_id) === selectedEmpId);
  const myAllEntry = allTimeBoard.find((e) => String(e.employee_id) === selectedEmpId);
  const personalBest = myWeekEntry?.best_score ?? 0;

  const handleSelectEmployee = (id: string) => {
    setSelectedEmpId(id);
    localStorage.setItem(STORAGE_NAME_KEY, id);
    setChangingName(false);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    localStorage.setItem(STORAGE_MUTE_KEY, String(next));
    engineRef.current?.setMuted(next);
  };

  const submitScore = async (finalStats: GameStats) => {
    if (!selectedEmpId) return;
    setSaveStatus("saving");
    try {
      const res = await apiFetch<GameScoreResult>("/api/game/score", {
        method: "POST",
        body: JSON.stringify({
          employee_id: Number(selectedEmpId),
          score: finalStats.score,
          duration_sec: ROUND_SECONDS,
          catches: finalStats.catches,
        }),
      });
      setResult(res);
      setSaveStatus("saved");
      queryClient.invalidateQueries({ queryKey: ["game", "leaderboard"] });
    } catch {
      setSaveStatus("error");
    }
  };

  // Initialize engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const engine = new SnackCatchEngine(
      canvas,
      {
        onStats: (s) => setStats(s),
        onShake: () => {
          if (prefersReduced) return;
          setShake(true);
          setTimeout(() => setShake(false), 200);
        },
        onEnd: (finalStats) => {
          setStats(finalStats);
          setPhase("ended");
          submitScore(finalStats);
        },
      },
      muted
    );
    engineRef.current = engine;

    const ro = new ResizeObserver(() => engine.resize());
    ro.observe(canvas);
    const onResize = () => engine.resize();
    window.addEventListener("resize", onResize);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") engine.setKey("left", true);
      if (e.key === "ArrowRight") engine.setKey("right", true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") engine.setKey("left", false);
      if (e.key === "ArrowRight") engine.setKey("right", false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    return () => {
      engine.stop();
      ro.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  // Auto-pause on tab hide
  useEffect(() => {
    const onVis = () => {
      if (document.hidden && phase === "playing") {
        engineRef.current?.setPaused(true);
      } else if (!document.hidden && phase === "playing") {
        engineRef.current?.setPaused(false);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [phase]);

  const beginCountdown = () => {
    if (!selectedEmpId) return;
    setResult(null);
    setSaveStatus("idle");
    setPhase("countdown");
    setCountdownNum(3);
    let n = 3;
    const t = setInterval(() => {
      n -= 1;
      if (n > 0) {
        setCountdownNum(n);
      } else {
        clearInterval(t);
        setPhase("playing");
        engineRef.current?.resize();
        engineRef.current?.start();
      }
    }, 650);
  };

  return (
    <div
      className={`min-h-[100dvh] bg-ink text-cream ${
        phase === "playing" ? "overflow-hidden h-[100dvh]" : "pb-10"
      }`}
    >
      <header className="max-w-[1100px] mx-auto px-4 pt-4 pb-2 flex items-center justify-between">
        <Link to="/" className="font-display-upper font-extrabold text-xl tracking-tight">
          FIESTA<span className="text-lime">.</span>
        </Link>
        <Link to="/" className="text-sm font-medium text-cream/85 hover:text-cream underline">
          Back to Poll
        </Link>
      </header>

      <main className="max-w-[1100px] mx-auto px-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Portrait Playfield (420px on desktop) */}
        <div className="lg:col-span-5 flex flex-col items-center">
          <div className="w-full max-w-[420px] space-y-2.5">
            <GameHud
              score={stats.score}
              timeLeft={stats.timeLeft}
              personalBest={personalBest}
              comboActive={stats.comboActive}
              badFlash={stats.badFlash}
              muted={muted}
              onToggleMute={toggleMute}
            />

            <div
              className={`relative w-full h-[68dvh] lg:h-[520px] rounded-tile border-2 border-cream/12 ring-1 ring-inset ring-ink overflow-hidden bg-ink ${
                shake ? "animate-shake" : ""
              }`}
            >
              <canvas
                ref={canvasRef}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  engineRef.current?.snapToPointerX(e.clientX);
                }}
                onPointerMove={(e) => {
                  if (e.buttons > 0 || e.pointerType === "mouse") {
                    engineRef.current?.setPointerX(e.clientX);
                  }
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                }}
                onPointerCancel={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                }}
                className="w-full h-full block touch-none select-none cursor-crosshair"
              />

              {/* Pre-game overlay */}
              {phase === "ready" && (
                <div className="absolute inset-0 bg-ink/90 flex flex-col items-center justify-center p-6 text-center space-y-4">
                  {gameConfig && !gameConfig.enable_snack_catch ? (
                    <>
                      <StickerBadge rotate="-rotate-3">OFFLINE</StickerBadge>
                      <h1 className="font-display-upper font-extrabold text-2xl leading-tight text-lime">
                        THE GAME IS TAKING A BREAK
                      </h1>
                      <Link to="/">
                        <PillButton variant="cream">BACK TO POLL</PillButton>
                      </Link>
                    </>
                  ) : (
                    <>
                      <StickerBadge rotate="-rotate-3">30 SEC ROUND</StickerBadge>
                      <h1 className="font-display-upper font-extrabold text-3xl leading-none">
                        SNACK <span className="text-lime">CATCH</span>
                      </h1>
                      <p className="text-xs text-cream/75">
                        Catch the food, dodge the burnt stuff
                      </p>

                      {!selectedEmployee || changingName ? (
                        <div className="w-full max-w-[280px] space-y-3">
                          <p className="font-display-upper font-bold text-xs text-lime">
                            WHO&apos;S PLAYING?
                          </p>
                          <NamePicker
                            employees={employees}
                            value={selectedEmpId}
                            onChange={handleSelectEmployee}
                          />
                          <PillButton
                            fullWidth
                            disabled={!selectedEmpId}
                            onClick={beginCountdown}
                            className="h-14"
                          >
                            START →
                          </PillButton>
                        </div>
                      ) : (
                        <div className="w-full max-w-[280px] space-y-3">
                          <div className="flex items-center justify-center gap-2">
                            <span className="font-display-upper font-bold text-xs text-cream/90 truncate">
                              PLAYING AS {formatName(selectedEmployee.name)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setChangingName(true)}
                              className="text-xs font-bold text-lime underline underline-offset-4 min-h-[44px] px-2"
                            >
                              Change
                            </button>
                          </div>
                          <PillButton fullWidth onClick={beginCountdown} className="h-14">
                            START →
                          </PillButton>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* 3-2-1 Countdown */}
              {phase === "countdown" && (
                <div className="absolute inset-0 bg-ink/80 flex items-center justify-center">
                  <motion.span
                    key={countdownNum}
                    initial={{ scale: 0.5, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.25 }}
                    className="font-display-upper font-extrabold text-[96px] text-lime leading-none"
                  >
                    {countdownNum}
                  </motion.span>
                </div>
              )}

              {/* End Screen */}
              {phase === "ended" && (
                <motion.div
                  initial={{ y: 40, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  className="absolute inset-0 bg-ink/95 p-4 flex flex-col justify-between overflow-y-auto"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      {result?.is_personal_best ? (
                        <StickerBadge rotate="-rotate-3">NEW PERSONAL BEST</StickerBadge>
                      ) : (
                        <span className="text-xs font-bold uppercase text-cream/60">
                          ROUND COMPLETE
                        </span>
                      )}
                      <span className="text-xs font-bold text-lime">
                        {saveStatus === "saving"
                          ? "SAVING..."
                          : saveStatus === "saved"
                          ? "SAVED ✓"
                          : saveStatus === "error"
                          ? "SAVE FAILED"
                          : ""}
                      </span>
                    </div>

                    <Tile className="bg-lime text-ink text-center py-4">
                      <p className="text-[11px] font-bold uppercase opacity-75">FINAL SCORE</p>
                      <p className="font-display-upper font-extrabold text-[72px] leading-none">
                        {stats.score}
                      </p>
                    </Tile>

                    <div className="grid grid-cols-2 gap-2.5">
                      <Tile className="bg-cream text-ink text-center py-3">
                        <p className="text-[10px] font-bold uppercase opacity-70">WEEKLY RANK</p>
                        <p className="font-display-upper font-extrabold text-2xl mt-0.5">
                          {result?.rank ? `#${result.rank}` : "—"}
                        </p>
                      </Tile>
                      <Tile className="bg-card text-cream text-center py-3">
                        <p className="text-[10px] font-bold uppercase text-cream/60">
                          CATCH / MISS / COMBO
                        </p>
                        <p className="font-display-upper font-extrabold text-lg mt-0.5">
                          {stats.catches} / {stats.misses} / {stats.bestCombo}
                        </p>
                      </Tile>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-3">
                    <PillButton onClick={beginCountdown}>PLAY AGAIN</PillButton>
                    <Link to="/" className="block">
                      <PillButton variant="dark" fullWidth>
                        BACK TO HOME
                      </PillButton>
                    </Link>
                  </div>
                </motion.div>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Your Stats + Merged Leaderboard + How to Play */}
        <div className="lg:col-span-7 space-y-4">
          {selectedEmployee && (
            <Tile className="bg-cream text-ink">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase opacity-75">YOUR STATS</span>
                <span className="font-display-upper font-extrabold text-xs text-blue">
                  {myWeekEntry ? `#${myWeekEntry.rank} THIS WEEK` : "UNRANKED"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase opacity-70">THIS WEEK BEST</p>
                  <p className="font-display-upper font-extrabold text-3xl leading-none mt-1">
                    {myWeekEntry?.best_score ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase opacity-70">ALL-TIME BEST</p>
                  <p className="font-display-upper font-extrabold text-3xl leading-none mt-1">
                    {myAllEntry?.best_score ?? 0}
                  </p>
                </div>
              </div>
            </Tile>
          )}

          <Tile className="bg-card text-cream space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display-upper font-extrabold text-base">LEADERBOARD</h2>
              <div className="flex gap-1.5">
                {(["week", "all"] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setScope(s)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold min-h-[36px] ${
                      scope === s ? "bg-lime text-ink" : "bg-ink text-cream/75"
                    }`}
                  >
                    {s === "week" ? "This week" : "All-time"}
                  </button>
                ))}
              </div>
            </div>
            {leaderboard.length === 0 ? (
              <p className="text-xs font-bold text-cream/70 py-4 text-center">
                NO SCORES YET. BE THE FIRST.
              </p>
            ) : (
              <div className="space-y-1.5 text-sm max-h-[260px] overflow-y-auto pr-1">
                {leaderboard.map((entry) => {
                  const isChamp = entry.rank === 1;
                  return (
                    <div
                      key={entry.employee_id}
                      className={`rounded-2xl px-3.5 py-2.5 flex items-center justify-between ${
                        isChamp ? "bg-blue text-cream" : "bg-ink text-cream"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-display-upper font-bold text-xs text-lime w-5 shrink-0">
                          #{entry.rank}
                        </span>
                        {isChamp && <Crown className="w-4 h-4 text-lime shrink-0" />}
                        <span className="font-bold truncate">{formatName(entry.employee_name)}</span>
                        {isChamp && (
                          <StickerBadge rotate="-rotate-2" className="ml-1">
                            CHAMPION
                          </StickerBadge>
                        )}
                      </div>
                      <span className="font-display-upper font-extrabold text-sm shrink-0">
                        {entry.best_score}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Tile>

          <Tile className="bg-card text-cream space-y-3">
            <h2 className="font-display-upper font-extrabold text-base">HOW TO PLAY</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(Object.keys(ITEM_META) as ItemKind[]).map((k) => {
                const m = ITEM_META[k];
                return (
                  <div
                    key={k}
                    className="bg-ink rounded-2xl p-2.5 flex items-center gap-2"
                  >
                    <SpriteThumb kind={k} />
                    <div>
                      <p className="text-xs font-bold leading-tight">{m.label}</p>
                      <p
                        className={`text-xs font-display-upper font-extrabold ${
                          m.isBad ? "text-coral" : "text-lime"
                        }`}
                      >
                        {m.points > 0 ? `+${m.points}` : m.points}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </Tile>
        </div>
      </main>
    </div>
  );
}
