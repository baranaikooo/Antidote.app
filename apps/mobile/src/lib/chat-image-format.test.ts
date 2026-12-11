import { expect, it } from "vitest";
import { chatImageFormat } from "./chat-image-format";

it.each([
  [[0xff, 0xd8, 0xff], "jpg", "image/jpeg"],
  [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "png", "image/png"],
  [[0x47, 0x49, 0x46, 0x38, 0x39, 0x61], "gif", "image/gif"],
  [[0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], "webp", "image/webp"],
] as const)("uses the actual file header for %s", (bytes, ext, contentType) => {
  expect(chatImageFormat(Uint8Array.from(bytes))).toEqual({ ext, contentType });
});

it("rejects unsupported image bytes instead of labeling them JPEG", () => {
  expect(() => chatImageFormat(Uint8Array.of(0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70))).toThrow(
    "Formát fotky nie je podporovaný.",
  );
});
