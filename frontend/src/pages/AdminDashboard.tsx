import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  LayoutGrid,
  Vote,
  Users,
  PartyPopper,
  QrCode,
  Settings as SettingsIcon,
  Pencil,
  Trash2,
} from "lucide-react";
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

type TabId = "dashboard" | "poll" | "employees" | "funfriday" | "share" | "settings";

const TABS: { id: TabId; label: string; icon: typeof LayoutGrid }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutGrid },
  { id: "poll", label: "Poll", icon: Vote },
  { id: "employees", label: "Employees", icon: Users },
  { id: "funfriday", label: "Fun Friday", icon: PartyPopper },
  { id: "share", label: "Share & QR", icon: QrCode },
  { id: "settings", label: "Settings", icon: SettingsIcon },
];

export function AdminDashboard({ onLogout }: { onLogout: () => void }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabId>("dashboard");
  const [toast, setToast] = useState<string | null>(null);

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
  const isLocalhostUrl =
    !appUrl || appUrl.includes("localhost") || appUrl.includes("127.0.0.1");
  const waShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `Friday Snacks Poll is OPEN! Vote before ${adminSettings?.poll_close_time || "1:00 PM"}: ${appUrl}`
  )}`;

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
      queryClient.invalidateQueries({ queryKey: ["poll", "current"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "polls"] });
      queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
      notify(
        pollRepeat === "once"
          ? "Poll created / opened"
          : `Poll created & repeat (${pollRepeat}) saved`
      );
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
    <div className="min-h-screen bg-ink text-cream flex flex-col md:flex-row pb-20 md:pb-0">
      {/* Desktop Left Sidebar (190px) */}
      <aside className="hidden md:flex flex-col justify-between w-[190px] shrink-0 p-5 border-r border-card">
        <div>
          <div className="font-display-upper font-extrabold text-xl tracking-tight mb-8">
            FIESTA<span className="text-lime">.</span>
          </div>
          <nav className="space-y-1.5" aria-label="Admin navigation">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`w-full text-left px-4 py-2.5 rounded-full font-bold text-sm transition-colors min-h-[44px] cursor-pointer ${
                  tab === t.id
                    ? "bg-lime text-ink"
                    : "text-cream/80 hover:text-cream hover:bg-card"
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="text-left text-xs text-cream/60 hover:text-cream px-4 py-2 min-h-[44px]"
        >
          Log out
        </button>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 pb-28 md:p-7 md:pb-7 max-w-[1200px]">
        {/* Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="font-display-upper font-extrabold text-[32px] md:text-[40px] leading-none">
              {tab === "dashboard"
                ? "SNACK COUNT"
                : TABS.find((t) => t.id === tab)?.label.toUpperCase()}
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
                  <a
                    href={waShareUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="block"
                  >
                    <PillButton fullWidth className="text-xs py-2.5">
                      WHATSAPP GROUP
                    </PillButton>
                  </a>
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

            <Tile className="bg-card text-cream flex items-center justify-between">
              <span className="font-display-upper font-extrabold text-xs text-lime">
                SNACK CATCH CHAMPION
              </span>
              <span className="text-sm font-bold">
                {weeklyLeaders[0]
                  ? `${weeklyLeaders[0].employee_name} (${weeklyLeaders[0].best_score} pts)`
                  : "No scores this week"}
              </span>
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

        {/* TAB: POLL */}
        {tab === "poll" && (
          <div className="space-y-4 max-w-xl">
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
            <a href={waShareUrl} target="_blank" rel="noreferrer" className="block">
              <PillButton fullWidth>SHARE TO WHATSAPP GROUP</PillButton>
            </a>
          </Tile>
        )}

        {/* TAB: SETTINGS */}
        {tab === "settings" && (
          <div className="space-y-4 max-w-xl">
            <Tile className="bg-card text-cream space-y-3">
              <h2 className="font-display-upper font-extrabold text-xl">SETTINGS</h2>
              {[
                ["public_app_url", "Public App URL"],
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
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile admin navigation"
        className="md:hidden fixed bottom-0 inset-x-0 bg-card border-t border-cream/10 grid grid-cols-6 gap-1 px-2 py-2 z-40"
      >
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-label={t.label}
              title={t.label}
              className={`flex items-center justify-center rounded-full h-11 w-full transition-colors ${
                active ? "bg-lime text-ink" : "text-cream/75 hover:text-cream"
              }`}
            >
              <Icon className="w-5 h-5" strokeWidth={2.2} />
            </button>
          );
        })}
      </nav>

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 right-6 bg-lime text-ink font-display-upper font-bold text-xs px-4 py-2.5 rounded-full border-2 border-ink shadow-[3px_3px_0_#0E0E10] z-50"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
