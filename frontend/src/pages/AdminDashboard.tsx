import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import {
  apiFetch,
  Choice,
  EmployeeAdmin,
  FunFriday,
  LeaderboardEntry,
  NotificationItem,
  PollDetails,
  PollPublic,
} from "../lib/api";
import { Tile } from "../components/ui/Tile";
import { StickerBadge } from "../components/ui/StickerBadge";
import { PillButton } from "../components/ui/PillButton";
import { FoodMark } from "../components/ui/FoodMark";
import { CountUp } from "../components/ui/CountUp";
import { AdminLayout, AdminTabId } from "../components/AdminLayout";
import { ShareModal } from "../components/ShareModal";

const TAB_TITLES: Record<AdminTabId, string> = {
  dashboard: "SNACK COUNT",
  poll: "POLL",
  employees: "EMPLOYEES",
  funfriday: "FUN FRIDAY",
  share: "SHARE & QR",
  notifications: "NOTIFICATIONS",
  game: "GAME",
  settings: "SETTINGS",
};

export function AdminDashboard({ onLogout }: { onLogout: () => void }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<AdminTabId>("dashboard");
  const [toast, setToast] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [conflictPollId, setConflictPollId] = useState<number | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const { data: currentPoll } = useQuery<PollPublic | null>({
    queryKey: ["poll", "current"],
    queryFn: () => apiFetch("/api/poll/current"),
  });

  const { data: pollDetails } = useQuery<PollDetails>({
    queryKey: ["admin", "poll", currentPoll?.id, "details"],
    queryFn: () => apiFetch(`/api/admin/poll/${currentPoll!.id}/details`),
    enabled: Boolean(currentPoll?.id),
    refetchInterval: 10000,
  });

  const { data: employees = [] } = useQuery<EmployeeAdmin[]>({
    queryKey: ["admin", "employees"],
    queryFn: () => apiFetch("/api/admin/employees"),
  });

  const { data: funFridays = [] } = useQuery<FunFriday[]>({
    queryKey: ["admin", "funfriday"],
    queryFn: () => apiFetch("/api/admin/funfriday"),
  });

  const { data: adminSettings } = useQuery<Record<string, string>>({
    queryKey: ["admin", "settings"],
    queryFn: () => apiFetch("/api/admin/settings"),
  });

  const { data: notifications = [] } = useQuery<NotificationItem[]>({
    queryKey: ["admin", "notifications"],
    queryFn: () => apiFetch("/api/admin/notifications"),
  });

  const { data: pollHistory = [] } = useQuery<PollPublic[]>({
    queryKey: ["admin", "polls"],
    queryFn: () => apiFetch("/api/admin/polls"),
  });

  const { data: weeklyLeaders = [] } = useQuery<LeaderboardEntry[]>({
    queryKey: ["game", "leaderboard", "week"],
    queryFn: () => apiFetch("/api/game/leaderboard?scope=week"),
  });

  const { data: gameSettings } = useQuery<Record<string, string>>({
    queryKey: ["admin", "game", "settings"],
    queryFn: () => apiFetch("/api/admin/game/settings"),
    enabled: tab === "game",
  });

  const { data: gameScores = [] } = useQuery<
    { id: number; employee_name: string; score: number; round_seconds: number; played_at: string }[]
  >({
    queryKey: ["admin", "game", "scores"],
    queryFn: () => apiFetch("/api/admin/game/scores"),
    enabled: tab === "game",
  });

  const [snacksAudience, setSnacksAudience] = useState("voted");
  const [customNotifTitle, setCustomNotifTitle] = useState("");
  const [customNotifBody, setCustomNotifBody] = useState("");

  const { data: notifyStats } = useQuery<{
    active_phones: number;
    subscribed_employees: number;
    total_employees: number;
    unsubscribed_employees: { id: number; name: string }[];
  }>({
    queryKey: ["admin", "notify", "stats"],
    queryFn: () => apiFetch("/api/admin/notify/stats"),
    enabled: tab === "notifications" || tab === "dashboard",
  });

  const { data: notifyHistory = [] } = useQuery<
    { id: number; kind: string; title: string; body: string; audience: string; sent_count: number; failed_count: number; created_at: string }[]
  >({
    queryKey: ["admin", "notify", "history"],
    queryFn: () => apiFetch("/api/admin/notify/history"),
    enabled: tab === "notifications",
  });

  const sendNotify = useMutation({
    mutationFn: (vars: { kind: string; audience: string; title?: string; body?: string }) =>
      apiFetch<{ sent_count: number; failed_count: number }>("/api/admin/notify", {
        method: "POST",
        body: JSON.stringify(vars),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["admin", "notify"] });
      notify(`Sent to ${res.sent_count}, failed ${res.failed_count}`);
    },
    onError: (e: Error) => notify(e.message),
  });

  const { data: gameChampions = [] } = useQuery<
    { id: number; week_start: string; employee_name: string; score: number }[]
  >({
    queryKey: ["admin", "game", "champions"],
    queryFn: () => apiFetch("/api/admin/game/champions"),
    enabled: tab === "game",
  });

  const [gameDraft, setGameDraft] = useState<Record<string, string>>({});
  const saveGameSettings = useMutation({
    mutationFn: () =>
      apiFetch("/api/admin/game/settings", {
        method: "PUT",
        body: JSON.stringify(gameDraft),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "game", "settings"] });
      notify("Game settings saved");
    },
    onError: (e: Error) => notify(e.message),
  });

  // Esc + scroll lock for conflict modal
  useEffect(() => {
    if (conflictPollId === null) return;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConflictPollId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [conflictPollId]);

  // Override vote
  const overrideVote = useMutation({
    mutationFn: (vars: { poll_id: number; employee_id: number; choice: Choice }) =>
      apiFetch("/api/admin/vote", { method: "PUT", body: JSON.stringify(vars) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["poll", "current"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "poll"] });
      notify("Vote updated");
    },
  });

  // Random pick 2
  const [rollingNames, setRollingNames] = useState<string[] | null>(null);
  const randomPickMutation = useMutation({
    mutationFn: (ffId: number) =>
      apiFetch<{ id: number; name: string }[]>("/api/admin/funfriday/random-pick", {
        method: "POST",
        body: JSON.stringify({ fun_friday_id: ffId }),
      }),
    onSuccess: (picked) => {
      // Slot-machine roll effect
      const pool = employees.map((e) => e.name);
      let step = 0;
      const interval = setInterval(() => {
        step++;
        if (step < 10 && pool.length >= 2) {
          setRollingNames([
            pool[Math.floor(Math.random() * pool.length)],
            pool[Math.floor(Math.random() * pool.length)],
          ]);
        } else {
          clearInterval(interval);
          setRollingNames(null);
          queryClient.invalidateQueries({ queryKey: ["admin", "funfriday"] });
          notify(`Picked: ${picked.map((p) => p.name).join(" & ")}`);
        }
      }, 70);
    },
    onError: (e: Error) => notify(e.message),
  });

  const latestFF = funFridays[0];
  const appUrl = adminSettings?.public_app_url || "";
  const placeholderUrl = adminSettings?.message_link_text?.trim() || "";
  const displayLink = placeholderUrl || appUrl;
  const isLocalhostUrl =
    !appUrl || appUrl.includes("localhost") || appUrl.includes("127.0.0.1");
  const todayIst = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const whenPhrase = currentPoll?.poll_date
    ? currentPoll.poll_date === todayIst
      ? "today"
      : `on *${new Date(`${currentPoll.poll_date}T00:00:00`).toLocaleDateString("en-IN", {
          weekday: "short",
          day: "numeric",
          month: "short",
        })}*`
    : "today";
  const ctaLine = placeholderUrl ? "Scan the QR to vote:" : "Vote here:";
  const defaultShareMessage = `*Friday Fiesta* 🍽️\nSnacks poll is open. Veg or non-veg?\nVote before *1:00 PM* ${whenPhrase}.\n\n${ctaLine}\n${displayLink}`;

  const handleCopyCaterer = async () => {
    if (!pollDetails?.caterer_summary) return;
    await navigator.clipboard.writeText(pollDetails.caterer_summary);
    notify("Copied caterer summary!");
  };

  // Employee form state
  const [newEmpName, setNewEmpName] = useState("");
  const [newEmpPhone, setNewEmpPhone] = useState("");
  const [newEmpRole, setNewEmpRole] = useState<"engineer" | "management" | "others">("engineer");
  const [csvPaste, setCsvPaste] = useState("");
  const [editingEmp, setEditingEmp] = useState<EmployeeAdmin | null>(null);
  const [editEmpName, setEditEmpName] = useState("");
  const [editEmpPhone, setEditEmpPhone] = useState("");
  const [editEmpRole, setEditEmpRole] = useState<"engineer" | "management" | "others">("engineer");
  const [empPage, setEmpPage] = useState(1);
  const EMP_PAGE_SIZE = 10;

  const addEmployee = useMutation({
    mutationFn: () =>
      apiFetch("/api/admin/employees", {
        method: "POST",
        body: JSON.stringify({
          name: newEmpName,
          phone: newEmpPhone || null,
          role: newEmpRole,
        }),
      }),
    onSuccess: () => {
      setNewEmpName("");
      setNewEmpPhone("");
      setNewEmpRole("engineer");
      queryClient.invalidateQueries({ queryKey: ["admin", "employees"] });
      notify("Employee added");
    },
    onError: (e: Error) => notify(e.message),
  });

  const deleteEmployee = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/admin/employees/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "employees"] });
      notify("Engineer removed");
    },
  });

  const updateEmployee = useMutation({
    mutationFn: (vars: {
      id: number;
      name: string;
      phone: string | null;
      role: "engineer" | "management" | "others";
    }) =>
      apiFetch(`/api/admin/employees/${vars.id}`, {
        method: "PUT",
        body: JSON.stringify({ name: vars.name, phone: vars.phone, role: vars.role }),
      }),
    onSuccess: () => {
      setEditingEmp(null);
      queryClient.invalidateQueries({ queryKey: ["admin", "employees"] });
      notify("Engineer updated");
    },
    onError: (e: Error) => notify(e.message),
  });

  const importCsv = useMutation({
    mutationFn: () =>
      apiFetch<{ added: number }>("/api/admin/employees/import", {
        method: "POST",
        body: JSON.stringify({ csv_text: csvPaste }),
      }),
    onSuccess: (res) => {
      setCsvPaste("");
      queryClient.invalidateQueries({ queryKey: ["admin", "employees"] });
      notify(`Imported ${res.added} engineers`);
    },
  });

  // Poll management
  const [pollName, setPollName] = useState("Friday Snacks Poll");
  const [pollOptions, setPollOptions] = useState<string[]>(["veg", "non_veg", "not_coming"]);
  const [pollDateInput, setPollDateInput] = useState(() => {
    const d = new Date();
    const diff = (5 - d.getDay() + 7) % 7;
    d.setDate(d.getDate() + diff);
    return d.toISOString().slice(0, 10);
  });
  const [pollCloseInput, setPollCloseInput] = useState("");
  const [pollRepeat, setPollRepeat] = useState<"once" | "weekly" | "custom">("once");
  const [customRepeatDay, setCustomRepeatDay] = useState("thursday");
  const [customRepeatTime, setCustomRepeatTime] = useState("09:00");

  const createPoll = useMutation({
    mutationFn: async () => {
      if (pollRepeat === "weekly") {
        await apiFetch("/api/admin/settings", {
          method: "PUT",
          body: JSON.stringify({ auto_create_day: "thursday", auto_create_time: "09:00" }),
        });
      } else if (pollRepeat === "custom") {
        await apiFetch("/api/admin/settings", {
          method: "PUT",
          body: JSON.stringify({
            auto_create_day: customRepeatDay,
            auto_create_time: customRepeatTime,
          }),
        });
      }
      return apiFetch("/api/admin/poll", {
        method: "POST",
        body: JSON.stringify({
          ...(pollDateInput ? { poll_date: pollDateInput } : {}),
          ...(pollCloseInput ? { closes_at: new Date(pollCloseInput).toISOString() } : {}),
        }),
      });
    },
    onSuccess: () => {
      setConflictPollId(null);
      queryClient.invalidateQueries({ queryKey: ["poll"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "polls"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
      notify(
        pollRepeat === "once"
          ? "Poll created / opened"
          : `Poll created & repeat (${pollRepeat}) saved`
      );
    },
    onError: (e: Error) => {
      if (e.message.startsWith("POLL_EXISTS:")) {
        const id = Number(e.message.split(":")[1]);
        setConflictPollId(id);
      } else {
        notify(e.message);
      }
    },
  });

  const startFreshPoll = useMutation({
    mutationFn: (oldPollId: number) =>
      apiFetch(`/api/admin/poll/${oldPollId}/start-fresh`, {
        method: "POST",
        body: JSON.stringify({
          ...(pollDateInput ? { poll_date: pollDateInput } : {}),
          ...(pollCloseInput ? { closes_at: new Date(pollCloseInput).toISOString() } : {}),
        }),
      }),
    onSuccess: () => {
      setConflictPollId(null);
      queryClient.invalidateQueries({ queryKey: ["poll"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "polls"] });
      notify("Archived old poll & started fresh at 0 votes");
    },
    onError: (e: Error) => notify(e.message),
  });

  const togglePollStatus = useMutation({
    mutationFn: (vars: { id: number; status: "open" | "closed" }) =>
      apiFetch(`/api/admin/poll/${vars.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: vars.status }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["poll", "current"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "poll"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "polls"] });
      notify("Poll status updated");
    },
  });

  // Fun Friday form
  const [ffDate, setFfDate] = useState(latestFF?.event_date || "");
  const [ffActivity, setFfActivity] = useState(latestFF?.activity_name || "");
  const [ffDesc, setFfDesc] = useState(latestFF?.activity_description || "");
  const [ffTime, setFfTime] = useState(latestFF?.start_time || "16:00");
  const [ffConductors, setFfConductors] = useState<number[]>([]);

  const saveFunFriday = useMutation({
    mutationFn: () =>
      apiFetch("/api/admin/funfriday", {
        method: "POST",
        body: JSON.stringify({
          event_date: ffDate || latestFF?.event_date,
          activity_name: ffActivity,
          activity_description: ffDesc,
          start_time: ffTime,
          conductor_ids: ffConductors,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "funfriday"] });
      notify("Fun Friday saved");
    },
    onError: (e: Error) => notify(e.message),
  });

  const announceFunFriday = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/funfriday/${id}/announce`, { method: "POST" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "funfriday"] });
      queryClient.invalidateQueries({ queryKey: ["funfriday"] });
      notify("Fun Friday announced to users!");
    },
    onError: (e: Error) => notify(e.message),
  });

  // Settings form
  const [settingsDraft, setSettingsDraft] = useState<Record<string, string>>({});
  const [newPin, setNewPin] = useState("");
  const saveSettings = useMutation({
    mutationFn: () =>
      apiFetch("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({
          ...settingsDraft,
          ...(newPin.length >= 4 ? { new_admin_pin: newPin } : {}),
        }),
      }),
    onSuccess: () => {
      setNewPin("");
      queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
      notify("Settings saved");
    },
  });

  const handlePhotoUpload = async (kind: "veg" | "non_veg", file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/admin/settings/photo?kind=${kind}`, {
      method: "POST",
      credentials: "include",
      body: fd,
    });
    if (res.ok) {
      queryClient.invalidateQueries({ queryKey: ["settings", "public"] });
      notify(`Updated ${kind} photo`);
    } else {
      notify("Photo upload failed");
    }
  };

  return (
    <AdminLayout tab={tab} onSelectTab={setTab} onLogout={onLogout}>
        {/* Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="font-display-upper font-extrabold text-[32px] md:text-[40px] leading-none">
              {TAB_TITLES[tab]}
            </h1>
          </div>
          <StickerBadge rotate="rotate-2">
            {currentPoll?.status === "open" ? "POLL OPEN" : "CLOSED"}
          </StickerBadge>
        </div>

        {/* TAB: DASHBOARD */}
        {tab === "dashboard" && (
          <div className="space-y-4">
            {/* 4 Count Tiles */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Tile className="bg-lime text-ink">
                <div className="flex items-center gap-2">
                  <FoodMark type="veg" size={18} />
                  <span className="font-display-upper font-extrabold text-xs">VEG</span>
                </div>
                <CountUp
                  value={currentPoll?.counts.veg ?? 0}
                  className="font-display-upper font-extrabold text-[54px] md:text-[72px] leading-none mt-3 block"
                />
              </Tile>

              <Tile className="bg-coral text-ink">
                <div className="flex items-center gap-2">
                  <FoodMark type="non_veg" size={18} />
                  <span className="font-display-upper font-extrabold text-xs">NON-VEG</span>
                </div>
                <CountUp
                  value={currentPoll?.counts.non_veg ?? 0}
                  className="font-display-upper font-extrabold text-[54px] md:text-[72px] leading-none mt-3 block"
                />
              </Tile>

              <Tile className="bg-cream text-ink">
                <span className="font-display-upper font-extrabold text-xs">NOT COMING</span>
                <CountUp
                  value={currentPoll?.counts.not_coming ?? 0}
                  className="font-display-upper font-extrabold text-[54px] md:text-[72px] leading-none mt-3 block"
                />
              </Tile>

              <Tile className="bg-card text-cream">
                <span className="font-display-upper font-extrabold text-xs text-cream/80">
                  NOT VOTED
                </span>
                <CountUp
                  value={currentPoll?.counts.not_voted ?? 0}
                  className="font-display-upper font-extrabold text-[54px] md:text-[72px] leading-none mt-3 block"
                />
              </Tile>
            </div>

            {/* Bento Grid: Share & QR + Fun Friday + Reminders */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Tile className="bg-cream text-ink text-center">
                  <h2 className="font-display-upper font-extrabold text-base mb-3">SHARE &amp; QR</h2>
                  {isLocalhostUrl && (
                    <div className="bg-coral text-ink text-xs font-bold rounded-2xl p-2.5 mb-3 text-left">
                      Set the public URL to this machine&apos;s network address, or phones can&apos;t open the QR code.
                    </div>
                  )}
                  <img
                    src="/api/admin/qr"
                    alt="Poll QR Code"
                    className="w-36 h-36 mx-auto rounded-xl mb-3"
                  />
                  <PillButton fullWidth onClick={() => setShareOpen(true)} className="text-xs py-2.5">
                    WHATSAPP GROUP
                  </PillButton>
                </Tile>

                <Tile className="bg-blue text-cream">
                  <h2 className="font-display-upper font-extrabold text-base">FUN FRIDAY</h2>
                  <p className="text-xs text-cream/85 mt-1 mb-3">
                    {rollingNames
                      ? `Rolling: ${rollingNames.join(" & ")}`
                      : latestFF?.conductors.length
                      ? `Hosts: ${latestFF.conductors.map((c) => c.name).join(" & ")}`
                      : "Auto: last Friday. Festival? Set any date."}
                  </p>
                  {latestFF && (
                    <PillButton
                      fullWidth
                      onClick={() => randomPickMutation.mutate(latestFF.id)}
                      className="text-xs py-2.5"
                    >
                      RANDOM PICK 2
                    </PillButton>
                  )}
                </Tile>

                {/* Reminders Tile */}
                <Tile className="bg-card text-cream">
                  <h2 className="font-display-upper font-extrabold text-xs text-lime">
                    REMINDERS ({pollDetails?.non_voters.length ?? 0} LEFT)
                  </h2>
                  <p className="text-xs text-cream/70 mt-1">
                    Reminder time: {adminSettings?.reminder_time || "12:00"}
                  </p>
                  {pollDetails && pollDetails.non_voters.length > 0 && (
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(
                        `Reminder to vote for Friday Snacks: ${pollDetails.non_voters
                          .map((e) => e.name)
                          .join(", ")} — ${appUrl}`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block text-xs font-bold text-lime underline mt-2"
                    >
                      Remind all on WhatsApp →
                    </a>
                  )}
                </Tile>
            </div>

            {/* Snacks Ready Broadcast + Game Switch */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Tile className="bg-lime text-ink space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display-upper font-extrabold text-lg">SNACKS READY</h2>
                  <span className="text-xs font-bold">
                    {notifyStats?.active_phones ?? 0} phones
                  </span>
                </div>
                <p className="text-xs font-medium opacity-80">
                  Collect your snacks from the cafeteria.
                </p>
                <div className="flex flex-wrap gap-2">
                  <select
                    aria-label="Snacks ready audience"
                    value={snacksAudience}
                    onChange={(e) => setSnacksAudience(e.target.value)}
                    className="bg-ink text-cream text-xs font-bold rounded-full px-3 py-2"
                  >
                    <option value="voted">Voted (Veg + Non-veg)</option>
                    <option value="everyone">Everyone</option>
                    <option value="voted_veg">Veg voters</option>
                    <option value="voted_non_veg">Non-veg voters</option>
                  </select>
                  <PillButton
                    variant="dark"
                    disabled={sendNotify.isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Send "Snacks are ready" to ${snacksAudience} (${notifyStats?.active_phones ?? 0} active phones)?`
                        )
                      ) {
                        sendNotify.mutate({ kind: "snacks_ready", audience: snacksAudience });
                      }
                    }}
                    className="text-xs py-2"
                  >
                    SEND NOW →
                  </PillButton>
                </div>
              </Tile>

              <Tile className="bg-card text-cream flex items-center justify-between gap-3">
                <div>
                  <p className="font-display-upper font-extrabold text-sm text-lime">
                    SNACK CATCH GAME
                  </p>
                  <p className="text-xs text-cream/70 mt-1">
                    {weeklyLeaders[0]
                      ? `Champ: ${weeklyLeaders[0].employee_name} (${weeklyLeaders[0].best_score} pts)`
                      : "No scores this week"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const next =
                      (gameSettings?.enable_snack_catch ?? "true") === "true" ? "false" : "true";
                    await apiFetch("/api/admin/game/settings", {
                      method: "PUT",
                      body: JSON.stringify({ enable_snack_catch: next }),
                    });
                    queryClient.invalidateQueries({ queryKey: ["admin", "game", "settings"] });
                    queryClient.invalidateQueries({ queryKey: ["game", "config"] });
                    notify(`Snack Catch ${next === "true" ? "enabled" : "disabled"}`);
                  }}
                  className={`px-4 py-2 rounded-full text-xs font-bold min-h-[44px] ${
                    (gameSettings?.enable_snack_catch ?? "true") === "true"
                      ? "bg-lime text-ink"
                      : "bg-ink text-cream/70 border border-cream/20"
                  }`}
                >
                  {(gameSettings?.enable_snack_catch ?? "true") === "true" ? "ON" : "OFF"}
                </button>
              </Tile>
            </div>

            {/* Who Voted What (Admin Override) */}
            <Tile className="bg-card text-cream">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="font-display-upper font-extrabold text-lg">WHO VOTED WHAT</h2>
                <div className="flex items-center gap-2">
                  <PillButton onClick={handleCopyCaterer} className="text-xs px-4 py-2 min-h-[40px]">
                    COPY FOR CATERER
                  </PillButton>
                  {currentPoll && (
                    <a
                      href={`/api/admin/poll/${currentPoll.id}/export`}
                      className="text-xs font-bold text-lime underline underline-offset-4 px-2 py-2"
                    >
                      CSV
                    </a>
                  )}
                </div>
              </div>
              <div className="max-h-[320px] overflow-y-auto overflow-x-auto pr-1">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-card z-10">
                    <tr className="text-xs uppercase text-cream/60 border-b border-cream/10">
                      <th className="py-2 pr-4">Name</th>
                      <th className="py-2 pr-4">Choice</th>
                      <th className="py-2 pr-4">Time</th>
                      <th className="py-2 text-right">Edit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pollDetails?.votes.map((v) => (
                      <tr key={v.employee_id} className="border-b border-cream/5">
                        <td className="py-2.5 pr-4 font-medium">{v.employee_name}</td>
                        <td className="py-2.5 pr-4">
                          <span className="inline-flex items-center gap-2">
                            {v.choice !== "not_coming" && (
                              <FoodMark type={v.choice as "veg" | "non_veg"} size={16} />
                            )}
                            <span>
                              {v.choice === "veg"
                                ? "Veg"
                                : v.choice === "non_veg"
                                ? "Non-veg"
                                : "Not coming"}
                            </span>
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 text-cream/70">
                          {new Date(v.updated_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </td>
                        <td className="py-2.5 text-right">
                          <select
                            aria-label={`Change vote for ${v.employee_name}`}
                            value={v.choice}
                            onChange={(e) =>
                              overrideVote.mutate({
                                poll_id: currentPoll!.id,
                                employee_id: v.employee_id,
                                choice: e.target.value as Choice,
                              })
                            }
                            className="bg-ink text-lime text-xs font-bold rounded-full px-3 py-1.5 border border-lime/40 cursor-pointer"
                          >
                            <option value="veg">Veg</option>
                            <option value="non_veg">Non-veg</option>
                            <option value="not_coming">Not coming</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Tile>

            {notifications.length > 0 && (
              <Tile className="bg-card text-cream">
                <h2 className="font-display-upper font-extrabold text-xs text-cream/70 mb-2">
                  RECENT NOTIFICATIONS
                </h2>
                <div className="space-y-1.5 text-xs">
                  {notifications.slice(0, 4).map((n) => (
                    <div key={n.id} className="bg-ink rounded-xl px-3 py-2">
                      <span className="text-lime font-bold uppercase mr-2">{n.type}</span>
                      <span>{n.message}</span>
                    </div>
                  ))}
                </div>
              </Tile>
            )}
          </div>
        )}

        {/* TAB: POLL (2-column on desktop) */}
        {tab === "poll" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            <Tile className="bg-card text-cream space-y-4">
              <h2 className="font-display-upper font-extrabold text-xl">POLL CONTROLS</h2>
              <p className="text-sm text-cream/80">
                Current poll: {currentPoll ? `${currentPoll.poll_date} (${currentPoll.status})` : "None"}
              </p>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-cream/70 mb-1">
                    Poll Name
                  </label>
                  <input
                    value={pollName}
                    onChange={(e) => setPollName(e.target.value)}
                    className="w-full bg-ink text-cream border border-cream/30 rounded-full px-4 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-cream/70 mb-1.5">
                    Options
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: "veg", label: "Veg" },
                      { id: "non_veg", label: "Non-Veg" },
                      { id: "not_coming", label: "Not coming" },
                      { id: "egg", label: "Egg" },
                    ].map((opt) => {
                      const active = pollOptions.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setPollOptions((prev) =>
                              prev.includes(opt.id)
                                ? prev.filter((x) => x !== opt.id)
                                : [...prev, opt.id]
                            )
                          }
                          className={`px-4 py-2 rounded-full text-xs font-bold transition-colors min-h-[38px] ${
                            active
                              ? "bg-lime text-ink"
                              : "bg-ink text-cream/75 border border-cream/20"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase text-cream/70 mb-1">
                      Poll Date
                    </label>
                    <input
                      type="date"
                      value={pollDateInput}
                      onChange={(e) => setPollDateInput(e.target.value)}
                      className="w-full bg-ink text-cream border border-cream/30 rounded-full px-4 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase text-cream/70 mb-1">
                      End Date &amp; Time (Optional)
                    </label>
                    <input
                      type="datetime-local"
                      value={pollCloseInput}
                      onChange={(e) => setPollCloseInput(e.target.value)}
                      className="w-full bg-ink text-cream border border-cream/30 rounded-full px-4 py-2.5 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-cream/70 mb-1.5">
                    Repeat / Auto-Create
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: "once", label: "Repeat Once" },
                      { id: "weekly", label: "Every Week" },
                      { id: "custom", label: "Custom" },
                    ].map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setPollRepeat(r.id as "once" | "weekly" | "custom")}
                        className={`px-4 py-2 rounded-full text-xs font-bold transition-colors min-h-[38px] ${
                          pollRepeat === r.id
                            ? "bg-lime text-ink"
                            : "bg-ink text-cream/75 border border-cream/20"
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                  {pollRepeat === "custom" && (
                    <div className="grid grid-cols-2 gap-3 mt-3">
                      <select
                        aria-label="Custom repeat day"
                        value={customRepeatDay}
                        onChange={(e) => setCustomRepeatDay(e.target.value)}
                        className="bg-ink text-cream border border-cream/30 rounded-full px-4 py-2 text-sm"
                      >
                        {[
                          "monday",
                          "tuesday",
                          "wednesday",
                          "thursday",
                          "friday",
                          "saturday",
                          "sunday",
                        ].map((d) => (
                          <option key={d} value={d}>
                            {d.charAt(0).toUpperCase() + d.slice(1)}
                          </option>
                        ))}
                      </select>
                      <input
                        type="time"
                        value={customRepeatTime}
                        onChange={(e) => setCustomRepeatTime(e.target.value)}
                        className="bg-ink text-cream border border-cream/30 rounded-full px-4 py-2 text-sm"
                      />
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-3 pt-1">
                <PillButton onClick={() => createPoll.mutate()}>CREATE / OPEN POLL</PillButton>
                {currentPoll?.status === "open" && (
                  <PillButton
                    variant="cream"
                    onClick={() => togglePollStatus.mutate({ id: currentPoll.id, status: "closed" })}
                  >
                    CLOSE EARLY
                  </PillButton>
                )}
                {currentPoll?.status === "closed" && (
                  <PillButton
                    variant="cream"
                    onClick={() => togglePollStatus.mutate({ id: currentPoll.id, status: "open" })}
                  >
                    REOPEN POLL
                  </PillButton>
                )}
              </div>
            </Tile>

            <Tile className="bg-card text-cream space-y-3">
              <h2 className="font-display-upper font-extrabold text-lg">POLL HISTORY</h2>
              {pollHistory.length === 0 ? (
                <p className="text-xs text-cream/60">No past polls yet.</p>
              ) : (
                <div className="space-y-2 text-sm max-h-[240px] overflow-y-auto pr-1">
                  {pollHistory.map((p) => (
                    <div
                      key={p.id}
                      className="bg-ink rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <span className="text-lime font-bold mr-2">{p.poll_date}</span>
                        <span className="text-xs uppercase px-2 py-0.5 rounded-full bg-card text-cream/80">
                          {p.status}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-cream/75">
                          Veg: {p.counts.veg} · Non-veg: {p.counts.non_veg} · Skip:{" "}
                          {p.counts.not_coming}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            togglePollStatus.mutate({
                              id: p.id,
                              status: p.status === "open" ? "closed" : "open",
                            })
                          }
                          className={`px-3 py-1 rounded-full text-xs font-bold ${
                            p.status === "open"
                              ? "bg-coral text-ink"
                              : "bg-card text-lime border border-lime/30"
                          }`}
                        >
                          {p.status === "open" ? "Close" : "Reopen"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Tile>
          </div>
        )}

        {/* TAB: EMPLOYEES */}
        {tab === "employees" && (
          <div className="space-y-4">
            <Tile className="bg-card text-cream space-y-3">
              <h2 className="font-display-upper font-extrabold text-lg">ADD EMPLOYEES</h2>
              <div className="flex flex-wrap gap-3">
                <input
                  placeholder="Full name"
                  value={newEmpName}
                  onChange={(e) => setNewEmpName(e.target.value)}
                  className="bg-ink text-cream border border-cream/30 rounded-full px-4 py-2.5 text-sm flex-1 min-w-[180px]"
                />
                <input
                  placeholder="Phone (optional)"
                  value={newEmpPhone}
                  onChange={(e) => setNewEmpPhone(e.target.value)}
                  className="bg-ink text-cream border border-cream/30 rounded-full px-4 py-2.5 text-sm min-w-[160px]"
                />
                <select
                  aria-label="Employee role"
                  value={newEmpRole}
                  onChange={(e) =>
                    setNewEmpRole(e.target.value as "engineer" | "management" | "others")
                  }
                  className="bg-ink text-cream border border-cream/30 rounded-full px-4 py-2.5 text-sm min-w-[140px]"
                >
                  <option value="engineer">Engineer</option>
                  <option value="management">Management</option>
                  <option value="others">Others</option>
                </select>
                <PillButton onClick={() => addEmployee.mutate()}>ADD</PillButton>
              </div>
            </Tile>

            <Tile className="bg-card text-cream space-y-3">
              <h2 className="font-display-upper font-extrabold text-lg">CSV PASTE IMPORT</h2>
              <textarea
                rows={3}
                placeholder="Name,veg,+919876543210"
                value={csvPaste}
                onChange={(e) => setCsvPaste(e.target.value)}
                className="w-full bg-ink text-cream border border-cream/30 rounded-2xl p-3 text-sm"
              />
              <PillButton onClick={() => importCsv.mutate()}>IMPORT CSV</PillButton>
            </Tile>

            <Tile className="bg-card text-cream">
              <h2 className="font-display-upper font-extrabold text-lg mb-3">
                EMPLOYEES ({employees.length})
              </h2>
              <div className="max-h-[320px] overflow-y-auto overflow-x-auto pr-1">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-card z-10">
                  <tr className="text-xs uppercase text-cream/60 border-b border-cream/10">
                    <th className="py-2">Name</th>
                    <th className="py-2">Role</th>
                    <th className="py-2">Phone</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {employees
                    .slice((empPage - 1) * EMP_PAGE_SIZE, empPage * EMP_PAGE_SIZE)
                    .map((e) => (
                    <tr key={e.id} className="border-b border-cream/5">
                      <td className="py-2.5 font-medium">
                        {editingEmp?.id === e.id ? (
                          <input
                            value={editEmpName}
                            onChange={(ev) => setEditEmpName(ev.target.value)}
                            className="bg-ink text-cream border border-cream/30 rounded-full px-3 py-1 text-sm w-full"
                          />
                        ) : (
                          e.name
                        )}
                      </td>
                      <td className="py-2.5 text-xs uppercase text-lime font-bold">
                        {editingEmp?.id === e.id ? (
                          <select
                            aria-label="Edit employee role"
                            value={editEmpRole}
                            onChange={(ev) =>
                              setEditEmpRole(ev.target.value as "engineer" | "management" | "others")
                            }
                            className="bg-ink text-cream border border-cream/30 rounded-full px-3 py-1 text-xs"
                          >
                            <option value="engineer">Engineer</option>
                            <option value="management">Management</option>
                            <option value="others">Others</option>
                          </select>
                        ) : (
                          e.role
                        )}
                      </td>
                      <td className="py-2.5 text-cream/70">
                        {editingEmp?.id === e.id ? (
                          <input
                            value={editEmpPhone}
                            onChange={(ev) => setEditEmpPhone(ev.target.value)}
                            className="bg-ink text-cream border border-cream/30 rounded-full px-3 py-1 text-sm w-full"
                          />
                        ) : (
                          e.phone || "—"
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        {editingEmp?.id === e.id ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                updateEmployee.mutate({
                                  id: e.id,
                                  name: editEmpName,
                                  phone: editEmpPhone || null,
                                  role: editEmpRole,
                                })
                              }
                              className="text-xs text-lime font-bold px-2 py-1"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingEmp(null)}
                              className="text-xs text-cream/60 px-2 py-1"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              aria-label={`Edit ${e.name}`}
                              onClick={() => {
                                setEditingEmp(e);
                                setEditEmpName(e.name);
                                setEditEmpPhone(e.phone || "");
                                setEditEmpRole(
                                  (e.role as "engineer" | "management" | "others") || "engineer"
                                );
                              }}
                              className="p-2 text-lime hover:bg-ink rounded-full min-h-[36px] min-w-[36px] inline-flex items-center justify-center"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${e.name}`}
                              onClick={() => deleteEmployee.mutate(e.id)}
                              className="p-2 text-coral hover:bg-ink rounded-full min-h-[36px] min-w-[36px] inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              {employees.length > EMP_PAGE_SIZE && (
                <div className="flex items-center justify-between pt-4 text-xs">
                  <button
                    type="button"
                    disabled={empPage <= 1}
                    onClick={() => setEmpPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-full bg-ink text-cream font-bold disabled:opacity-40"
                  >
                    ← Prev
                  </button>
                  <span className="text-cream/70">
                    Page {empPage} of {Math.ceil(employees.length / EMP_PAGE_SIZE)}
                  </span>
                  <button
                    type="button"
                    disabled={empPage >= Math.ceil(employees.length / EMP_PAGE_SIZE)}
                    onClick={() =>
                      setEmpPage((p) =>
                        Math.min(Math.ceil(employees.length / EMP_PAGE_SIZE), p + 1)
                      )
                    }
                    className="px-3 py-1.5 rounded-full bg-ink text-cream font-bold disabled:opacity-40"
                  >
                    Next →
                  </button>
                </div>
              )}
            </Tile>
          </div>
        )}

        {/* TAB: FUN FRIDAY */}
        {tab === "funfriday" && (
          <div className="space-y-4">
            <Tile className="bg-blue text-cream space-y-3 max-w-2xl">
              <h2 className="font-display-upper font-extrabold text-xl">MANAGE FUN FRIDAY</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="date"
                  value={ffDate || latestFF?.event_date || ""}
                  onChange={(e) => setFfDate(e.target.value)}
                  className="bg-ink text-cream rounded-full px-4 py-2.5 text-sm"
                />
                <input
                  type="time"
                  value={ffTime}
                  onChange={(e) => setFfTime(e.target.value)}
                  className="bg-ink text-cream rounded-full px-4 py-2.5 text-sm"
                />
              </div>
              <input
                placeholder="Activity name"
                value={ffActivity}
                onChange={(e) => setFfActivity(e.target.value)}
                className="w-full bg-ink text-cream rounded-full px-4 py-2.5 text-sm"
              />
              <input
                placeholder="One-line description"
                value={ffDesc}
                onChange={(e) => setFfDesc(e.target.value)}
                className="w-full bg-ink text-cream rounded-full px-4 py-2.5 text-sm"
              />
              <div>
                <p className="text-xs font-bold uppercase mb-1.5">Pick 2 Conductors (or use Random Pick)</p>
                <div className="flex flex-wrap gap-2">
                  {employees
                    .filter((e) => e.role === "engineer")
                    .map((e) => {
                    const selected = ffConductors.includes(e.id);
                    return (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() =>
                          setFfConductors((prev) =>
                            prev.includes(e.id)
                              ? prev.filter((id) => id !== e.id)
                              : prev.length < 2
                              ? [...prev, e.id]
                              : [prev[1], e.id]
                          )
                        }
                        className={`px-3 py-1.5 rounded-full text-xs font-bold ${
                          selected ? "bg-lime text-ink" : "bg-ink text-cream"
                        }`}
                      >
                        {e.name}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex flex-wrap gap-3 pt-2">
                <PillButton onClick={() => saveFunFriday.mutate()}>SAVE</PillButton>
                {latestFF && (
                  <>
                    <PillButton
                      variant="cream"
                      onClick={() => randomPickMutation.mutate(latestFF.id)}
                    >
                      RANDOM PICK 2
                    </PillButton>
                    <PillButton
                      variant="dark"
                      onClick={() => announceFunFriday.mutate(latestFF.id)}
                    >
                      ANNOUNCE
                    </PillButton>
                  </>
                )}
              </div>
            </Tile>

            <Tile className="bg-card text-cream">
              <h2 className="font-display-upper font-extrabold text-lg mb-3">HISTORY</h2>
              <div className="space-y-2 text-sm max-h-[240px] overflow-y-auto pr-1">
                {funFridays.map((ff) => (
                  <div key={ff.id} className="bg-ink rounded-2xl p-3 flex justify-between">
                    <div>
                      <span className="text-lime font-bold mr-2">{ff.event_date}</span>
                      <span>{ff.activity_name || "Fun Friday"}</span>
                    </div>
                    <span className="text-cream/70">
                      {ff.conductors.map((c) => c.name).join(" & ") || "No conductors"}
                    </span>
                  </div>
                ))}
              </div>
            </Tile>
          </div>
        )}

        {/* TAB: SHARE & QR */}
        {tab === "share" && (
          <Tile className="bg-cream text-ink max-w-md text-center space-y-4">
            <h2 className="font-display-upper font-extrabold text-2xl">SHARE &amp; QR</h2>
            {isLocalhostUrl && (
              <div className="bg-coral text-ink text-xs font-bold rounded-2xl p-3 text-left">
                Set the public URL to this machine&apos;s network address, or phones can&apos;t open the QR code.
              </div>
            )}
            <img src="/api/admin/qr" alt="Fiesta QR Code" className="w-56 h-56 mx-auto rounded-2xl" />
            <div className="flex flex-wrap justify-center gap-3">
              <a href="/api/admin/qr" download="fiesta-qr.png">
                <PillButton>DOWNLOAD PNG</PillButton>
              </a>
              <PillButton variant="dark" onClick={() => window.print()}>
                PRINT
              </PillButton>
            </div>
            <PillButton fullWidth onClick={() => setShareOpen(true)}>
              SHARE TO WHATSAPP GROUP
            </PillButton>
          </Tile>
        )}

        {/* TAB: NOTIFICATIONS */}
        {tab === "notifications" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Tile className="bg-lime text-ink">
                <p className="text-xs font-bold uppercase opacity-75">ACTIVE PHONES</p>
                <p className="font-display-upper font-extrabold text-4xl mt-1">
                  {notifyStats?.active_phones ?? 0}
                </p>
              </Tile>
              <Tile className="bg-cream text-ink">
                <p className="text-xs font-bold uppercase opacity-75">SUBSCRIBED EMPLOYEES</p>
                <p className="font-display-upper font-extrabold text-4xl mt-1">
                  {notifyStats?.subscribed_employees ?? 0} / {notifyStats?.total_employees ?? 0}
                </p>
              </Tile>
              <Tile className="bg-card text-cream">
                <p className="text-xs font-bold uppercase text-cream/70">UNSUBSCRIBED</p>
                <p className="font-display-upper font-extrabold text-4xl mt-1 text-coral">
                  {notifyStats?.unsubscribed_employees.length ?? 0}
                </p>
              </Tile>
            </div>

            <Tile className="bg-card text-cream max-w-xl space-y-3">
              <h2 className="font-display-upper font-extrabold text-lg">CUSTOM BROADCAST</h2>
              <input
                placeholder="Title"
                value={customNotifTitle}
                onChange={(e) => setCustomNotifTitle(e.target.value)}
                className="w-full bg-ink text-cream border border-cream/30 rounded-full px-4 py-2 text-sm"
              />
              <textarea
                rows={2}
                maxLength={140}
                placeholder="Message (max 140 chars)"
                value={customNotifBody}
                onChange={(e) => setCustomNotifBody(e.target.value)}
                className="w-full bg-ink text-cream border border-cream/30 rounded-2xl p-3 text-sm"
              />
              <PillButton
                onClick={() =>
                  sendNotify.mutate({
                    kind: "custom",
                    audience: "everyone",
                    title: customNotifTitle,
                    body: customNotifBody,
                  })
                }
              >
                SEND BROADCAST
              </PillButton>
            </Tile>

            <Tile className="bg-card text-cream">
              <h2 className="font-display-upper font-extrabold text-base mb-3">SEND HISTORY</h2>
              <div className="space-y-1.5 text-xs max-h-[240px] overflow-y-auto pr-1">
                {notifyHistory.map((h) => (
                  <div
                    key={h.id}
                    className="bg-ink rounded-2xl px-3 py-2 flex flex-wrap justify-between gap-2"
                  >
                    <div>
                      <span className="text-lime font-bold uppercase mr-2">{h.kind}</span>
                      <span>{h.title}</span>
                    </div>
                    <span className="text-cream/70">
                      {h.audience} · Sent {h.sent_count} / Failed {h.failed_count}
                    </span>
                  </div>
                ))}
              </div>
            </Tile>
          </div>
        )}

        {/* TAB: GAME */}
        {tab === "game" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Tile className="bg-lime text-ink">
                <p className="text-xs font-bold uppercase opacity-75">PLAYS TODAY</p>
                <p className="font-display-upper font-extrabold text-4xl mt-1">
                  {gameScores.length}
                </p>
              </Tile>
              <Tile className="bg-cream text-ink">
                <p className="text-xs font-bold uppercase opacity-75">TOP SCORE THIS WEEK</p>
                <p className="font-display-upper font-extrabold text-4xl mt-1">
                  {weeklyLeaders[0]?.best_score ?? 0}
                </p>
              </Tile>
              <Tile className="bg-blue text-cream flex flex-col justify-between">
                <p className="text-xs font-bold uppercase text-cream/80">TEST PLAY</p>
                <a href="/play?test=1" target="_blank" rel="noreferrer" className="mt-2 block">
                  <PillButton fullWidth className="text-xs py-2">
                    OPEN /PLAY?TEST=1 →
                  </PillButton>
                </a>
              </Tile>
            </div>

            <Tile className="bg-card text-cream max-w-xl space-y-3">
              <h2 className="font-display-upper font-extrabold text-lg">GAME SETTINGS</h2>
              {[
                ["round_seconds", "Round Length (15–60s)"],
                ["good_points", "Good Item Points"],
                ["golden_points", "Golden Item Points"],
                ["bad_points", "Bad Item Penalty"],
                ["cooldown_seconds", "Cooldown Seconds"],
                ["top_n", "Leaderboard Top N (5–20)"],
                ["prize_text", "Champion Prize Text"],
              ].map(([k, label]) => (
                <div key={k}>
                  <label className="block text-xs font-bold uppercase text-cream/70 mb-1">
                    {label}
                  </label>
                  <input
                    value={gameDraft[k] ?? gameSettings?.[k] ?? ""}
                    onChange={(e) => setGameDraft((p) => ({ ...p, [k]: e.target.value }))}
                    className="w-full bg-ink text-cream border border-cream/30 rounded-full px-4 py-2 text-sm"
                  />
                </div>
              ))}
              <div className="flex flex-wrap gap-3 pt-2">
                <PillButton onClick={() => saveGameSettings.mutate()}>SAVE GAME SETTINGS</PillButton>
                <PillButton
                  variant="dark"
                  onClick={async () => {
                    if (!window.confirm("Archive current scores and save weekly champion?")) return;
                    await apiFetch("/api/admin/game/reset", { method: "POST" });
                    queryClient.invalidateQueries({ queryKey: ["admin", "game"] });
                    queryClient.invalidateQueries({ queryKey: ["game", "leaderboard"] });
                    notify("Leaderboard archived & reset");
                  }}
                >
                  RESET NOW
                </PillButton>
              </div>
            </Tile>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <Tile className="bg-card text-cream">
                <h2 className="font-display-upper font-extrabold text-base mb-3">
                  RECENT SCORES
                </h2>
                <div className="space-y-1.5 text-sm max-h-[240px] overflow-y-auto pr-1">
                  {gameScores.map((s) => (
                    <div
                      key={s.id}
                      className="bg-ink rounded-2xl px-3 py-2 flex items-center justify-between"
                    >
                      <span>
                        {s.employee_name} · <strong className="text-lime">{s.score}</strong>
                      </span>
                      <button
                        type="button"
                        aria-label={`Delete score ${s.id}`}
                        onClick={async () => {
                          await apiFetch(`/api/admin/game/scores/${s.id}`, { method: "DELETE" });
                          queryClient.invalidateQueries({ queryKey: ["admin", "game", "scores"] });
                          notify("Score deleted");
                        }}
                        className="text-coral p-1.5"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </Tile>

              <Tile className="bg-card text-cream">
                <h2 className="font-display-upper font-extrabold text-base mb-3">
                  HALL OF FAME (LAST 8)
                </h2>
                <div className="space-y-1.5 text-sm">
                  {gameChampions.map((c) => (
                    <div
                      key={c.id}
                      className="bg-ink rounded-2xl px-3 py-2 flex items-center justify-between"
                    >
                      <span className="text-lime font-bold">{c.week_start}</span>
                      <span>{c.employee_name}</span>
                      <span className="font-display-upper font-bold">{c.score} PTS</span>
                    </div>
                  ))}
                </div>
              </Tile>
            </div>
          </div>
        )}

        {/* TAB: SETTINGS */}
        {tab === "settings" && (
          <div className="space-y-4 max-w-xl">
            <Tile className="bg-card text-cream space-y-3">
              <h2 className="font-display-upper font-extrabold text-xl">SETTINGS</h2>
              {[
                ["public_app_url", "Public App URL"],
                ["message_link_text", "Link text shown in messages (blank = real URL)"],
                ["poll_close_time", "Poll Close Time (HH:MM)"],
                ["fun_friday_start_time", "Fun Friday Start Time (HH:MM)"],
                ["reminder_time", "Reminder Time (HH:MM)"],
                ["no_repeat_events", "No-Repeat Events (N)"],
              ].map(([key, label]) => (
                <div key={key}>
                  <label className="block text-xs font-bold uppercase text-cream/70 mb-1">
                    {label}
                  </label>
                  <input
                    value={settingsDraft[key] ?? adminSettings?.[key] ?? ""}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, [key]: e.target.value }))
                    }
                    className="w-full bg-ink text-cream border border-cream/30 rounded-full px-4 py-2.5 text-sm"
                  />
                  {key === "public_app_url" && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await apiFetch<{ ip: string; url: string }>(
                            "/api/admin/network-ip"
                          );
                          setSettingsDraft((prev) => ({ ...prev, public_app_url: res.url }));
                          notify(`Detected ${res.url}`);
                        } catch {
                          notify("Could not detect network IP");
                        }
                      }}
                      className="mt-1.5 text-xs font-bold text-lime underline underline-offset-4"
                    >
                      Detect my network address
                    </button>
                  )}
                </div>
              ))}
              <div>
                <label className="block text-xs font-bold uppercase text-cream/70 mb-1">
                  Change Admin PIN (4–6 digits)
                </label>
                <input
                  type="password"
                  placeholder="Leave blank to keep current"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  className="w-full bg-ink text-cream border border-cream/30 rounded-full px-4 py-2.5 text-sm"
                />
              </div>
              <div className="flex items-center justify-between pt-2">
                <span className="text-xs font-bold uppercase text-cream/80">
                  Enable Snack Catch Game
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const current =
                      (settingsDraft.enable_snack_catch ??
                        adminSettings?.enable_snack_catch ??
                        "true") === "true";
                    setSettingsDraft((prev) => ({
                      ...prev,
                      enable_snack_catch: current ? "false" : "true",
                    }));
                  }}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold ${
                    (settingsDraft.enable_snack_catch ??
                      adminSettings?.enable_snack_catch ??
                      "true") === "true"
                      ? "bg-lime text-ink"
                      : "bg-ink text-cream/60 border border-cream/20"
                  }`}
                >
                  {(settingsDraft.enable_snack_catch ??
                    adminSettings?.enable_snack_catch ??
                    "true") === "true"
                    ? "ENABLED"
                    : "DISABLED"}
                </button>
              </div>
              <div className="flex flex-wrap gap-3 pt-2">
                <PillButton onClick={() => saveSettings.mutate()}>SAVE SETTINGS</PillButton>
                <PillButton
                  variant="dark"
                  onClick={async () => {
                    await apiFetch("/api/admin/game/leaderboard", { method: "DELETE" });
                    queryClient.invalidateQueries({ queryKey: ["game", "leaderboard"] });
                    notify("Leaderboard reset");
                  }}
                >
                  RESET LEADERBOARD
                </PillButton>
              </div>
            </Tile>

            <Tile className="bg-card text-cream space-y-3">
              <h2 className="font-display-upper font-extrabold text-lg">FOOD PHOTOS</h2>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="font-bold mb-1">Veg Photo</p>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handlePhotoUpload("veg", f);
                    }}
                  />
                </div>
                <div>
                  <p className="font-bold mb-1">Non-Veg Photo</p>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handlePhotoUpload("non_veg", f);
                    }}
                  />
                </div>
              </div>
            </Tile>
          </div>
        )}
      <ShareModal
        open={shareOpen}
        initialMessage={defaultShareMessage}
        realUrl={appUrl}
        placeholderUrl={placeholderUrl}
        onClose={() => setShareOpen(false)}
        onShared={(msg) => {
          notify(msg);
          queryClient.invalidateQueries({ queryKey: ["admin", "notifications"] });
        }}
      />

      {conflictPollId !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="conflict-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={() => setConflictPollId(null)}
            className="fixed inset-0 bg-ink/60"
            aria-hidden="true"
          />
          <Tile className="relative z-10 bg-card text-cream max-w-md w-full space-y-4 border-2 border-cream/20">
            <h2
              id="conflict-modal-title"
              className="font-display-upper font-extrabold text-xl text-lime"
            >
              POLL ALREADY EXISTS
            </h2>
            <p className="text-sm text-cream/85">
              A poll already exists for this date. Reopen it with its existing votes, or archive it
              and start a fresh poll at 0 votes?
            </p>
            <div className="flex flex-col gap-2.5">
              <PillButton
                fullWidth
                variant="cream"
                onClick={() => {
                  togglePollStatus.mutate({ id: conflictPollId, status: "open" });
                  setConflictPollId(null);
                }}
              >
                REOPEN WITH EXISTING VOTES
              </PillButton>
              <PillButton fullWidth onClick={() => startFreshPoll.mutate(conflictPollId)}>
                ARCHIVE OLD + START FRESH (0 VOTES)
              </PillButton>
              <button
                type="button"
                onClick={() => setConflictPollId(null)}
                className="w-full text-center text-sm font-bold text-cream/75 hover:text-cream min-h-[44px]"
              >
                Cancel
              </button>
            </div>
          </Tile>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 right-6 bg-lime text-ink font-display-upper font-bold text-xs px-4 py-2.5 rounded-full border-2 border-ink shadow-[3px_3px_0_#0E0E10] z-50"
        >
          {toast}
        </div>
      )}
    </AdminLayout>
  );
}
