import { tierAllows, type LessonMeta } from "./academy";

/**
 * Private lesson downloads. Files live only in a private storage bucket and are
 * read with the service client after the caller has been authorized for the
 * lesson. Nothing here is a public URL, a signed link or a bundled asset.
 */
export type LessonResource = { key: string; label: string; fileName: string; contentType: "application/pdf" };
export type ResourceStore = {
  /** Object size in bytes, or null when the bucket or object is missing. */
  size: (path: string) => Promise<number | null>;
  read: (path: string) => Promise<Uint8Array | null>;
};
export const MAX_RESOURCE_BYTES = 12 * 1024 * 1024;
export const DEFAULT_RESOURCE_BUCKET = "academy-lesson-resources";

// Labels and file names only; the files themselves are never in the repository.
const RESOURCES: Record<string, LessonResource[]> = {
  "accelerator-2026-12-21": [{
    key: "recap-slides",
    label: "Download recap slides",
    fileName: "Q4-Accelerator-Recap-Q1-2027.pdf",
    contentType: "application/pdf",
  }],
};

export function resourcePath(lessonId: string, key: string) {
  return `lessons/${lessonId}/${key}.pdf`;
}
function declared(meta: LessonMeta) {
  return meta.tier === "accelerator" ? RESOURCES[meta.id] ?? [] : [];
}
/** Default deny: only an Accelerator lesson read with an Accelerator grant passes. */
export function resourceAllowed(meta: LessonMeta, grants: string[]) {
  return meta.tier === "accelerator" && tierAllows(grants, "accelerator");
}

/** Buttons to show: only files that are really stored. Caller must have authorized the lesson. */
export async function lessonResources(meta: LessonMeta, grants: string[], store: ResourceStore) {
  if (!resourceAllowed(meta, grants)) return [];
  const found = await Promise.all(declared(meta).map(async (r) => {
    try {
      const size = await store.size(resourcePath(meta.id, r.key));
      return size !== null && size > 0 && size <= MAX_RESOURCE_BYTES ? { key: r.key, label: r.label } : null;
    } catch {
      return null;
    }
  }));
  return found.filter((r): r is { key: string; label: string } => r !== null);
}

/** File bytes for an authorized learner, or null when it is not stored or not a PDF. */
export async function lessonResourceFile(meta: LessonMeta, grants: string[], key: string, store: ResourceStore) {
  if (!resourceAllowed(meta, grants)) return null;
  const resource = declared(meta).find((r) => r.key === key);
  if (!resource) return null;
  let bytes: Uint8Array | null;
  try {
    bytes = await store.read(resourcePath(meta.id, resource.key));
  } catch {
    return null;
  }
  if (!bytes || bytes.length < 5 || bytes.length > MAX_RESOURCE_BYTES) return null;
  if (String.fromCharCode(...bytes.subarray(0, 5)) !== "%PDF-") return null;
  return {
    fileName: resource.fileName,
    contentType: resource.contentType,
    byteSize: bytes.length,
    base64: Buffer.from(bytes).toString("base64"),
  };
}

type StorageLike = {
  from: (bucket: string) => {
    list: (folder: string, options: { search: string; limit: number }) =>
      PromiseLike<{ data: { name: string; metadata?: Record<string, unknown> | null }[] | null; error: unknown }>;
    download: (path: string) => PromiseLike<{ data: Blob | null; error: unknown }>;
  };
};
export function storageResourceStore(storage: StorageLike): ResourceStore {
  const bucket = () => storage.from(process.env["ACADEMY_RESOURCE_BUCKET"] || DEFAULT_RESOURCE_BUCKET);
  return {
    async size(path) {
      const cut = path.lastIndexOf("/");
      const name = path.slice(cut + 1);
      const listed = await bucket().list(path.slice(0, cut), { search: name, limit: 10 });
      const item = listed.error ? null : listed.data?.find((o) => o.name === name);
      const size = item?.metadata?.["size"];
      return typeof size === "number" ? size : null;
    },
    async read(path) {
      const file = await bucket().download(path);
      return file.error || !file.data ? null : new Uint8Array(await file.data.arrayBuffer());
    },
  };
}
