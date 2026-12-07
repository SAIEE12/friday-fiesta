import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Pencil, X } from "lucide-react";
import { PillButton } from "./ui/PillButton";

interface ShareModalProps {
  open: boolean;
  initialMessage: string;
  realUrl?: string;
  placeholderUrl?: string;
  onClose: () => void;
  onShared: (toastMsg: string) => void;
}

function copyTextSync(text: string): boolean {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function renderWhatsAppFormatted(text: string) {
  return text.split("\n").map((line, li) => (
    <Fragment key={li}>
      {line.split(/(\*[^*]+\*|https?:\/\/\S+)/g).map((part, pi) => {
        if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
          return <strong key={pi}>{part.slice(1, -1)}</strong>;
        }
        if (/^https?:\/\//.test(part)) {
          return (
            <span key={pi} className="underline text-lime break-all">
              {part}
            </span>
          );
        }
        return <Fragment key={pi}>{part}</Fragment>;
      })}
      {li < text.split("\n").length - 1 && <br />}
    </Fragment>
  ));
}

export function ShareModal({
  open,
  initialMessage,
  realUrl = "",
  placeholderUrl = "",
  onClose,
  onShared,
}: ShareModalProps) {
  const [message, setMessage] = useState(initialMessage);
  const [usingRealLink, setUsingRealLink] = useState(false);
  const [editing, setEditing] = useState(false);
  const [modalToast, setModalToast] = useState<{ text: string; tone: "lime" | "coral" | "cream" } | null>(null);
  const [checklist, setChecklist] = useState<{ copied: boolean; qr: boolean; wa: boolean } | null>(null);
  const [qrBlob, setQrBlob] = useState<Blob | null>(null);
  const [nativeSupport, setNativeSupport] = useState<{ supported: boolean; reason: string }>({
    supported: false,
    reason: "Checking...",
  });
  const touchStartY = useRef<number | null>(null);

  // Pre-generate 1024x1024 QR PNG with white quiet zone + "Scan to vote" caption
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/qr", { credentials: "include" });
        const rawBlob = await res.blob();
        const img = new Image();
        const url = URL.createObjectURL(rawBlob);
        img.onload = () => {
          URL.revokeObjectURL(url);
          const canvas = document.createElement("canvas");
          canvas.width = 1024;
          canvas.height = 1024;
          const ctx = canvas.getContext("2d")!;
          ctx.fillStyle = "#F5F0E6";
          ctx.fillRect(0, 0, 1024, 1024);
          ctx.drawImage(img, 112, 72, 800, 800);
          ctx.fillStyle = "#0E0E10";
          ctx.font = '800 36px "Unbounded", sans-serif';
          ctx.textAlign = "center";
          ctx.fillText("SCAN TO VOTE", 512, 950);
          canvas.toBlob((b) => {
            if (!cancelled && b) {
              setQrBlob(b);
              const nav = navigator as Navigator & {
                canShare?: (data: { files?: File[] }) => boolean;
              };
              if (!window.isSecureContext) {
                setNativeSupport({ supported: false, reason: "Needs HTTPS" });
              } else if (typeof nav.share !== "function" || typeof nav.canShare !== "function") {
                setNativeSupport({ supported: false, reason: "Not supported on this browser" });
              } else {
                const testFile = new File([b], "fiesta-qr.png", { type: "image/png" });
                setNativeSupport(
                  nav.canShare({ files: [testFile] })
                    ? { supported: true, reason: "One-tap share ready" }
                    : { supported: false, reason: "Not supported on this browser" }
                );
              }
            }
          }, "image/png");
        };
        img.src = url;
      } catch {
        if (!cancelled) setNativeSupport({ supported: false, reason: "QR load failed" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    setMessage(initialMessage);
    setUsingRealLink(false);
    setEditing(false);
    setChecklist(null);
    setModalToast(null);
  }, [initialMessage, open]);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const showToast = (text: string, tone: "lime" | "coral" | "cream" = "lime") => {
    setModalToast({ text, tone });
    setTimeout(() => setModalToast(null), 4000);
  };

  const handleCopy = async (): Promise<boolean> => {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(message);
        return true;
      } catch {
        // fallback below
      }
    }
    return copyTextSync(message);
  };

  const handleDownloadQr = async (): Promise<boolean> => {
    try {
      const res = await fetch("/api/admin/qr", { credentials: "include" });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "fiesta-qr.png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return true;
    } catch {
      return false;
    }
  };

  const openWhatsApp = () => {
    const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
    const waUrl = isMobile
      ? `https://wa.me/?text=${encodeURIComponent(message)}`
      : `https://web.whatsapp.com/send?text=${encodeURIComponent(message)}`;
    const a = document.createElement("a");
    a.href = waUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleShare = async () => {
    const nav = navigator as Navigator & {
      canShare?: (data: { files?: File[] }) => boolean;
    };

    if (nativeSupport.supported && qrBlob) {
      try {
        const file = new File([qrBlob], "fiesta-qr.png", { type: "image/png" });
        await nav.share({ text: message, files: [file] });
        fetch("/api/admin/share-log", { method: "POST", credentials: "include" }).catch(() => {});
        onShared("Shared with QR!");
        onClose();
        return;
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") {
          showToast("Share cancelled", "cream");
          return;
        }
      }
    }

    // Plain HTTP / Desktop fallback: run copy & WhatsApp synchronously first
    const copied = copyTextSync(message);
    openWhatsApp();
    const qrOk = await handleDownloadQr();
    setChecklist({ copied, qr: qrOk, wa: true });

    fetch("/api/admin/share-log", { method: "POST", credentials: "include" }).catch(() => {});
    if (!copied) {
      showToast("Clipboard blocked on http. Tap Copy message.", "coral");
    } else {
      showToast("Message copied. Attach the downloaded QR in WhatsApp.", "lime");
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      className="fixed inset-0 z-[60] flex items-end md:items-center justify-center md:p-4"
    >
      <div onClick={onClose} className="fixed inset-0 bg-ink/60" aria-hidden="true" />

      <div className="relative z-10 bg-card text-cream w-full md:max-w-[520px] rounded-t-[28px] md:rounded-[28px] max-h-[calc(100dvh-24px)] flex flex-col overflow-hidden">
        {/* Sticky Header */}
        <div
          onTouchStart={(e) => {
            touchStartY.current = e.touches[0].clientY;
          }}
          onTouchEnd={(e) => {
            if (
              touchStartY.current !== null &&
              e.changedTouches[0].clientY - touchStartY.current > 50
            ) {
              onClose();
            }
            touchStartY.current = null;
          }}
          className="px-5 pt-3 pb-3 border-b border-cream/10 shrink-0"
        >
          <div className="md:hidden flex justify-center pb-2">
            <span className="w-10 h-1 rounded-full bg-cream/30" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <h2
              id="share-modal-title"
              className="font-display-upper font-extrabold text-lg text-lime truncate"
            >
              SHARE TO WHATSAPP
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-11 h-11 flex items-center justify-center text-cream/75 hover:text-cream rounded-full shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Top Toast */}
        {modalToast && (
          <div
            role="status"
            aria-live="polite"
            className={`mx-5 mt-3 px-4 py-2.5 rounded-2xl text-xs font-bold ${
              modalToast.tone === "lime"
                ? "bg-lime text-ink"
                : modalToast.tone === "coral"
                ? "bg-coral text-ink"
                : "bg-cream text-ink"
            }`}
          >
            {modalToast.text}
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-cream/70">
              {editing ? "Edit message (this send only)" : "WhatsApp preview"}
            </span>
            <button
              type="button"
              onClick={() => setEditing((e) => !e)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-lime min-h-[36px] px-2"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{editing ? "Preview" : "Edit"}</span>
            </button>
          </div>

          {editing ? (
            <textarea
              rows={6}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              style={{
                fontFamily: '"DM Sans", "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif',
              }}
              className="w-full bg-ink text-cream border border-cream/25 rounded-2xl p-3.5 text-sm leading-relaxed"
            />
          ) : (
            <div
              style={{
                fontFamily: '"DM Sans", "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif',
              }}
              className="bg-ink text-cream rounded-2xl rounded-tl-sm p-4 text-sm leading-relaxed border border-cream/10"
            >
              {renderWhatsAppFormatted(message)}
            </div>
          )}

          {placeholderUrl && realUrl && placeholderUrl !== realUrl && (
            <div className="border-2 border-coral rounded-2xl p-3 text-xs flex items-center justify-between gap-3">
              <span className="text-cream/90">
                The message shows a placeholder link. Attach the QR so people can open the app.
              </span>
              <button
                type="button"
                onClick={() => {
                  const nextReal = !usingRealLink;
                  setUsingRealLink(nextReal);
                  setMessage((m) =>
                    nextReal
                      ? m.replace(placeholderUrl, realUrl)
                      : m.replace(realUrl, placeholderUrl)
                  );
                }}
                className="shrink-0 font-bold text-lime underline underline-offset-4 whitespace-nowrap min-h-[36px]"
              >
                {usingRealLink ? "Use placeholder" : "Use real link"}
              </button>
            </div>
          )}

          {/* QR Card */}
          <div className="flex items-center gap-4 bg-cream text-ink rounded-2xl p-3.5">
            <img src="/api/admin/qr" alt="Fiesta QR" className="w-20 h-20 rounded-xl shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-display-upper font-extrabold text-xs">QR CODE READY</p>
              <span
                className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full mt-1 border ${
                  nativeSupport.supported
                    ? "bg-lime text-ink border-ink/20"
                    : "bg-cream text-ink border-ink/25"
                }`}
              >
                {nativeSupport.reason}
              </span>
              {!nativeSupport.supported && (
                <p className="text-xs opacity-75 mt-1">
                  Copy, download, and attach the QR in WhatsApp.
                </p>
              )}
              <button
                type="button"
                onClick={handleDownloadQr}
                className="block text-xs font-bold underline underline-offset-4 mt-1.5 min-h-[32px]"
              >
                Download
              </button>
            </div>
          </div>

          {checklist && (
            <div className="bg-ink rounded-2xl p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center gap-2">
                <Check className={`w-4 h-4 ${checklist.copied ? "text-lime" : "text-coral"}`} />
                <span>{checklist.copied ? "Message copied" : "Copy failed — tap Copy message"}</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className={`w-4 h-4 ${checklist.qr ? "text-lime" : "text-coral"}`} />
                <span>{checklist.qr ? "QR saved to downloads" : "QR download failed"}</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-lime" />
                <span>WhatsApp opened</span>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="p-4 pb-[calc(env(safe-area-inset-bottom)+16px)] border-t border-cream/10 bg-card space-y-2.5 shrink-0">
          <PillButton fullWidth onClick={handleShare}>
            SHARE ON WHATSAPP →
          </PillButton>
          <div className="grid grid-cols-2 gap-2.5">
            <PillButton
              variant="dark"
              className="h-12 text-xs whitespace-nowrap px-3"
              onClick={async () => {
                const ok = await handleCopy();
                showToast(ok ? "Message copied!" : "Copy failed", ok ? "lime" : "coral");
              }}
            >
              COPY TEXT
            </PillButton>
            <PillButton
              variant="cream"
              className="h-12 text-xs whitespace-nowrap px-3"
              onClick={async () => {
                const ok = await handleDownloadQr();
                showToast(ok ? "QR downloaded!" : "Download failed", ok ? "lime" : "coral");
              }}
            >
              SAVE QR
            </PillButton>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
