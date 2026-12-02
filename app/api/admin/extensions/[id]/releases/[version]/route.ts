import { removePackage } from "@/lib/blob";
import { handleError, HttpError, json } from "@/lib/http";
import { getExtension, saveExtension } from "@/lib/store";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; version: string }> };

async function load(ctx: Ctx) {
  const { id, version } = await ctx.params;
  const record = await getExtension(decodeURIComponent(id));
  const v = decodeURIComponent(version);
  if (!record || !record.releases.some((r) => r.version === v)) throw new HttpError(404, "Release not found");
  return { record, version: v };
}

/** PATCH {yanked?: boolean, notes?: string}: a yanked release disappears from the registry and cannot be downloaded. */
export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const { record, version } = await load(ctx);
    const body = (await req.json().catch(() => null)) as { yanked?: unknown; notes?: unknown } | null;
    if (!body) throw new HttpError(400, "Expected a JSON body");
    const release = record.releases.find((r) => r.version === version)!;
    if (typeof body.yanked === "boolean") release.yanked = body.yanked;
    if (typeof body.notes === "string") release.notes = body.notes.trim().slice(0, 2000);
    record.updatedAt = new Date().toISOString();
    await saveExtension(record);
    return json({ ok: true, release });
  } catch (e) {
    return handleError(e);
  }
}

/** DELETE: permanently removes the release and its package file. */
export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const { record, version } = await load(ctx);
    const release = record.releases.find((r) => r.version === version)!;
    record.releases = record.releases.filter((r) => r.version !== version);
    record.updatedAt = new Date().toISOString();
    await saveExtension(record);
    await removePackage(release.blobUrl).catch(() => undefined);
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
