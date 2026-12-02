export type ExtensionKind = "typescript" | "javascript" | "declarative";

/** One uploaded .gxpkg (.gxp) release, as stored by the marketplace. */
export interface ReleaseRecord {
  version: string;
  /** "sha256:<hex>" of the exact package bytes (what the app verifies). */
  hash: string;
  size: number;
  /** Public Cloudflare R2 URL, or "local:<path>" in development. */
  blobUrl: string;
  /** YYYY-MM-DD */
  date: string;
  notes: string;
  permissions: string[];
  /** engines.gratux from the manifest, or "*". */
  sdk: string;
  type: ExtensionKind;
  yanked: boolean;
}

export interface ExtensionRecord {
  id: string;
  publisher: string;
  name: string;
  description: string;
  longDescription: string;
  categories: string[];
  icon: string;
  repository: string;
  verified: boolean;
  published: boolean;
  createdAt: string;
  updatedAt: string;
  releases: ReleaseRecord[];
}

/** Shape read by the app's LocalAssetRegistryProvider.parse. */
export interface RegistryRelease {
  version: string;
  package: string;
  hash: string;
  notes: string;
  date: string;
}

export interface RegistryEntry {
  id: string;
  name: string;
  description: string;
  version: string;
  publisher: string;
  type: ExtensionKind;
  sdk: string;
  categories: string[];
  permissions: string[];
  icon: string;
  verified: boolean;
  downloads: number;
  releases: RegistryRelease[];
  longDescription: string;
  repository: string;
}
