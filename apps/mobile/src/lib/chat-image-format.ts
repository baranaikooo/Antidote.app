import { pickLocaleText, type AppLocale } from "@antidote/shared";

const signatures = [
  { ext: "jpg", contentType: "image/jpeg", header: [0xff, 0xd8, 0xff] },
  {
    ext: "png",
    contentType: "image/png",
    header: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  },
  { ext: "gif", contentType: "image/gif", header: [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] },
  { ext: "gif", contentType: "image/gif", header: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] },
];

export function chatImageFormat(bytes: Uint8Array, locale: AppLocale = "sk") {
  const format = signatures.find(({ header }) =>
    header.every((byte, index) => bytes[index] === byte),
  );
  if (format) return { ext: format.ext, contentType: format.contentType };
  const riff = [0x52, 0x49, 0x46, 0x46].every((byte, index) => bytes[index] === byte);
  const webp = [0x57, 0x45, 0x42, 0x50].every((byte, index) => bytes[index + 8] === byte);
  if (riff && webp) return { ext: "webp", contentType: "image/webp" };
  throw new Error(
    pickLocaleText(
      locale,
      "Formát fotky nie je podporovaný. Vyber JPG, PNG, GIF alebo WebP.",
      "Formát fotky není podporován. Vyber JPG, PNG, GIF nebo WebP.",
      "Unsupported photo format. Choose JPG, PNG, GIF, or WebP.",
    ),
  );
}
