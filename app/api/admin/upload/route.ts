import { handleError, HttpError, json } from "@/lib/http";
import { publishPackage } from "@/lib/publish";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Vercel serverless functions accept request bodies up to 4.5 MB. */
const MAX_UPLOAD_BYTES = 4_400_000;

/**
 * POST /api/admin/upload (multipart): file=<.gxpkg|.gxp>, notes?, categories?, publish?
 * Validates the package with the app's own rules, stores it and creates or
 * updates the extension. Listing metadata embedded in gratux.json (categories,
 * repository, icon, longDescription) is used when the form does not override it.
 */
export async function POST(req: Request) {
  try {
    const form = await req.formData().catch(() => null);
    if (!form) throw new HttpError(400, "Expected a multipart form upload");
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "Choose a .gxpkg file to upload");
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new HttpError(413, `File is ${(file.size / 1024 / 1024).toFixed(1)} MB; uploads through the admin panel are limited to 4.4 MB`);
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await publishPackage(bytes, {
      notes: String(form.get("notes") ?? ""),
      categories: String(form.get("categories") ?? ""),
      publish: form.get("publish") !== "off",
    });
    return json({
      ok: true,
      id: result.record.id,
      version: result.release.version,
      hash: result.release.hash,
      created: result.created,
      published: result.record.published,
      warnings: result.warnings,
    });
  } catch (e) {
    return handleError(e);
  }
}
