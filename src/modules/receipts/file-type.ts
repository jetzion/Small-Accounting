/** Receipt file types, recognized by their first bytes rather than the browser's claim. */

export const MAX_RECEIPT_BYTES = 4 * 1024 * 1024;

const HEIC_BRANDS = ["heic", "heix", "hevc", "hevx"];
const HEIF_BRANDS = ["mif1", "msf1", "heim", "heis"];

const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
const startsWith = (bytes: Uint8Array, prefix: number[]) => prefix.every((b, i) => bytes[i] === b);

/** The content type of a PDF, JPEG, PNG or HEIC/HEIF file; null for anything else. */
export function detectReceiptType(bytes: Uint8Array): string | null {
  if (ascii(bytes, 0, 5) === "%PDF-") return "application/pdf";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (ascii(bytes, 4, 8) === "ftyp") {
    const brand = ascii(bytes, 8, 12);
    if (HEIC_BRANDS.includes(brand)) return "image/heic";
    if (HEIF_BRANDS.includes(brand)) return "image/heif";
  }
  return null;
}

/** Hex SHA-256 of the file, used to spot the same receipt uploaded twice. */
export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Buffer.from(digest).toString("hex");
}
