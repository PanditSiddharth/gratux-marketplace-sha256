import { removePackage, storePackage } from "./blob.ts";
import { compareVersions, normalizeCategories } from "./gratux.ts";
import { HttpError } from "./errors.ts";
import { inspectPackage, PackageError } from "./package.ts";
import { getExtension, saveExtension } from "./store.ts";
import type { ExtensionRecord, ReleaseRecord } from "./types.ts";

export interface PublishOptions {
  notes?: string;
  /** Publish a brand-new extension right away (default true). Existing extensions keep their state. */
  publish?: boolean;
  categories?: unknown;
}

/** Only public image references make sense in a listing. */
function imageRef(value: string): string {
  return /^(https?:\/\/|data:image\/)/i.test(value) ? value : "";
}

function httpUrl(value: string): string {
  if (!value) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : "";
  } catch {
    return "";
  }
}

export async function publishPackage(bytes: Uint8Array, options: PublishOptions = {}) {
  let inspected;
  try {
    inspected = inspectPackage(bytes);
  } catch (e) {
    if (e instanceof PackageError) throw new HttpError(422, e.message);
    throw e;
  }
  const { manifest, hash, size, warnings } = inspected;

  const existing = await getExtension(manifest.id);
  if (existing) {
    if (existing.publisher !== manifest.publisher) {
      throw new HttpError(409, `Publisher mismatch: ${manifest.id} belongs to '${existing.publisher}', the package says '${manifest.publisher}'`);
    }
    if (existing.releases.some((r) => r.version === manifest.version)) {
      throw new HttpError(409, `Version ${manifest.version} of ${manifest.id} already exists. Bump the version in gratux.json.`);
    }
  }

  const blobUrl = await storePackage(manifest.id, manifest.version, bytes);
  const now = new Date().toISOString();
  const release: ReleaseRecord = {
    version: manifest.version,
    hash,
    size,
    blobUrl,
    date: now.slice(0, 10),
    notes: (options.notes ?? "").trim().slice(0, 2000),
    permissions: manifest.permissions,
    sdk: manifest.engines.gratux?.trim() || "*",
    type: manifest.type,
    yanked: false,
  };

  const requestedCategories = normalizeCategories(options.categories);
  const manifestCategories = manifest.categories.slice(0, 8);
  const manifestRepository = httpUrl(manifest.repository);
  const manifestIcon = imageRef(manifest.icon);

  let record: ExtensionRecord;
  if (existing) {
    record = { ...existing, releases: [...existing.releases, release], updatedAt: now };
    // Name and description follow the newest version, like the app shows them.
    const newest = record.releases.reduce((a, b) => (compareVersions(b.version, a.version) > 0 ? b : a));
    if (newest.version === release.version) {
      record.name = manifest.name;
      record.description = manifest.description;
    }
    // Fill listing fields that were never set; never overwrite admin edits.
    if (!record.longDescription && manifest.longDescription) record.longDescription = manifest.longDescription.slice(0, 20000);
    if (record.categories.length === 0 && manifestCategories.length) record.categories = manifestCategories;
    if (!record.repository && manifestRepository) record.repository = manifestRepository;
    if (!record.icon && manifestIcon) record.icon = manifestIcon;
  } else {
    record = {
      id: manifest.id,
      publisher: manifest.publisher,
      name: manifest.name,
      description: manifest.description,
      longDescription: manifest.longDescription.slice(0, 20000),
      categories: requestedCategories.length ? requestedCategories : manifestCategories,
      icon: manifestIcon,
      repository: manifestRepository,
      verified: false,
      published: options.publish !== false,
      createdAt: now,
      updatedAt: now,
      releases: [release],
    };
  }

  try {
    await saveExtension(record);
  } catch (e) {
    await removePackage(blobUrl).catch(() => undefined);
    throw e;
  }
  return { record, release, warnings, created: !existing };
}
