import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { apiFetch } from "../lib/api";
import { PillButton } from "./ui/PillButton";

export interface OverlayNotif {
  id: number;
  kind: string;
  title: string;
  body: string;
  sentAt: string;
  important: boolean;
}

const LAST_SEEN_KEY = "fiesta_last_seen_notif_id";

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (!sharedAudioCtx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      sharedAudioCtx = new AudioCtx();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

if (typeof window !== "undefined") {
  const unlockAudio = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
  };
  window.addEventListener("pointerdown", unlockAudio, { once: true, passive: true });
  window.addEventListener("keydown", unlockAudio, { once: true, passive: true });
}

async function playNotificationChime() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + i * 0.12);
      gain.gain.setValueAtTime(0.35, now + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.12);
      osc.stop(now + i * 0.12 + 0.26);
    });
  } catch {
    // ignore if browser blocks autoplay before interaction
  }
}

export function NotificationOverlay({ preview }: { preview?: OverlayNotif | null }) {
  const { pathname } = useLocation();
  const prefersReduced = useReducedMotion();
  const [queue, setQueue] = useState<OverlayNotif[]>([]);
  const seenIdsRef = useRef<Set<number>>(new Set());
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(100);

  const isAdmin = pathname.startsWith("/admin");

  const enqueue = useCallback((item: OverlayNotif) => {
    if (item.id && seenIdsRef.current.has(item.id)) return;
    if (item.id) {
      seenIdsRef.current.add(item.id);
      const prev = Number(localStorage.getItem(LAST_SEEN_KEY) || "0");
      if (item.id > prev) localStorage.setItem(LAST_SEEN_KEY, String(item.id));
    }
    setQueue((q) => {
      const next = [...q, item];
      next.sort((a, b) => (b.important ? 1 : 0) - (a.important ? 1 : 0));
      return next;
    });
    if (navigator.vibrate) {
      navigator.vibrate([200, 100, 200, 100, 200]);
    }
    playNotificationChime();
  }, []);

  // Listen to Service Worker postMessage
  useEffect(() => {
    if (isAdmin || !("serviceWorker" in navigator)) return;
    const onMsg = (event: MessageEvent) => {
      if (event.data?.type === "fiesta-notification") {
        enqueue(event.data as OverlayNotif);
      }
    };
    navigator.serviceWorker.addEventListener("message", onMsg);
    return () => navigator.serviceWorker.removeEventListener("message", onMsg);
  }, [isAdmin, enqueue]);

  // Poll /api/announcements/latest?since=<last_seen_id> every 15s
  useEffect(() => {
    if (isAdmin) return;
    const check = async () => {
      if (document.hidden) return;
      try {
        const since = localStorage.getItem(LAST_SEEN_KEY) || "0";
        const data = await apiFetch<{
          id: number;
          kind: string;
          title: string;
          body: string;
          important: boolean;
          sent_at: string;
        } | null>(`/api/announcements/latest?since=${since}`);
        if (data) {
          enqueue({
            id: data.id,
            kind: data.kind,
            title: data.title,
            body: data.body,
            sentAt: data.sent_at,
            important: data.important,
          });
        }
      } catch {
        // ignore
      }
    };
    check();
    const t = setInterval(check, 15000);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", check);
    };
  }, [isAdmin, enqueue]);

  const active = preview || queue[0] || null;
  const isTakeover = Boolean(active);

  const dismiss = useCallback(() => {
    if (!active) return;
    if (active.id && active.id > 0) {
      fetch(`/api/announcements/${active.id}/ack`, { method: "POST" }).catch(() => {});
    }
    setQueue((q) => q.slice(1));
    setProgress(100);
  }, [active]);

  // Esc to dismiss takeover
  useEffect(() => {
    if (!isTakeover) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isTakeover, dismiss]);

  // 8s auto-hide for top banner
  useEffect(() => {
    if (!active || isTakeover || preview) return;
    if (paused) return;
    const interval = setInterval(() => {
      setProgress((p) => {
        if (p <= 1.25) {
          dismiss();
          return 100;
        }
        return p - 1.25;
      });
    }, 100);
    return () => clearInterval(interval);
  }, [active, isTakeover, paused, preview, dismiss]);

  if (!active || (isAdmin && !preview)) return null;

  const timeStr = new Date(active.sentAt).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });

  if (isTakeover) {
    return createPortal(
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="takeover-title"
        className="fixed inset-0 z-[80] bg-lime text-ink flex flex-col items-center justify-center p-6 text-center"
      >
        <motion.div
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.25 }}
          className="max-w-md w-full space-y-5"
        >
          {queue.length > 1 && (
            <span className="inline-block bg-ink text-lime text-xs font-display-upper font-extrabold px-3 py-1 rounded-full">
              +{queue.length - 1} MORE
            </span>
          )}
          <h1
            id="takeover-title"
            className="font-display-upper font-extrabold text-[clamp(36px,11vw,64px)] leading-[0.95]"
          >
            {active.title.toUpperCase()}
          </h1>
          <p className="font-bold text-xl leading-snug">{active.body}</p>
          <p className="text-xs font-bold uppercase opacity-75">{timeStr}</p>
          <div className="pt-2">
            <PillButton
              variant="dark"
              fullWidth
              onClick={dismiss}
              className="min-h-[56px] text-base"
            >
              OK, GOT IT
            </PillButton>
          </div>
        </motion.div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div
      role="status"
      aria-live="assertive"
      className="fixed top-[calc(env(safe-area-inset-top)+12px)] inset-x-4 z-[75] flex justify-center pointer-events-none"
    >
      <motion.div
        initial={prefersReduced ? { opacity: 0 } : { y: -24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onTouchStart={() => setPaused(true)}
        onTouchEnd={() => setPaused(false)}
        className="pointer-events-auto w-full max-w-[430px] bg-cream text-ink rounded-[28px] border-2 border-ink shadow-[6px_6px_0_#0E0E10] overflow-hidden"
      >
        <div className="p-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-display-upper font-extrabold text-base leading-tight">
              {active.title}
            </p>
            <p className="text-sm mt-1 leading-snug">{active.body}</p>
          </div>
          <button
            type="button"
            onClick={dismiss}
            className="text-xs font-bold underline min-h-[44px] px-2 shrink-0"
          >
            Dismiss
          </button>
        </div>
        <div className="h-1 bg-ink/15 w-full">
          <div className="h-full bg-blue transition-all duration-100" style={{ width: `${progress}%` }} />
        </div>
      </motion.div>
    </div>,
    document.body
  );
}
