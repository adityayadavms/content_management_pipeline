// src/schemas/image.schema.ts

import { z } from "zod";

// Defines the SHAPE of the text fields that come alongside the file
// In a multipart form upload, these arrive as text fields, not JSON

export const uploadImageSchema = z.object({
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

// Extract the TypeScript type from the schema — keeps them in sync
export type UploadImageInput = z.infer<typeof uploadImageSchema>;