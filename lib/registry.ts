import { compareVersions, PACKAGE_EXTENSION } from "./gratux.ts";
import type { ExtensionRecord, RegistryEntry } from "./types.ts";

/**
 * Public base URL used for absolute package links. Set SITE_URL on Vercel so
 * preview deployments do not leak their own host into the registry.
 */
export function siteUrl(req?: Request): string {
  const configured = process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/+$/, "");
  if (req) {
    try {
      return new URL(req.url).origin;
    } catch {
      /* fall through */
    }
  }
  return "https://gratux.studic.in";
}

export function packageUrl(base: string, id: string, version: string): string {
  return `${base.replace(/\/+$/, "")}/api/v1/packages/${encodeURIComponent(id)}/${encodeURIComponent(version)}${PACKAGE_EXTENSION}`;
}

/** Releases visible to the app: not yanked, newest first. */
export function activeReleases(record: ExtensionRecord) {
  return record.releases.filter((r) => !r.yanked).sort((a, b) => compareVersions(b.version, a.version));
}

/**
 * Converts a stored extension into the entry format of the app's bundled
 * registry.json (read by LocalAssetRegistryProvider.parse). Drafts and
 * extensions without a live release are not listed.
 */
export function toRegistryEntry(record: ExtensionRecord, downloads: number, base: string): RegistryEntry | null {
  if (!record.published) return null;
  const releases = activeReleases(record);
  const latest = releases[0];
  if (!latest) return null;
  return {
    id: record.id,
    name: record.name,
    description: record.description,
    version: latest.version,
    publisher: record.publisher,
    type: latest.type,
    sdk: latest.sdk || "*",
    categories: record.categories,
    permissions: latest.permissions,
    icon: record.icon,
    verified: record.verified,
    downloads,
    longDescription: record.longDescription,
    repository: record.repository,
    releases: releases.map((r) => ({
      version: r.version,
      package: packageUrl(base, record.id, r.version),
      hash: r.hash,
      notes: r.notes,
      date: r.date,
    })),
  };
}
