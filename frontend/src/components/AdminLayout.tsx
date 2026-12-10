import { ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  LayoutGrid,
  Vote,
  PartyPopper,
  QrCode,
  MoreHorizontal,
  Users,
  Gamepad2,
  Settings as SettingsIcon,
  Bell,
  LogOut,
  X,
} from "lucide-react";

export type AdminTabId =
  | "dashboard"
  | "poll"
  | "employees"
  | "funfriday"
  | "share"
  | "notifications"
  | "game"
  | "settings";

interface AdminLayoutProps {
  tab: AdminTabId;
  onSelectTab: (tab: AdminTabId) => void;
  onLogout: () => void;
  badges?: Partial<Record<AdminTabId, boolean>>;
  children: ReactNode;
}

const SIDEBAR_GROUPS: { group: string; items: { id: AdminTabId; label: string }[] }[] = [
  {
    group: "Today",
    items: [
      { id: "dashboard", label: "Dashboard" },
      { id: "poll", label: "Poll" },
      { id: "funfriday", label: "Fun Friday" },
      { id: "share", label: "Share & QR" },
    ],
  },
  {
    group: "Manage",
    items: [
      { id: "employees", label: "Employees" },
      { id: "notifications", label: "Notifications" },
      { id: "game", label: "Game" },
      { id: "settings", label: "Settings" },
    ],
  },
];

const MOBILE_PRIMARY: { id: AdminTabId; label: string; icon: typeof LayoutGrid }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutGrid },
  { id: "poll", label: "Poll", icon: Vote },
  { id: "funfriday", label: "Fun Friday", icon: PartyPopper },
  { id: "share", label: "Share", icon: QrCode },
];

export function AdminLayout({ tab, onSelectTab, onLogout, badges = {}, children }: AdminLayoutProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        setKeyboardOpen(true);
      }
    };
    const onFocusOut = () => setKeyboardOpen(false);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  const isMoreActive =
    tab === "employees" || tab === "notifications" || tab === "game" || tab === "settings";

  const mobileBar = !keyboardOpen
    ? createPortal(
        <>
          <nav
            aria-label="Mobile admin navigation"
            style={{
              position: "fixed",
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 50,
              paddingBottom: "env(safe-area-inset-bottom)",
              minHeight: "64px",
            }}
            className="lg:hidden bg-card border-t border-cream/12 grid grid-cols-5 gap-1 px-2 py-2"
          >
            {MOBILE_PRIMARY.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onSelectTab(t.id);
                  }}
                  aria-label={t.label}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl min-h-[48px] w-full py-1 transition-colors ${
                    active ? "bg-lime text-ink" : "text-cream/75 hover:text-cream"
                  }`}
                >
                  <Icon className="w-5 h-5" strokeWidth={2.2} />
                  <span className="text-[11px] font-bold leading-none">{t.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMoreOpen(true)}
              aria-label="More options"
              className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl min-h-[48px] w-full py-1 transition-colors ${
                isMoreActive || moreOpen ? "bg-lime text-ink" : "text-cream/75 hover:text-cream"
              }`}
            >
              <MoreHorizontal className="w-5 h-5" strokeWidth={2.2} />
              <span className="text-[11px] font-bold leading-none">More</span>
            </button>
          </nav>

          {moreOpen && (
            <div className="lg:hidden fixed inset-0 z-50">
              <div
                onClick={() => setMoreOpen(false)}
                className="fixed inset-0 bg-ink/60"
                aria-hidden="true"
              />
              <div className="fixed inset-x-0 bottom-0 bg-card rounded-t-[28px] p-5 pb-[calc(env(safe-area-inset-bottom)+20px)] space-y-2 z-50">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-display-upper font-extrabold text-sm text-cream/70">
                    MORE
                  </span>
                  <button
                    type="button"
                    onClick={() => setMoreOpen(false)}
                    aria-label="Close menu"
                    className="p-2 text-cream/70 min-h-[44px] min-w-[44px] flex items-center justify-center"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                {[
                  { id: "employees" as AdminTabId, label: "Employees", icon: Users },
                  { id: "notifications" as AdminTabId, label: "Notifications", icon: Bell },
                  { id: "game" as AdminTabId, label: "Game", icon: Gamepad2 },
                  { id: "settings" as AdminTabId, label: "Settings", icon: SettingsIcon },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectTab(item.id);
                        setMoreOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl font-bold text-sm min-h-[48px] ${
                        tab === item.id ? "bg-lime text-ink" : "bg-ink text-cream"
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={onLogout}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl font-bold text-sm min-h-[48px] bg-ink text-coral"
                >
                  <LogOut className="w-5 h-5" />
                  <span>Log out</span>
                </button>
              </div>
            </div>
          )}
        </>,
        document.body
      )
    : null;

  return (
    <div className="min-h-[100dvh] bg-ink text-cream flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar (190px) */}
      <aside className="hidden lg:flex flex-col justify-between w-[190px] shrink-0 p-5 border-r border-card">
        <div>
          <div className="font-display-upper font-extrabold text-xl tracking-tight mb-8">
            FIESTA<span className="text-lime">.</span>
          </div>
          <nav className="space-y-5" aria-label="Admin navigation">
            {SIDEBAR_GROUPS.map((g) => (
              <div key={g.group} className="space-y-1">
                <p className="px-4 text-[11px] font-bold uppercase tracking-wider text-cream/45">
                  {g.group}
                </p>
                {g.items.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTab(t.id)}
                    className={`w-full text-left px-4 py-2.5 rounded-full font-bold text-sm transition-colors min-h-[44px] cursor-pointer flex items-center justify-between ${
                      tab === t.id
                        ? "bg-lime text-ink"
                        : "text-cream/80 hover:text-cream hover:bg-card"
                    }`}
                  >
                    <span>{t.label}</span>
                    {badges[t.id] && (
                      <span
                        className="w-2 h-2 rounded-full bg-coral shrink-0"
                        aria-label="Needs attention"
                      />
                    )}
                  </button>
                ))}
              </div>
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

      <main className="flex-1 p-4 pb-[calc(64px+env(safe-area-inset-bottom)+24px)] lg:p-7 lg:pb-7 max-w-[1200px]">
        {children}
      </main>

      {mobileBar}
    </div>
  );
}
