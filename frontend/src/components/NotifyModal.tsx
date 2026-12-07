import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, X } from "lucide-react";
import { EmployeePublic, apiFetch } from "../lib/api";
import { NamePicker } from "./ui/NamePicker";
import { PillButton } from "./ui/PillButton";

interface NotifyModalProps {
  employees: EmployeePublic[];
  selectedEmpId: string;
  onSelectEmpId: (id: string) => void;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function NotifyBell({ employees, selectedEmpId, onSelectEmpId }: NotifyModalProps) {
  const [open, setOpen] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const ua = navigator.userAgent || "";
  const isInAppBrowser = /(FBAN|FBAV|Instagram|WhatsApp|Line|MicroMessenger)/i.test(ua);
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  const iosNeedsInstall = isIos && !isStandalone;
  const pushSupported =
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const permission = pushSupported ? Notification.permission : "denied";

  useEffect(() => {
    if (!pushSupported) return;
    navigator.serviceWorker.getRegistration("/").then(async (reg) => {
      if (!reg) return;
      const sub = await reg.pushManager.getSubscription();
      setSubscribed(Boolean(sub));
    });
  }, [pushSupported, open]);

  const handleSubscribe = async () => {
    if (!selectedEmpId) {
      setStatusMsg("Pick your name first.");
      return;
    }
    setLoading(true);
    setStatusMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setStatusMsg("Permission denied.");
        setLoading(false);
        return;
      }
      const keyRes = await apiFetch<{ enabled: boolean; public_key: string | null }>(
        "/api/push/public-key"
      );
      if (!keyRes.enabled || !keyRes.public_key) {
        setStatusMsg("Push notifications are not configured on the server yet.");
        setLoading(false);
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyRes.public_key) as BufferSource,
      });
      const json = sub.toJSON();
      await apiFetch("/api/push/subscribe", {
        method: "POST",
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: json.keys,
          employee_id: Number(selectedEmpId),
        }),
      });
      setSubscribed(true);
      setStatusMsg("Notifications turned on!");
    } catch (e: unknown) {
      setStatusMsg(e instanceof Error ? e.message : "Failed to subscribe");
    } finally {
      setLoading(false);
    }
  };

  const handleUnsubscribe = async () => {
    setLoading(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await apiFetch("/api/push/unsubscribe", {
          method: "POST",
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setSubscribed(false);
      setStatusMsg("Notifications turned off.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Get notified"
        className="w-11 h-11 rounded-full bg-card text-cream hover:text-lime flex items-center justify-center relative cursor-pointer"
      >
        <Bell className="w-5 h-5" />
        {subscribed && <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-lime" />}
      </button>

      {open &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="notify-modal-title"
            className="fixed inset-0 z-[60] flex items-end md:items-center justify-center md:p-4"
          >
            <div
              onClick={() => setOpen(false)}
              className="fixed inset-0 bg-ink/60"
              aria-hidden="true"
            />
            <div className="relative z-10 bg-card text-cream w-full md:max-w-md rounded-t-[28px] md:rounded-[28px] p-5 pb-[calc(env(safe-area-inset-bottom)+20px)] space-y-4">
              <div className="flex items-center justify-between">
                <h2
                  id="notify-modal-title"
                  className="font-display-upper font-extrabold text-lg text-lime"
                >
                  GET NOTIFIED
                </h2>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close"
                  className="w-11 h-11 flex items-center justify-center text-cream/75 hover:text-cream rounded-full"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-xs text-cream/80">
                Get alerts for poll open, reminders if you haven&apos;t voted, snacks ready, and Fun
                Friday.
              </p>

              {!selectedEmpId && (
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-bold uppercase text-cream/70">
                    PICK YOUR NAME FIRST
                  </span>
                  <NamePicker
                    employees={employees}
                    value={selectedEmpId}
                    onChange={onSelectEmpId}
                  />
                </div>
              )}

              {isInAppBrowser ? (
                <div className="bg-ink rounded-2xl p-4 text-xs space-y-2">
                  <p className="font-bold text-coral">
                    Open this page in Chrome or Safari to turn on notifications.
                  </p>
                  <PillButton
                    fullWidth
                    variant="cream"
                    onClick={() => {
                      navigator.clipboard?.writeText(window.location.href);
                      setStatusMsg("Link copied!");
                    }}
                  >
                    COPY LINK
                  </PillButton>
                </div>
              ) : iosNeedsInstall ? (
                <div className="bg-ink rounded-2xl p-4 text-xs space-y-1.5">
                  <p className="font-bold text-lime">iPhone setup:</p>
                  <p>Tap Share → Add to Home Screen → open Fiesta from your Home Screen → tap Turn on.</p>
                </div>
              ) : !window.isSecureContext ? (
                <div className="bg-ink rounded-2xl p-4 text-xs space-y-2">
                  <p className="font-bold text-coral">
                    Notifications need the secure link (HTTPS).
                  </p>
                  <PillButton
                    fullWidth
                    variant="cream"
                    onClick={() => {
                      navigator.clipboard?.writeText(window.location.href);
                      setStatusMsg("Link copied!");
                    }}
                  >
                    COPY LINK
                  </PillButton>
                </div>
              ) : !pushSupported ? (
                <p className="text-xs text-coral">
                  This browser can&apos;t receive notifications. Try Chrome or Safari.
                </p>
              ) : permission === "denied" ? (
                <p className="text-xs text-coral">
                  Notifications are blocked in your browser settings. Re-enable them for this site
                  to subscribe.
                </p>
              ) : subscribed ? (
                <div className="space-y-2.5">
                  <p className="text-xs font-bold text-lime">Notifications are ON for this device.</p>
                  <details className="bg-ink rounded-2xl p-3 text-xs text-cream/80">
                    <summary className="font-bold cursor-pointer text-cream">
                      Not popping up on your screen?
                    </summary>
                    <p className="mt-2 leading-relaxed">
                      Open your phone&apos;s notification settings for this app or Chrome, set it to
                      Alerting or Pop on screen, and turn off battery saver for it. On iPhone, add
                      the page to the Home Screen and allow banners.
                    </p>
                  </details>
                  <PillButton fullWidth variant="dark" disabled={loading} onClick={handleUnsubscribe}>
                    TURN OFF
                  </PillButton>
                </div>
              ) : (
                <PillButton
                  fullWidth
                  disabled={loading || !selectedEmpId}
                  onClick={handleSubscribe}
                >
                  {loading ? "TURNING ON..." : "TURN ON NOTIFICATIONS"}
                </PillButton>
              )}

              {statusMsg && <p className="text-xs font-bold text-lime text-center">{statusMsg}</p>}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
