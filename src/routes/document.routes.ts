// src/routes/document.routes.ts

import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { validateBody, validateParams } from "../middleware/validate";
import { documentUpload } from "../middleware/document-upload";
import {
  uploadDocumentSchema,
  retrieveDocumentParamsSchema,
} from "../schemas/document.schema";
import { DocumentController } from "../controllers/document.controller";
import { DocumentService } from "../services/document.service";
import { DocumentRepository } from "../repositories/document.repository";
import { MinioStorage } from "../storage/minio.storage";

const router = Router();

// ── Dependency wiring ──────────────────────────────────────
// Same "poor man's DI" pattern as image.routes.ts
// Controller → Service → (Storage + Repository)
//
// WHY instantiate here and not in a central container?
//   Same reason as images: simple and explicit. Each route file
//   wires its own dependency tree. When this grows, we move to a
//   proper DI container (tsyringe, inversify, etc.). For now,
//   explicit beats magic.

const storage = new MinioStorage();
const documentRepo = new DocumentRepository();
const documentService = new DocumentService(storage, documentRepo);
const documentController = new DocumentController(documentService);

// ── POST /documents ───────────────────────────────────────────
// Middleware chain (same order as POST /images):
//
//   authenticate → documentUpload → validateBody → authorize → controller
//   "who?"        "parse file"      "valid?"       "allowed?"  "do it"
//
// WHY documentUpload.single("document") not upload.single("file")?
//   1. Different multer instance — 20MB limit, doc MIME types
//   2. Different field name — "document" keeps the API clear:
//      POST /images uses field "file", POST /documents uses field "document"

router.post(
  "/documents",
  authenticate,                                   // 1. Verify JWT → req.user
  documentUpload.single("document"),              // 2. Parse multipart → req.file + req.body
  validateBody(uploadDocumentSchema),             // 3. Validate ownerType + ownerId
  authorize("user", "admin"),                     // 4. Check role is allowed
  documentController.upload                       // 5. Validate doc, hash, store, extract metadata, save
);

// ── GET /documents/:id ────────────────────────────────────────
// Simpler than GET /images/:id — no query params to validate
//
//   authenticate → validateParams → authorize → controller
//   "who?"        ":id ok?"        "allowed?"   "fetch it"
//
// WHY no validateQuery?
//   Images have ?w=320|640|1080 for variant selection.
//   Documents have no variants — one file, one download URL.

router.get(
  "/documents/:id",
  authenticate,                                    // 1. Verify JWT → req.user
  validateParams(retrieveDocumentParamsSchema),     // 2. Validate :id is a UUID
  authorize("user", "admin"),                       // 3. Check role is allowed
  documentController.retrieve                      // 4. Fetch metadata + sign download URL
);

export default router;