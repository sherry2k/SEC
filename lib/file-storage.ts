import "server-only";
import { del, get as blobGet, put } from "@vercel/blob";
import { promises as fs, createReadStream } from "fs";
import path from "path";
import { Readable } from "stream";

// Vercel Blob is a Vercel-specific managed storage service — it only works
// when deployed on Vercel with a Blob store connected. Self-hosted (the
// VPS), there's no such service, so uploaded files are written to a local
// directory instead. That directory deliberately lives OUTSIDE the git
// repo (a sibling folder next to SEC/, not inside it) so that `git pull` /
// `git checkout` — which only ever touch files tracked in the repo — can
// never wipe or orphan an uploaded file. process.env.VERCEL (set
// automatically by Vercel, both at build and at runtime) is the same
// switch db/index.ts uses to pick the right database driver.
const LOCAL_STORAGE_ROOT = path.join(process.cwd(), "..", "SEC-uploads");

export type StoredFile = {
  // What gets saved in the DB column (fileUrl / attachmentUrl). On Vercel
  // this is the Blob's own https URL; self-hosted, it's the same relative
  // key the file was stored under (e.g. "projects/<id>/169...-name.pdf").
  key: string;
};

export async function storagePut(key: string, file: File): Promise<StoredFile> {
  if (process.env.VERCEL) {
    const blob = await put(key, file, { access: "private", addRandomSuffix: false });
    return { key: blob.url };
  }

  const destPath = path.join(LOCAL_STORAGE_ROOT, key);
  await fs.mkdir(path.dirname(destPath), { recursive: true });
  await fs.writeFile(destPath, Buffer.from(await file.arrayBuffer()));
  return { key };
}

export async function storageGet(
  key: string
): Promise<{ stream: ReadableStream; contentType: string | null } | null> {
  if (process.env.VERCEL) {
    const result = await blobGet(key, { access: "private" });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    return { stream: result.stream as unknown as ReadableStream, contentType: result.blob.contentType ?? null };
  }

  const srcPath = path.join(LOCAL_STORAGE_ROOT, key);
  try {
    await fs.access(srcPath);
  } catch {
    return null;
  }
  return { stream: Readable.toWeb(createReadStream(srcPath)) as ReadableStream, contentType: null };
}

export async function storageDelete(key: string): Promise<void> {
  if (process.env.VERCEL) {
    await del(key);
    return;
  }

  // Best-effort, same as the existing try/catch pattern around del() — an
  // orphaned file on disk costs a negligible amount, a delete that throws
  // because the file was already gone shouldn't block removing the record.
  await fs.unlink(path.join(LOCAL_STORAGE_ROOT, key)).catch(() => {});
}
