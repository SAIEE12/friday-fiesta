import { useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../lib/api";
import { PinPad } from "../components/ui/PinPad";

interface AdminPinPageProps {
  onSuccess: () => void;
}

export function AdminPinPage({ onSuccess }: AdminPinPageProps) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (pin.length < 4 || loading) return;
    setLoading(true);
    setError(null);
    try {
      await apiFetch("/api/admin/login", {
        method: "POST",
        body: JSON.stringify({ pin }),
      });
      onSuccess();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Invalid PIN";
      setError(msg);
      setPin("");
      setShake(true);
      setTimeout(() => setShake(false), 400);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-ink text-cream flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[340px] text-center space-y-6">
        <div>
          <Link
            to="/"
            className="text-xs text-cream/60 hover:text-cream underline underline-offset-4"
          >
            ← Back to Poll
          </Link>
          <h1 className="font-display-upper font-extrabold text-[44px] leading-none mt-4">
            ADMIN<span className="text-lime">.</span>
          </h1>
          <p className="text-sm text-cream/70 mt-2">Enter your 4–6 digit PIN</p>
        </div>

        <PinPad
          pin={pin}
          onChange={setPin}
          onSubmit={handleSubmit}
          shake={shake}
          disabled={loading}
        />

        {error && (
          <p
            role="alert"
            className="text-sm font-medium text-coral bg-card rounded-2xl px-4 py-2.5"
          >
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
