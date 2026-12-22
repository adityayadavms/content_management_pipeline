// src/routes/image.routes.ts

import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { validateBody } from "../middleware/validate";
import { upload } from "../middleware/upload";
import { uploadImageSchema } from "../schemas/image.schema";
import { ImageController } from "../controllers/image.controller";
import { ImageService } from "../services/image.service";
import { MinioStorage } from "../storage/minio.storage";

const router = Router();

// ── Dependency wiring ──────────────────────────────────────
// Controller needs Service, Service needs Storage
// This is "poor man's dependency injection" — simple and explicit
const storage = new MinioStorage();
const imageService = new ImageService(storage);
const imageController = new ImageController(imageService);

// ── POST /images ───────────────────────────────────────────
// Middleware executes LEFT to RIGHT, each one is a gate:
//
//   authenticate → multer → validateBody → authorize → controller
//   "who?"        "parse"   "valid?"       "allowed?"  "do it"
//
router.post(
  "/images",
  authenticate,                        // 1. Verify JWT → req.user
  upload.single("file"),               // 2. Parse multipart form → req.file + req.body
  validateBody(uploadImageSchema),     // 3. Validate ownerType + ownerId
  authorize("user", "admin"),          // 4. Check role is allowed
  imageController.upload               // 5. Process and store
);

export default router;