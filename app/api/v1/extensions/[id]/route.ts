import { errorMessage, fail, json } from "@/lib/http";
import { siteUrl, toRegistryEntry } from "@/lib/registry";
import { getDownloads, getExtension } from "@/lib/store";

export const dynamic = "force-dynamic";

/** GET /api/v1/extensions/<id> - a single registry entry. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const record = await getExtension(decodeURIComponent(id));
    if (!record) return fail(404, "Extension not found");
    const downloads = (await getDownloads([record.id]))[record.id] ?? 0;
    const entry = toRegistryEntry(record, downloads, siteUrl(req));
    if (!entry) return fail(404, "Extension not found");
    return json(entry, 200, { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" });
  } catch (e) {
    return fail(500, errorMessage(e));
  }
}
