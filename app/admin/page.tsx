import Link from "next/link";
import { UploadForm } from "@/components/admin/UploadForm";
import { LogoutButton } from "@/components/admin/LogoutButton";
import { CATEGORY_SUGGESTIONS, compareVersions } from "@/lib/gratux";
import { errorMessage } from "@/lib/http";
import { getDownloads, listExtensions } from "@/lib/store";
import type { ExtensionRecord } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin" };

export default async function AdminPage() {
  let records: ExtensionRecord[] = [];
  let downloads: Record<string, number> = {};
  let problem = "";
  try {
    records = await listExtensions();
    downloads = await getDownloads(records.map((r) => r.id));
  } catch (e) {
    problem = errorMessage(e);
  }

  const total = Object.values(downloads).reduce((a, b) => a + b, 0);
  const categories = [...new Set([...CATEGORY_SUGGESTIONS, ...records.flatMap((r) => r.categories)])];

  return (
    <main className="container page">
      <div className="row" style={{ marginBottom: 18 }}>
        <h1 style={{ margin: 0 }}>Admin</h1>
        <span className="spacer" />
        <LogoutButton />
      </div>

      {problem && <div className="notice error">{problem}</div>}

      <div className="stats">
        <div className="stat"><b>{records.length}</b><span>Extensions</span></div>
        <div className="stat"><b>{records.filter((r) => r.published).length}</b><span>Published</span></div>
        <div className="stat"><b>{records.reduce((n, r) => n + r.releases.length, 0)}</b><span>Releases</span></div>
        <div className="stat"><b>{total.toLocaleString("en-US")}</b><span>Downloads</span></div>
      </div>

      <UploadForm categories={categories} />

      <div className="panel">
        <h2>Extensions</h2>
        {records.length === 0 ? (
          <p style={{ color: "var(--muted)", margin: 0 }}>Nothing uploaded yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Extension</th><th>Latest</th><th className="hide-sm">Downloads</th><th>Status</th></tr>
              </thead>
              <tbody>
                {records.map((r) => {
                  const live = r.releases.filter((x) => !x.yanked).sort((a, b) => compareVersions(b.version, a.version))[0];
                  return (
                    <tr key={r.id}>
                      <td>
                        <Link href={`/admin/extensions/${encodeURIComponent(r.id)}`}><b>{r.name}</b></Link>
                        <div className="mono" style={{ color: "var(--muted)" }}>{r.id}</div>
                      </td>
                      <td>{live ? live.version : "—"}</td>
                      <td className="hide-sm">{(downloads[r.id] ?? 0).toLocaleString("en-US")}</td>
                      <td>
                        <span className={r.published && live ? "tag ok" : "tag warn"}>{r.published ? (live ? "Published" : "No live release") : "Draft"}</span>{" "}
                        {r.verified && <span className="tag ok">Verified</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
