import { NextResponse } from "next/server";
import { readLocalPackage } from "@/lib/blob";
import { stripPackageExtension } from "@/lib/gratux";
import { errorMessage, fail } from "@/lib/http";
import { getExtension, incrementDownloads } from "@/lib/store";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/packages/<id>/<version>.gxpkg (.gxp is still accepted)
 *
 * Counts the download, then redirects to the package in Cloudflare R2. The app
 * verifies the sha256 from the registry, so the storage host does not need to
 * be trusted. Yanked releases and unpublished extensions return 404.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string; version: string }> }) {
  try {
    const { id, version: rawVersion } = await ctx.params;
    const version = stripPackageExtension(decodeURIComponent(rawVersion));
    const record = await getExtension(decodeURIComponent(id));
    const release = record?.releases.find((r) => r.version === version);
    if (!record || !record.published || !release || release.yanked) return fail(404, "Package not found");

    await incrementDownloads(record.id).catch(() => undefined);

    if (release.blobUrl.startsWith("local:")) {
      const bytes = await readLocalPackage(release.blobUrl);
      if (!bytes) return fail(404, "Package file is missing on this server");
      return new NextResponse(new Uint8Array(bytes), {
        headers: {
          "Content-Type": "application/zip",
          "Content-Disposition": `attachment; filename="${record.id}-${release.version}.gxpkg"`,
          "Content-Length": String(bytes.byteLength),
        },
      });
    }
    return NextResponse.redirect(release.blobUrl, 302);
  } catch (e) {
    return fail(500, errorMessage(e));
  }
}
