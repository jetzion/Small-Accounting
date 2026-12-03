import { describe, expect, it } from "vitest";
import { detectReceiptType, sha256Hex } from "@/modules/receipts/file-type";

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

describe("detectReceiptType", () => {
  it("recognizes PDF, JPEG and PNG by their first bytes", () => {
    expect(detectReceiptType(bytes("%PDF-1.7\n"))).toBe("application/pdf");
    expect(detectReceiptType(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectReceiptType(bytes([0x89], "PNG", [0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
  });

  it("recognizes HEIC and HEIF by their ftyp brand", () => {
    expect(detectReceiptType(bytes([0, 0, 0, 24], "ftypheic"))).toBe("image/heic");
    expect(detectReceiptType(bytes([0, 0, 0, 24], "ftypmif1"))).toBe("image/heif");
  });

  it("rejects other files, whatever their name", () => {
    expect(detectReceiptType(bytes("<html><script>"))).toBeNull();
    expect(detectReceiptType(bytes("GIF89a"))).toBeNull();
    expect(detectReceiptType(bytes([0, 0, 0, 24], "ftypavif"))).toBeNull();
    expect(detectReceiptType(new Uint8Array())).toBeNull();
  });
});

describe("sha256Hex", () => {
  it("matches the known digest of 'abc'", async () => {
    expect(await sha256Hex(bytes("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
