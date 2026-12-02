"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

interface Props {
  id: string;
  initial: {
    longDescription: string;
    categories: string[];
    icon: string;
    repository: string;
    verified: boolean;
    published: boolean;
  };
  categorySuggestions: string[];
}

export function ExtensionEditor({ id, initial, categorySuggestions }: Props) {
  const router = useRouter();
  const [longDescription, setLongDescription] = useState(initial.longDescription);
  const [categories, setCategories] = useState(initial.categories.join(", "));
  const [icon, setIcon] = useState(initial.icon);
  const [repository, setRepository] = useState(initial.repository);
  const [verified, setVerified] = useState(initial.verified);
  const [published, setPublished] = useState(initial.published);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const url = `/api/admin/extensions/${encodeURIComponent(id)}`;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ longDescription, categories, icon, repository, verified, published }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || `Save failed (${res.status})`);
      setMessage({ kind: "ok", text: "Saved." });
      router.refresh();
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm(`Delete ${id} and all of its packages? This cannot be undone.`)) return;
    setBusy(true);
    const res = await fetch(url, { method: "DELETE" });
    if (res.ok) {
      router.replace("/admin");
      router.refresh();
    } else {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setMessage({ kind: "error", text: data.error || `Delete failed (${res.status})` });
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="panel">
      <h2>Listing</h2>
      {message && <div className={`notice ${message.kind}`}>{message.text}</div>}

      <div className="row" style={{ gap: 22, marginBottom: 14 }}>
        <label style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--text)", margin: 0 }}>
          <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} /> Published
        </label>
        <label style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--text)", margin: 0 }}>
          <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} /> Verified publisher
        </label>
      </div>

      <div className="field">
        <label htmlFor="cats">Categories</label>
        <input id="cats" type="text" list="cats-list" value={categories} onChange={(e) => setCategories(e.target.value)} placeholder="Editing, Tools" />
        <datalist id="cats-list">
          {categorySuggestions.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>
      <div className="field">
        <label htmlFor="icon">Icon URL (https or data:image)</label>
        <input id="icon" type="text" value={icon} onChange={(e) => setIcon(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="repo">Repository URL</label>
        <input id="repo" type="url" value={repository} onChange={(e) => setRepository(e.target.value)} placeholder="https://github.com/…" />
      </div>
      <div className="field">
        <label htmlFor="long">Long description</label>
        <textarea id="long" value={longDescription} onChange={(e) => setLongDescription(e.target.value)} />
      </div>

      <div className="row">
        <button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
        <span className="spacer" />
        <button className="btn danger" type="button" onClick={remove} disabled={busy}>Delete extension</button>
      </div>
    </form>
  );
}
