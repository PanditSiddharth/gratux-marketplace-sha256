import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { MANIFEST_SCHEMA_VERSION } from "@/lib/gratux";
import { errorMessage, fail } from "@/lib/http";
import { siteUrl, toRegistryEntry } from "@/lib/registry";
import { getDownloads, listExtensions } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/registry[?q=text&category=Name]
 *
 * Same JSON as the app's bundled assets/extensions/registry.json, so the app
 * parses it with LocalAssetRegistryProvider.parse unchanged. Package links are
 * absolute https URLs; hashes are sha256 of the .gxpkg bytes.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const category = (url.searchParams.get("category") || "").trim();
    const base = siteUrl(req);

    const records = (await listExtensions()).filter((r) => r.published);
    const downloads = await getDownloads(records.map((r) => r.id));

    const extensions = records
      .map((r) => toRegistryEntry(r, downloads[r.id] ?? 0, base))
      .filter((e): e is NonNullable<typeof e> => e !== null)
      .filter((e) => !category || e.categories.includes(category))
      .filter((e) => !q || [e.name, e.id, e.description, e.publisher].some((s) => s.toLowerCase().includes(q)));

    const body = JSON.stringify({
      schemaVersion: MANIFEST_SCHEMA_VERSION,
      generatedAt: new Date().toISOString(),
      extensions,
    });

    // The ETag ignores generatedAt and the download counter, so unchanged catalogues return 304.
    const etag =
      '"' +
      createHash("sha1")
        .update(JSON.stringify(extensions.map((e) => ({ ...e, downloads: 0 }))))
        .digest("hex") +
      '"';
    const headers = {
      ETag: etag,
      "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
    };
    if (req.headers.get("if-none-match") === etag) return new NextResponse(null, { status: 304, headers });
    return new NextResponse(body, { status: 200, headers: { ...headers, "Content-Type": "application/json; charset=utf-8" } });
  } catch (e) {
    return fail(500, errorMessage(e));
  }
}
