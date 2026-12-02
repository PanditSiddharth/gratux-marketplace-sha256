import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import {
  MAX_ENTRIES,
  MAX_ENTRY_BYTES,
  MAX_TOTAL_BYTES,
  validateManifest,
  type ParsedManifest,
} from "./gratux.ts";

export class PackageError extends Error {}

export interface InspectedPackage {
  manifest: ParsedManifest;
  warnings: string[];
  /** "sha256:<hex>" of the uploaded bytes, the value the app compares against. */
  hash: string;
  size: number;
  fileCount: number;
}

/**
 * Validates a .gxpkg (or legacy .gxp) zip the same way ExtensionInstaller does
 * before installing it: entry/size limits, unsafe paths, manifest at the root or
 * inside one wrapper folder, manifest rules, and the presence of the entry file.
 */
export function inspectPackage(bytes: Uint8Array): InspectedPackage {
  if (bytes.byteLength === 0) throw new PackageError("The uploaded file is empty");
  if (bytes.byteLength > MAX_TOTAL_BYTES) throw new PackageError(`Package is larger than ${MAX_TOTAL_BYTES / 1024 / 1024} MB`);
  // ZIP local-file-header magic.
  if (!(bytes[0] === 0x50 && bytes[1] === 0x4b)) throw new PackageError("Not a zip archive (.gxpkg/.gxp must be a zip file)");

  let entries = 0;
  let declaredTotal = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (file) => {
        entries++;
        if (entries > MAX_ENTRIES) throw new PackageError("Package has too many files");
        const name = file.name;
        if (!name || name.endsWith("/")) return false;
        if (name.startsWith("/") || name.includes("..") || name.includes("\\") || name.includes("\u0000")) {
          throw new PackageError(`Unsafe path in package: ${name}`);
        }
        declaredTotal += file.originalSize;
        if (declaredTotal > MAX_TOTAL_BYTES) throw new PackageError(`Package is larger than ${MAX_TOTAL_BYTES / 1024 / 1024} MB`);
        return true;
      },
    });
  } catch (e) {
    if (e instanceof PackageError) throw e;
    throw new PackageError(`Could not read the zip archive: ${e instanceof Error ? e.message : String(e)}`);
  }

  const names = Object.keys(files);
  let prefix = "";
  if (!("gratux.json" in files)) {
    // Allowed: exactly one wrapper folder that contains gratux.json.
    const top = new Set(names.filter((n) => n.includes("/")).map((n) => n.split("/")[0]));
    const only = top.size === 1 ? [...top][0] : undefined;
    if (!only || !(`${only}/gratux.json` in files)) throw new PackageError("gratux.json not found in the package");
    prefix = `${only}/`;
  }

  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(files[`${prefix}gratux.json`]));
  } catch (e) {
    throw new PackageError(`gratux.json is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }

  const result = validateManifest(raw);
  if (!result.ok) throw new PackageError(`Invalid manifest: ${result.errors.join("; ")}`);
  const { manifest, warnings } = result;

  if (manifest.hasCode) {
    const main = files[`${prefix}${manifest.main.replace(/^\.\//, "")}`];
    if (!main) throw new PackageError(`Entry point '${manifest.main}' is missing`);
    if (main.byteLength > MAX_ENTRY_BYTES) throw new PackageError(`Entry point is larger than ${MAX_ENTRY_BYTES / 1024 / 1024} MB`);
  }
  if (manifest.dependencies.length) {
    warnings.push(`requires extensions that must already be installed on the device: ${manifest.dependencies.join(", ")}`);
  }

  return {
    manifest,
    warnings,
    hash: "sha256:" + createHash("sha256").update(bytes).digest("hex"),
    size: bytes.byteLength,
    fileCount: names.length,
  };
}
