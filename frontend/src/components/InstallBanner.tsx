import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "fiesta_install_dismissed";

export function InstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISS_KEY) === "1");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setStatusMsg(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  if (isStandalone || dismissed) return null;

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
      }
      return;
    }
    if (!window.isSecureContext) {
      setStatusMsg("Needs HTTPS to install.");
    } else {
      setStatusMsg("Use browser menu → Install app.");
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    localStorage.setItem(DISMISS_KEY, "1");
  };

  return (
    <div className="max-w-[430px] mx-auto px-4 pt-2">
      <div className="bg-card text-cream rounded-2xl px-4 py-2.5 border border-cream/15 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display-upper font-extrabold text-xs text-lime truncate">
            INSTALL FIESTA APP
          </p>
          {statusMsg && (
            <p className="text-[11px] text-coral mt-0.5">{statusMsg}</p>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleInstall}
            className="bg-lime text-ink font-display-upper font-extrabold text-xs px-3.5 py-2 rounded-full inline-flex items-center gap-1.5 min-h-[40px]"
          >
            <Download className="w-3.5 h-3.5" />
            INSTALL
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss install prompt"
            className="p-2 text-cream/60 hover:text-cream min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
