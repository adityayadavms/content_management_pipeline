// src/controllers/image.controller.ts

import { Request, Response, NextFunction } from "express";
import { ImageService } from "../services/image.service";
import { BadRequestError } from "../errors";

export class ImageController {
  constructor(private imageService: ImageService) {}

  // Arrow function to preserve `this` context when used as route handler
  upload = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      // 1. Check that multer actually received a file
      if (!req.file) {
        throw new BadRequestError("No image file provided");
      }

      // 2. Pull validated fields from req.body (already cleaned by Zod)
      const { ownerType, ownerId } = req.body;

      // 3. Hand the buffer + metadata to the service
      //    The service handles: magic bytes → checksum → sharp → blurhash → store → DB
      const result = await this.imageService.ingest(
        req.file.buffer,
        ownerType,
        ownerId
      );

      // 4. Return the appropriate response
      const statusCode = result.deduplicated ? 200 : 201;

      res.status(statusCode).json({
        id: result.id,
        checksum: result.checksum,
        width: result.width,
        height: result.height,
        blurhash: result.blurhash,
        variants: result.variants,
        deduplicated: result.deduplicated,
      });
    } catch (err) {
      next(err);
    }
  };
}