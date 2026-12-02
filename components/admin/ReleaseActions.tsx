"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function ReleaseActions({ id, version, yanked }: { id: string; version: string; yanked: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const url = `/api/admin/extensions/${encodeURIComponent(id)}/releases/${encodeURIComponent(version)}`;

  async function call(init: RequestInit) {
    setBusy(true);
    try {
      const res = await fetch(url, init);
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        alert(data.error || `Request failed (${res.status})`);
      }
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="row" style={{ gap: 6 }}>
      <button
        className="btn ghost small"
        disabled={busy}
        onClick={() =>
          call({ method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ yanked: !yanked }) })
        }
      >
        {yanked ? "Restore" : "Yank"}
      </button>
      <button
        className="btn danger small"
        disabled={busy}
        onClick={() => {
          if (confirm(`Permanently delete ${id} ${version}?`)) void call({ method: "DELETE" });
        }}
      >
        Delete
      </button>
    </div>
  );
}
