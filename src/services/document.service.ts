// -------------------------------------------------------
// DocumentService — the core brain
// -------------------------------------------------------
// Pipeline order (REORDERED for content limits):
//   1. validateDocument()     → 3-tier type check
//   2. SHA-256 checksum       → dedup key
//   3. Dedup check            → skip if same owner already has it
//   4. extractMetadata()      → parse pages/words/slides  ← MOVED UP
//   5. checkContentLimits()   → reject if over limits     ← NEW
//   6. storage.put()          → upload bytes to MinIO
//   7. repo.create()          → save reference in Postgres
//
// WHY the reorder: extractMetadata() used to run AFTER
// storage.put(). That meant a 500-page PDF would already
// be in MinIO before we could reject it. Now we parse
// first, check limits, and only upload if everything passes.
// -------------------------------------------------------

import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { StorageService } from "../storage/storage.interface";
import { DocumentRepository } from "../repositories/document.repository";
import { validateDocument } from "../middleware/document-validator";
import { extractMetadata } from "../document/metadata-extractor";
import { checkContentLimits } from "../document/content-limit-checker";
import { NotFoundError } from "../errors";
import logger from "../logger";

export interface IngestResult {
  document: {
    id: string;
    checksum: string;
    mimeType: string;
    originalName: string;
    extension: string;
    size: number;
    storageKey: string;
    ownerType: string;
    ownerId: string;
    metadata: Prisma.JsonValue;
    createdAt: Date;
    updatedAt: Date;
  };
  deduplicated: boolean;
}

export interface RetrieveResult {
  id: string;
  checksum: string;
  mimeType: string;
  originalName: string;
  extension: string;
  size: number;
  storageKey: string;
  ownerType: string;
  ownerId: string;
  metadata: Prisma.JsonValue;
  createdAt: Date;
  updatedAt: Date;
  downloadUrl: string;
}

export class DocumentService {
  constructor(
    private storage: StorageService,
    private repo: DocumentRepository,
  ) {}

  async ingest(
    buffer: Buffer,
    originalName: string,
    ownerType: string,
    ownerId: string,
  ): Promise<IngestResult> {
    // Step 1: 3-tier type validation (magic bytes → ZIP introspection → heuristics)
    const { mimeType, extension, sanitizedName } = await validateDocument(
      buffer,
      originalName,
    );

    // Step 2: SHA-256 checksum for deduplication
    const checksum = crypto.createHash("sha256").update(buffer).digest("hex");

    // Step 3: Dedup check — same file for same owner?
    const existing = await this.repo.findByChecksum(
      checksum,
      ownerType,
      ownerId,
    );
    if (existing) {
      logger.info(
        { checksum, ownerType, ownerId, existingId: existing.id },
        "Document deduplicated",
      );
      return { document: existing, deduplicated: true };
    }

    // Step 4: Extract metadata (MOVED UP — before storage upload)
    const metadata = await extractMetadata(buffer, mimeType);

    // Step 5: Check content limits (NEW — reject before wasting storage)
    checkContentLimits(metadata, mimeType);

    // Step 6: Upload to object storage (only reached if limits pass)
    const storageKey = `${ownerType}/${ownerId}/${checksum}/original.${extension}`;
    await this.storage.put(storageKey, buffer, mimeType);

    // Step 7: Save reference in database
    const prismaMetadata =
      metadata === null
        ? Prisma.JsonNull
        : (metadata as unknown as Prisma.InputJsonValue);

    const document = await this.repo.create({
      checksum,
      mimeType,
      originalName: sanitizedName,
      extension,
      size: buffer.length,
      storageKey,
      ownerType,
      ownerId,
      metadata: prismaMetadata,
    });

    return { document, deduplicated: false };
  }

  async retrieve(id: string): Promise<RetrieveResult> {
    const doc = await this.repo.findById(id);
    if (!doc) throw new NotFoundError("Document not found");

    const downloadUrl = await this.storage.getDownloadUrl(
      doc.storageKey,
      doc.originalName,
    );

    return { ...doc, downloadUrl };
  }
}