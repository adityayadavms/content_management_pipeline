// src/schemas/document.schema.ts

import { z } from "zod";

// ─── Upload schema ───────────────────────────────────────────────
// Same text fields as image upload — ownerType + ownerId
// These arrive as multipart form text fields alongside the file.
//
// WHY identical to image schema?
//   The ownership model is the same: every asset (image or document)
//   belongs to an owner (user, course, assignment, or platform).
//   We define it separately rather than importing from image.schema.ts
//   to keep the modules independent — if document ownership rules
//   diverge later (e.g. adding "organization"), we don't break images.

export const uploadDocumentSchema = z.object({
  ownerType: z
    .string()
    .min(1, "ownerType is required")
    .refine(
      (val) => ["user", "course", "assignment", "platform"].includes(val),
      { message: "ownerType must be one of: user, course, assignment, platform" }
    ),

  ownerId: z
    .string()
    .uuid("ownerId must be a valid UUID"),
});

export type UploadDocumentInput = z.infer<typeof uploadDocumentSchema>;

// ─── Retrieve schema ─────────────────────────────────────────────
// GET /documents/:id
// Only need to validate the route param — no query params for documents.
//
// WHY no query schema?
//   Images have ?w=320|640|1080 for variant selection.
//   Documents are stored as-is — one file, one key, no variants.
//   So there's nothing to validate in the query string.

export const retrieveDocumentParamsSchema = z.object({
  id: z
    .string()
    .uuid("id must be a valid UUID"),
});

export type RetrieveDocumentParams = z.infer<typeof retrieveDocumentParamsSchema>;