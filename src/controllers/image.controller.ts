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

  // ─── RETRIEVE ─────────────────────────────────────────────────
  // GET /images/:id?w=320
  // Returns a presigned URL to the image variant + metadata
  //
  // By this point, middleware has already:
  //   1. Verified JWT (authenticate)
  //   2. Validated :id is a UUID (validateParams)
  //   3. Validated ?w= is 320|640|1080 or absent (validateQuery)
  //   4. Checked role is user|admin (authorize)

  retrieve = async (req: Request,res: Response,next: NextFunction): Promise<void> => {
    try {
      // 1. Pull :id from route params (already validated as UUID by Zod)
      const  id  = req.params.id as string;

      // 2. Pull optional ?w= from query string (already validated by Zod)
      //    Will be "320", "640", "1080", or undefined
      const w = req.query.w as string | undefined;

      // 3. Delegate to service — handles DB lookup, variant selection, URL signing
      const result = await this.imageService.retrieve(id, w);

      // 4. Return metadata + presigned URL
      res.status(200).json(result);
    } catch (err) {
      // NotFoundError, ForbiddenError, etc. all flow to the centralized error handler
      next(err);
    }
  };
}