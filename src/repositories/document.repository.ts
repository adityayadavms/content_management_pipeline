import prisma from "../lib/prisma";
import { Prisma } from "@prisma/client";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CreateDocumentData {
  checksum: string;
  mimeType: string;
  originalName: string;
  extension: string;
  size: number;
  storageKey: string;
  ownerType: string;
  ownerId: string;
  metadata: Prisma.InputJsonValue | typeof Prisma.JsonNull;
}

// ---------------------------------------------------------------------------
// Repository
// ---------------------------------------------------------------------------

export class DocumentRepository {
  async findById(id: string) {
    return prisma.documentAsset.findUnique({ where: { id } });
  }

  async findByChecksum(checksum: string, ownerType: string, ownerId: string) {
    return prisma.documentAsset.findFirst({
      where: { checksum, ownerType, ownerId },
    });
  }

  async create(data: CreateDocumentData) {
    return prisma.documentAsset.create({
      data: {
        checksum: data.checksum,
        mimeType: data.mimeType,
        originalName: data.originalName,
        extension: data.extension,
        size: data.size,
        storageKey: data.storageKey,
        ownerType: data.ownerType,
        ownerId: data.ownerId,
        metadata: data.metadata,
      },
    });
  }
}