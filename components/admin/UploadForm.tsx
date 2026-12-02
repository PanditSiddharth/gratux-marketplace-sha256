"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

interface UploadResult {
  ok?: boolean;
  error?: string;
  id?: string;
  version?: string;
  hash?: string;
  created?: boolean;
  published?: boolean;
  warnings?: string[];
}

export function UploadForm({ categories }: { categories: string[] }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<UploadResult | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (!data.get("publish")) data.set("publish", "off");
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/admin/upload", { method: "POST", body: data });
      const body = (await res.json().catch(() => ({}))) as UploadResult;
      setResult(res.ok ? body : { error: body.error || `Upload failed (${res.status})` });
      if (res.ok) {
        formRef.current?.reset();
        router.refresh();
      }
    } catch (err) {
      setResult({ error: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} className="panel">
      <h2>Upload a package</h2>
      <p style={{ color: "var(--muted)" }}>
        A <code>.gxpkg</code> (legacy <code>.gxp</code> also works) is a zip with <code>gratux.json</code> at its root. It is checked with the same rules as the app. The extension id, name, version, permissions and listing metadata are read from the manifest.
      </p>

      {result?.error && <div className="notice error">{result.error}</div>}
      {result?.ok && (
        <div className="notice ok">
          {result.created ? "Created" : "Added"} <b>{result.id}</b> {result.version}
          {result.published ? "" : " (not published yet)"}.
          <div className="mono" style={{ wordBreak: "break-all", marginTop: 4 }}>{result.hash}</div>
          {result.warnings?.map((w) => (
            <div key={w} style={{ color: "var(--warn)" }}>Warning: {w}</div>
          ))}
        </div>
      )}

      <div className="field">
        <label htmlFor="file">Package (.gxpkg, .gxp)</label>
        <input id="file" name="file" type="file" accept=".gxpkg,.gxp,.zip,application/zip" required />
        <div className="hint">Up to 4.4 MB through the admin panel.</div>
      </div>
      <div className="field">
        <label htmlFor="notes">Release notes</label>
        <input id="notes" name="notes" type="text" maxLength={2000} placeholder="What changed in this version" />
      </div>
      <div className="field">
        <label htmlFor="categories">Categories (new extensions)</label>
        <input id="categories" name="categories" type="text" list="cat-list" placeholder="Editing, Tools" />
        <datalist id="cat-list">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <div className="hint">Comma separated. Ignored when the extension already exists.</div>
      </div>
      <div className="field">
        <label style={{ display: "flex", gap: 8, alignItems: "center", color: "var(--text)" }}>
          <input type="checkbox" name="publish" defaultChecked /> Publish new extensions immediately
        </label>
      </div>
      <button className="btn" type="submit" disabled={busy}>{busy ? "Uploading…" : "Upload"}</button>
    </form>
  );
}
