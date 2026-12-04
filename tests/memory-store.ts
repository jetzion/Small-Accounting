import type { FileStore } from "@/lib/file-store";

/** In-memory FileStore for tests. `files` exposes what was stored. */
export function memoryStore(): FileStore & { files: Map<string, { body: Uint8Array<ArrayBuffer>; contentType: string }> } {
  const files = new Map<string, { body: Uint8Array<ArrayBuffer>; contentType: string }>();
  return {
    files,
    async put(pathname, body, contentType) {
      files.set(pathname, { body, contentType });
    },
    async get(pathname) {
      const f = files.get(pathname);
      return f ? { stream: new Blob([f.body]).stream(), contentType: f.contentType, size: f.body.length } : null;
    },
    async delete(pathname) {
      files.delete(pathname);
    },
  };
}
