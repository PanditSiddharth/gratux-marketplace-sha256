import { promises as fs } from "node:fs";
import path from "node:path";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

/**
 * Package storage.
 *
 * Cloudflare R2 (S3 API) holds the .gxpkg files. The bucket is exposed through a
 * public custom domain, so the registry download endpoint can 302 directly to
 * the object. The app verifies the sha256 from the registry, so the storage host
 * does not need to be trusted.
 *
 * Locally (no R2 credentials) files are written to ./.data/packages and the
 * stored reference is "local:<relative path>".
 */

const LOCAL_ROOT = path.join(process.cwd(), ".data");

interface R2Config {
  client: S3Client;
  bucket: string;
  publicBase: string;
}

let cachedR2: R2Config | null | undefined;

function getR2Config(): R2Config | null {
  if (cachedR2 !== undefined) return cachedR2;

  const endpoint =
    process.env.R2_ENDPOINT ||
    (process.env.R2_ACCOUNT_ID ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : "");
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || "";
  const bucket = process.env.R2_BUCKET || "gratux";
  const publicBase = (process.env.R2_PUBLIC_BASE_URL || "").replace(/\/+$/, "");

  // Nothing R2-related configured: fall back to disk on local dev.
  if (!endpoint && !accessKeyId && !secretAccessKey && !publicBase && !process.env.R2_BUCKET) {
    return (cachedR2 = null);
  }

  // Endpoint/public domain can be pre-filled in .env before API keys are added.
  // Treat that as "not configured" locally; uploads on Vercel still fail loudly.
  if (!accessKeyId && !secretAccessKey) return (cachedR2 = null);

  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket || !publicBase) {
    throw new Error(
      "Cloudflare R2 is partially configured. Set R2_ENDPOINT (or R2_ACCOUNT_ID), R2_ACCESS_KEY_ID, " +
        "R2_SECRET_ACCESS_KEY, R2_BUCKET and R2_PUBLIC_BASE_URL.",
    );
  }

  return (cachedR2 = {
    client: new S3Client({
      region: "auto",
      endpoint,
      credentials: { accessKeyId, secretAccessKey },
    }),
    bucket,
    publicBase,
  });
}

/** True when R2 is configured and this record already points at this bucket. */
export function isR2PackageUrl(ref: string): boolean {
  const config = getR2Config();
  return !!config && ref.startsWith(`${config.publicBase}/`);
}

/**
 * A stored package ref should be re-uploaded when R2 is configured but the
 * record still points to local disk or an old storage host.
 */
export function needsR2Migration(ref: string): boolean {
  const config = getR2Config();
  return !!config && !isR2PackageUrl(ref);
}

function objectKey(id: string, version: string): string {
  return `packages/${id}/${version}.gxpkg`;
}

function publicUrl(config: R2Config, key: string): string {
  return `${config.publicBase}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

function keyFromUrl(ref: string, config: R2Config): string | null {
  const prefix = `${config.publicBase}/`;
  if (!ref.startsWith(prefix)) return null;
  try {
    return decodeURIComponent(ref.slice(prefix.length));
  } catch {
    return null;
  }
}

export async function storePackage(id: string, version: string, bytes: Uint8Array): Promise<string> {
  const key = objectKey(id, version);
  const config = getR2Config();

  if (config) {
    await config.client.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: key,
        Body: Buffer.from(bytes),
        ContentType: "application/zip",
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
    return publicUrl(config, key);
  }

  if (process.env.VERCEL) {
    throw new Error("Package storage is not configured. Add Cloudflare R2 credentials to this Vercel project.");
  }
  const file = path.join(LOCAL_ROOT, key);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, bytes);
  return `local:${key}`;
}

export async function readLocalPackage(ref: string): Promise<Buffer | null> {
  const rel = ref.replace(/^local:/, "");
  if (rel.includes("..")) return null;
  try {
    return await fs.readFile(path.join(LOCAL_ROOT, rel));
  } catch {
    return null;
  }
}

export async function removePackage(ref: string): Promise<void> {
  if (ref.startsWith("local:")) {
    const rel = ref.slice("local:".length);
    if (rel.includes("..")) return;
    await fs.rm(path.join(LOCAL_ROOT, rel), { force: true });
    return;
  }

  const config = getR2Config();
  if (!config) return;
  const key = keyFromUrl(ref, config);
  if (!key) return;
  await config.client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
}
