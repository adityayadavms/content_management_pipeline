// src/services/image.service.ts

import crypto from "crypto";
import sharp from "sharp";
import { encode } from "blurhash";
import logger from "../logger";
import { imageRepository } from "../repositories/image.repository";
import { StorageService } from "../storage/storage.interface";

// The variant widths we generate — covers mobile, tablet, desktop
const VARIANT_WIDTHS = [320, 640, 1080] as const;

// Allowed REAL image types (checked via magic bytes, not client mimetype)
const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

interface IngestResult {
  id: string;
  checksum: string;
  width: number;
  height: number;
  blurhash: string | null;
  variants: Record<string, string>;
  deduplicated: boolean;
}

export class ImageService {
  constructor(private storage: StorageService) {}

  async ingest(
    buffer: Buffer,
    ownerType: string,
    ownerId: string
  ): Promise<IngestResult> {

    // ── Step 1: Magic bytes check ──────────────────────────────
    // Dynamic import because file-type is ESM-only
    const { fileTypeFromBuffer } = await import("file-type");
    const typeResult = await fileTypeFromBuffer(buffer);

    if (!typeResult || !ALLOWED_TYPES.has(typeResult.mime)) {
      throw new ImageValidationError(
        `File type ${typeResult?.mime ?? "unknown"} is not allowed`
      );
    }

    logger.debug({ mime: typeResult.mime }, "Magic bytes verified");

    // ── Step 2: Checksum + dedup ───────────────────────────────
    const checksum = crypto
      .createHash("sha256")
      .update(buffer)
      .digest("hex");

    // Check if we already have this exact image
    const existing = await imageRepository.findByChecksum(checksum);
    if (existing) {
      logger.info({ checksum, existingId: existing.id }, "Duplicate detected");
      return {
        id: existing.id,
        checksum: existing.checksum,
        width: existing.width,
        height: existing.height,
        blurhash: existing.blurhash,
        variants: existing.variants as Record<string, string>,
        deduplicated: true,
      };
    }

    // ── Step 3: Sharp processing ───────────────────────────────
    // Get original dimensions
    const metadata = await sharp(buffer).metadata();
    const originalWidth = metadata.width!;
    const originalHeight = metadata.height!;

    logger.debug(
      { width: originalWidth, height: originalHeight },
      "Original dimensions"
    );

    // Generate variant keys and buffers
    // Key format: {ownerType}/{ownerId}/{checksum}/{width}.webp
    const variants: Record<string, string> = {};
    const uploadPromises: Promise<void>[] = [];

    for (const width of VARIANT_WIDTHS) {
      // Don't upscale — if original is 500px wide, skip the 1080 variant
      if (width > originalWidth) {
        logger.debug({ width }, "Skipping variant (would upscale)");
        continue;
      }

      // Resize, strip EXIF, convert to WebP
      const variantBuffer = await sharp(buffer)
        .resize(width)          // height auto-calculated to keep aspect ratio
        .rotate()               // auto-rotate based on EXIF orientation
        .withMetadata({})       // strip ALL metadata (EXIF, GPS, camera info)  
        .webp({ quality: 80 })  // WebP at 80% quality — good balance
        .toBuffer();

      // Build the storage key (the "path" in MinIO/R2)
      const key = `${ownerType}/${ownerId}/${checksum}/${width}.webp`;
      variants[String(width)] = key;

      // Queue the upload (we'll run them in parallel)
      uploadPromises.push(
        this.storage.put(key, variantBuffer, "image/webp")
      );

      logger.debug(
        { width, size: variantBuffer.length, key },
        "Variant created"
      );
    }

    // ── Step 4: Blurhash ───────────────────────────────────────
    // Use a small version for speed (32px wide is plenty for a blur)
    let blurhashString: string | null = null;
    try {
      const { data, info } = await sharp(buffer)
        .resize(32)
        .ensureAlpha()         // blurhash needs RGBA
        .raw()                 // raw pixel data, not encoded
        .toBuffer({ resolveWithObject: true });

      blurhashString = encode(
        new Uint8ClampedArray(data),
        info.width,
        info.height,
        4,  // x components (detail level)
        3   // y components
      );

      logger.debug({ blurhash: blurhashString }, "Blurhash generated");
    } catch (err) {
      // Blurhash is nice-to-have, not critical — log and continue
      logger.warn(err, "Blurhash generation failed");
    }

    // ── Step 5: Upload variants to storage ─────────────────────
    await Promise.all(uploadPromises);
    logger.info(
      { variantCount: uploadPromises.length },
      "All variants uploaded"
    );

    // ── Step 6: Save metadata to database ──────────────────────
    const record = await imageRepository.create({
      checksum,
      mimeType: typeResult.mime,
      width: originalWidth,
      height: originalHeight,
      size: buffer.length,
      blurhash: blurhashString,
      ownerType,
      ownerId,
      variants,
    });

    logger.info({ id: record.id, checksum }, "Image ingested");

    return {
      id: record.id,
      checksum: record.checksum,
      width: record.width,
      height: record.height,
      blurhash: record.blurhash,
      variants: record.variants as Record<string, string>,
      deduplicated: false,
    };
  }
}

// Custom error for image validation failures
export class ImageValidationError extends Error {
  public statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = "ImageValidationError";
  }
}