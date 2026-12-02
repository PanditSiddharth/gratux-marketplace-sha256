import mongoose, { Schema, type Model } from "mongoose";
import type { ExtensionKind, ExtensionRecord, ReleaseRecord } from "./types.ts";

/**
 * MongoDB (Mongoose) connection for the marketplace metadata store.
 *
 * Next.js runs route handlers in short-lived serverless functions, so the
 * connection is cached on globalThis and reused across invocations. Models are
 * also reused during `next dev` hot reloads to avoid OverwriteModelError.
 */

const releaseSchema = new Schema<ReleaseRecord>(
  {
    version: { type: String, required: true },
    hash: { type: String, required: true },
    size: { type: Number, required: true, min: 0 },
    blobUrl: { type: String, required: true },
    date: { type: String, required: true },
    notes: { type: String, default: "" },
    permissions: { type: [String], default: [] },
    sdk: { type: String, default: "*" },
    type: { type: String, enum: ["typescript", "javascript", "declarative"] satisfies ExtensionKind[], required: true },
    yanked: { type: Boolean, default: false },
  },
  { _id: false },
);

/** Stored document: the public ExtensionRecord plus the download counter. */
export interface ExtensionDocument extends ExtensionRecord {
  downloads: number;
}

const extensionSchema = new Schema<ExtensionDocument>(
  {
    id: { type: String, required: true, unique: true },
    publisher: { type: String, required: true },
    name: { type: String, required: true },
    description: { type: String, default: "" },
    longDescription: { type: String, default: "" },
    categories: { type: [String], default: [] },
    icon: { type: String, default: "" },
    repository: { type: String, default: "" },
    verified: { type: Boolean, default: false },
    published: { type: Boolean, default: true },
    createdAt: { type: String, required: true },
    updatedAt: { type: String, required: true },
    releases: { type: [releaseSchema], default: [] },
    downloads: { type: Number, default: 0, min: 0 },
  },
  {
    collection: "extensions",
    // `id` is the extension id from gratux.json, not Mongo's _id virtual.
    id: false,
    versionKey: false,
  },
);

export const ExtensionModel: Model<ExtensionDocument> =
  (mongoose.models.Extension as Model<ExtensionDocument> | undefined) ??
  mongoose.model<ExtensionDocument>("Extension", extensionSchema);

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

const globalForMongoose = globalThis as typeof globalThis & {
  __gratuxMongoose?: MongooseCache;
};

const cached: MongooseCache = (globalForMongoose.__gratuxMongoose ??= { conn: null, promise: null });

export function hasMongoUri(): boolean {
  return Boolean(process.env.MONGODB_URI);
}

export async function connectMongo(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "MONGODB_URI is not set. Add it to .env.local (or the Vercel project) to use the marketplace database.",
    );
  }

  if (cached.conn) return cached.conn;

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 10_000,
      })
      .then((instance) => {
        cached.conn = instance;
        return instance;
      })
      .catch((error: unknown) => {
        cached.promise = null;
        throw error;
      });
  }

  return cached.promise;
}

/** Close the connection so CLI scripts exit cleanly. */
export async function disconnectMongo(): Promise<void> {
  cached.conn = null;
  cached.promise = null;
  await mongoose.disconnect();
}
