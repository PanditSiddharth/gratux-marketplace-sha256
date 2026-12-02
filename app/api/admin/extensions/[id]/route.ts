import { removePackage } from "@/lib/blob";
import { normalizeCategories } from "@/lib/gratux";
import { handleError, HttpError, json } from "@/lib/http";
import { deleteExtension, getExtension, saveExtension } from "@/lib/store";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function load(ctx: Ctx) {
  const { id } = await ctx.params;
  const record = await getExtension(decodeURIComponent(id));
  if (!record) throw new HttpError(404, "Extension not found");
  return record;
}

const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

function checkUrl(value: string, label: string): string {
  if (!value) return "";
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    return u.toString();
  } catch {
    throw new HttpError(422, `${label} must be an http(s) URL`);
  }
}

/** PATCH: listing metadata and visibility. Name, description and permissions come from the package. */
export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const record = await load(ctx);
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) throw new HttpError(400, "Expected a JSON body");

    if ("longDescription" in body) record.longDescription = text(body.longDescription, 20000);
    if ("categories" in body) record.categories = normalizeCategories(body.categories);
    if ("icon" in body) {
      const icon = text(body.icon, 2000);
      record.icon = icon && !/^(https?:\/\/|data:image\/)/.test(icon) ? checkUrl(icon, "Icon") : icon;
    }
    if ("repository" in body) record.repository = checkUrl(text(body.repository, 500), "Repository");
    if ("verified" in body) record.verified = body.verified === true;
    if ("published" in body) record.published = body.published === true;
    record.updatedAt = new Date().toISOString();

    await saveExtension(record);
    return json({ ok: true, extension: record });
  } catch (e) {
    return handleError(e);
  }
}

/** DELETE: removes the extension and every stored package. */
export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const record = await load(ctx);
    await Promise.all(record.releases.map((r) => removePackage(r.blobUrl).catch(() => undefined)));
    await deleteExtension(record.id);
    return json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
