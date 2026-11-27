"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function PipelineTriggerButton() {
  const router = useRouter();
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleRun() {
    setBusy(true);
    setStatus("Starting pipeline...");
    try {
      const res = await fetch("/api/pipeline/run", { method: "POST" });
      const data = await res.json();
      if (res.status === 202) {
        setStatus("Pipeline started in background (~60-90s). Refresh to see updated run.");
        setTimeout(() => router.refresh(), 5000);
      } else if (res.status === 409) {
        setStatus("A pipeline run is already in progress.");
      } else {
        setStatus(data.error || "Failed to start pipeline");
      }
    } catch {
      setStatus("Network error starting pipeline");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
      <button
        onClick={handleRun}
        disabled={busy}
        className="px-4 py-2 rounded-lg bg-leaf text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
      >
        {busy ? "Starting..." : "Run Pipeline Now"}
      </button>
      {status && <span className="text-xs font-mono text-stale">{status}</span>}
    </div>
  );
}
