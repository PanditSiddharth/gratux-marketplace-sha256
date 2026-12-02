/**
 * Imports every package listed in the app's bundled registry.json into the
 * marketplace. This is how the five new sample packages (and any future bundled
 * package) get listed on gratux.studic.in without uploading them one by one.
 *
 * Usage:
 *   npm run import:bundled
 *   npm run import:bundled -- --registry ../gratux/app/src/main/assets/extensions/registry.json
 *   npm run import:bundled -- --dry-run
 *
 * Storage is the same as the app: MongoDB (Mongoose) for metadata and
 * Cloudflare R2 for package bytes when those env variables are set, otherwise
 * ./.data locally. Importing directly also bypasses the 4.4 MB admin-panel
 * upload limit (the app still enforces its 32 MB limit).
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { disconnectMongo } from "../lib/db.ts";
import { needsR2Migration, storePackage } from "../lib/blob.ts";
import { publishPackage } from "../lib/publish.ts";
import { getExtension, saveExtension } from "../lib/store.ts";

/** Load .env files for CLI use; Next.js does this automatically for the app. */
function loadDotEnv(): void {
  for (const file of [".env.local", ".env"]) {
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || process.env[key] !== undefined) continue;
      let value = line.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      process.env[key] = value;
    }
  }
}

loadDotEnv();

interface BundledRelease {
  version: string;
  package: string;
  hash?: string;
  notes?: string;
  date?: string;
}

interface BundledEntry {
  id: string;
  name?: string;
  description?: string;
  longDescription?: string;
  categories?: string[];
  repository?: string;
  icon?: string;
  verified?: boolean;
  releases?: BundledRelease[];
}

interface BundledRegistry {
  extensions?: BundledEntry[];
}

const here = dirname(fileURLToPath(import.meta.url));
const defaultRegistry = resolve(here, "../../gratux/app/src/main/assets/extensions/registry.json");

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const dryRun = process.argv.includes("--dry-run");
const registryPath = resolve(argValue("--registry") || process.env.GRATUX_BUNDLED_REGISTRY || defaultRegistry);
const assetsDir = dirname(dirname(registryPath));

function packagePath(location: string): string | null {
  if (!location.startsWith("asset:")) return null;
  // asset: paths are relative to app/src/main/assets, not to registry.json.
  return join(assetsDir, location.slice("asset:".length));
}

function sha256(bytes: Uint8Array): string {
  return "sha256:" + createHash("sha256").update(bytes).digest("hex");
}

async function applyListingMetadata(entry: BundledEntry, id: string): Promise<void> {
  const record = await getExtension(id);
  if (!record) return;
  if (entry.longDescription) record.longDescription = entry.longDescription.slice(0, 20000);
  if (entry.categories?.length) record.categories = entry.categories.slice(0, 8);
  if (entry.repository) record.repository = entry.repository;
  if (entry.icon) record.icon = entry.icon;
  if (typeof entry.verified === "boolean") record.verified = entry.verified;
  record.updatedAt = new Date().toISOString();
  if (!dryRun) await saveExtension(record);
}

async function main() {
  const raw = JSON.parse(await readFile(registryPath, "utf8")) as BundledRegistry;
  const entries = raw.extensions ?? [];
  if (entries.length === 0) {
    console.log(`No extensions in ${registryPath}`);
    return;
  }

  console.log(`Importing ${entries.length} extensions from ${registryPath}${dryRun ? " (dry run)" : ""}`);
  let imported = 0;
  let moved = 0;
  let skipped = 0;
  let failed = 0;

  for (const entry of entries) {
    const releases = entry.releases?.length ? entry.releases : [];
    if (releases.length === 0) {
      console.log(`skip  ${entry.id}: no releases`);
      skipped++;
      continue;
    }

    for (const release of releases) {
      const label = `${entry.id} ${release.version}`;
      const file = packagePath(release.package);
      if (!file) {
        console.log(`skip  ${label}: ${release.package} is not an asset package`);
        skipped++;
        continue;
      }

      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await readFile(file));
      } catch (e) {
        console.error(`fail  ${label}: cannot read ${file}: ${e instanceof Error ? e.message : String(e)}`);
        failed++;
        continue;
      }

      const hash = sha256(bytes);
      if (release.hash && release.hash !== hash) {
        console.error(`fail  ${label}: registry hash ${release.hash} does not match ${hash}`);
        failed++;
        continue;
      }

      const existing = await getExtension(entry.id);
      const previous = existing?.releases.find((r) => r.version === release.version);
      if (previous) {
        if (previous.hash !== hash) {
          console.error(`fail  ${label}: version already exists with a different hash (${previous.hash})`);
          failed++;
          continue;
        }

        // Same bytes, but still on local disk or an old storage host.
        if (needsR2Migration(previous.blobUrl)) {
          if (dryRun) {
            console.log(`plan  ${label}: move ${previous.blobUrl} to R2`);
            moved++;
            continue;
          }
          try {
            const ref = await storePackage(entry.id, release.version, bytes);
            const current = await getExtension(entry.id);
            const target = current?.releases.find((r) => r.version === release.version);
            if (!current || !target) throw new Error("extension disappeared during migration");
            target.blobUrl = ref;
            current.updatedAt = new Date().toISOString();
            await saveExtension(current);
            await applyListingMetadata(entry, entry.id);
            console.log(`move  ${label}: ${ref}`);
            moved++;
          } catch (e) {
            console.error(`fail  ${label}: cannot move to R2: ${e instanceof Error ? e.message : String(e)}`);
            failed++;
          }
          continue;
        }

        console.log(`ok    ${label}: already imported, refreshing listing metadata`);
        await applyListingMetadata(entry, entry.id);
        skipped++;
        continue;
      }

      if (dryRun) {
        console.log(`plan  ${label}: ${bytes.byteLength} bytes, ${hash}`);
        imported++;
        continue;
      }

      try {
        const result = await publishPackage(bytes, {
          notes: release.notes ?? entry.description ?? "",
          categories: entry.categories,
          publish: true,
        });
        await applyListingMetadata(entry, result.record.id);
        console.log(`add   ${label}: ${bytes.byteLength} bytes, ${hash}`);
        imported++;
      } catch (e) {
        console.error(`fail  ${label}: ${e instanceof Error ? e.message : String(e)}`);
        failed++;
      }
    }
  }

  console.log(`\n${imported} imported, ${moved} moved to R2, ${skipped} skipped, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
}

try {
  await main();
} finally {
  await disconnectMongo().catch(() => undefined);
}
