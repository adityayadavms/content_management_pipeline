// src/controllers/document.controller.ts

import { Request, Response, NextFunction } from "express";
import { DocumentService } from "../services/document.service";
import { BadRequestError } from "../errors";

export class DocumentController {
  constructor(private documentService: DocumentService) {}

  // ─── UPLOAD ──────────────────────────────────────────────────
  // POST /documents
  // By this point, middleware has already:
  //   1. Verified JWT (authenticate)
  //   2. Parsed multipart form (documentUpload)
  //   3. Validated ownerType + ownerId (validateBody)
  //   4. Checked role is user|admin (authorize)

  upload = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      // 1. Check that multer actually received a file
      if (!req.file) {
        throw new BadRequestError("No document file provided");
      }

      // 2. Pull validated fields from req.body (already cleaned by Zod)
      const { ownerType, ownerId } = req.body;

      // 3. Hand the buffer + metadata to the service
      //    The service handles: validate → checksum → store → extract metadata → DB
      //
      //    WHY req.file.originalname?
      //    Unlike images (where the filename doesn't matter because we generate
      //    variant filenames like "320.webp"), documents keep their original name.
      //    It's used for:
      //      - sanitization (strip path traversal, illegal chars)
      //      - storage key construction (original.{ext})
      //      - Content-Disposition header when downloading (user sees their filename)
      const result = await this.documentService.ingest(
        req.file.buffer,
        req.file.originalname,
        ownerType,
        ownerId
      );

      // 4. Return the appropriate response
      //    201 = new document created
      //    200 = exact duplicate found (same checksum + same owner)
      const statusCode = result.deduplicated ? 200 : 201;

      res.status(statusCode).json({
        id: result.document.id,
        checksum: result.document.checksum,
        mimeType: result.document.mimeType,
        originalName: result.document.originalName,
        extension: result.document.extension,
        size: result.document.size,
        ownerType: result.document.ownerType,
        ownerId: result.document.ownerId,
        metadata: result.document.metadata,
        deduplicated: result.deduplicated,
        createdAt: result.document.createdAt,
      });
    } catch (err) {
      next(err);
    }
  };

  // ─── RETRIEVE ────────────────────────────────────────────────
  // GET /documents/:id
  // Returns document metadata + a presigned download URL.
  //
  // By this point, middleware has already:
  //   1. Verified JWT (authenticate)
  //   2. Validated :id is a UUID (validateParams)
  //   3. Checked role is user|admin (authorize)
  //
  // WHY no width/variant logic?
  //   Images generate 320/640/1080 WebP variants and let the client
  //   pick which one to fetch. Documents are stored as-is — one file,
  //   one presigned URL. The URL includes Content-Disposition: attachment
  //   so the browser downloads with the original filename.

  retrieve = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      // 1. Pull :id from route params (already validated as UUID by Zod)
      const id = req.params.id as string;

      // 2. Delegate to service — handles DB lookup + URL signing
      const result = await this.documentService.retrieve(id);

      // 3. Return metadata + presigned download URL
      res.status(200).json({
        id: result.id,
        checksum: result.checksum,
        mimeType: result.mimeType,
        originalName: result.originalName,
        extension: result.extension,
        size: result.size,
        ownerType: result.ownerType,
        ownerId: result.ownerId,
        metadata: result.metadata,
        downloadUrl: result.downloadUrl,
        createdAt: result.createdAt,
      });
    } catch (err) {
      // NotFoundError flows to the centralized error handler → 404
      next(err);
    }
  };
}