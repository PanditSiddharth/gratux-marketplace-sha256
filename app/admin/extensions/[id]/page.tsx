import Link from "next/link";
import { notFound } from "next/navigation";
import { ExtensionEditor } from "@/components/admin/ExtensionEditor";
import { ReleaseActions } from "@/components/admin/ReleaseActions";
import { CATEGORY_SUGGESTIONS, compareVersions } from "@/lib/gratux";
import { getDownloads, getExtension } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit extension" };

export default async function AdminExtensionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const record = await getExtension(decodeURIComponent(id)).catch(() => null);
  if (!record) notFound();
  const downloads = (await getDownloads([record.id]))[record.id] ?? 0;
  const releases = [...record.releases].sort((a, b) => compareVersions(b.version, a.version));

  return (
    <main className="container page">
      <p><Link href="/admin">← Admin</Link></p>
      <div className="row" style={{ marginBottom: 16 }}>
        <h1 style={{ margin: 0 }}>{record.name}</h1>
        <span className="mono" style={{ color: "var(--muted)" }}>{record.id}</span>
        {record.published && <Link href={`/extensions/${encodeURIComponent(record.id)}`}>View public page ↗</Link>}
      </div>
      <p style={{ color: "var(--muted)" }}>
        {record.description || "No description."} · {downloads.toLocaleString("en-US")} downloads. Name, description and permissions come from the newest package; upload a new version to change them.
      </p>

      <ExtensionEditor
        id={record.id}
        categorySuggestions={CATEGORY_SUGGESTIONS}
        initial={{
          longDescription: record.longDescription,
          categories: record.categories,
          icon: record.icon,
          repository: record.repository,
          verified: record.verified,
          published: record.published,
        }}
      />

      <div className="panel">
        <h2>Releases</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Version</th><th>Date</th><th>Permissions</th><th>SHA-256</th><th></th></tr>
            </thead>
            <tbody>
              {releases.map((r) => (
                <tr key={r.version}>
                  <td>
                    <b>{r.version}</b> {r.yanked && <span className="tag danger">Yanked</span>}
                    {r.notes && <div style={{ color: "var(--muted)" }}>{r.notes}</div>}
                  </td>
                  <td>{r.date}</td>
                  <td>{r.permissions.length ? r.permissions.join(", ") : "none"}</td>
                  <td className="mono" style={{ wordBreak: "break-all" }}>{r.hash.slice(0, 19)}…</td>
                  <td><ReleaseActions id={record.id} version={r.version} yanked={r.yanked} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
