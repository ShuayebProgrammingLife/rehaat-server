import { z } from "zod";
import { AppError } from "../../middleware/error.js";
import type { ImageHost } from "./image-host.js";

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

export const uploadSchema = z.object({
  image: z.string().min(100, "Image data is missing").max(5_000_000, "Image is too large"),
  purpose: z.enum(["profile", "listing", "document"]).default("listing"),
});

export type UploadInput = z.infer<typeof uploadSchema>;

const MIME_BY_PREFIX = ["data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,"] as const;

// The first bytes of a real image file. We check these instead of trusting the declared type.
function detectType(bytes: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function parseImageDataUrl(dataUrl: string): { bytes: Buffer; base64: string; mime: string } {
  const prefix = MIME_BY_PREFIX.find((candidate) => dataUrl.startsWith(candidate));
  if (!prefix) {
    throw new AppError(400, "Only JPEG, PNG or WebP images are allowed");
  }

  const base64 = dataUrl.slice(prefix.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new AppError(400, "The image data is not valid");
  }

  const bytes = Buffer.from(base64, "base64");
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new AppError(400, "The image is larger than 3 MB");
  }

  const declared = prefix.slice("data:".length, prefix.indexOf(";"));
  const actual = detectType(bytes);
  if (!actual || actual !== declared) {
    throw new AppError(400, "The file is not a valid JPEG, PNG or WebP image");
  }

  return { bytes, base64, mime: actual };
}

export async function uploadImage(host: ImageHost, input: UploadInput, userId: string) {
  const { base64 } = parseImageDataUrl(input.image);
  const name = `${input.purpose}-${userId}-${Date.now()}`;
  return host.upload({ base64, name });
}