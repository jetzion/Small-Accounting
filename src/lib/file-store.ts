import { del, get, put } from "@vercel/blob";

/** A stored file, streamed back. */
export interface StoredFile {
  stream: ReadableStream<Uint8Array>;
  contentType: string;
  size: number;
}

/** Private file storage. Production uses Vercel Blob; tests pass an in-memory store. */
export interface FileStore {
  put(pathname: string, body: Uint8Array<ArrayBuffer>, contentType: string): Promise<void>;
  /** null when no file exists at `pathname`. */
  get(pathname: string): Promise<StoredFile | null>;
  delete(pathname: string): Promise<void>;
}

/**
 * Vercel Blob, private access. Credentials come from the environment:
 * BLOB_READ_WRITE_TOKEN, or VERCEL_OIDC_TOKEN with BLOB_STORE_ID.
 */
export const blobStore: FileStore = {
  async put(pathname, body, contentType) {
    await put(pathname, Buffer.from(body), { access: "private", contentType });
  },
  async get(pathname) {
    const result = await get(pathname, { access: "private" });
    if (!result || result.statusCode !== 200) return null;
    return { stream: result.stream, contentType: result.blob.contentType, size: result.blob.size };
  },
  async delete(pathname) {
    await del(pathname);
  },
};
