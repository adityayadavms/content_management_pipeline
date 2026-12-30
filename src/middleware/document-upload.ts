// -------------------------------------------------------
// Multer config for document uploads
// -------------------------------------------------------
// WHY no fileFilter: Multer relies on the client-reported
// MIME type, which varies wildly across browsers and tools.
// Postman sends DOCX as "application/zip", some browsers
// send it as "application/octet-stream". Our 3-tier
// document validator (magic bytes → ZIP introspection →
// heuristics) handles type checking properly using actual
// file contents, not client claims.
//
// Multer's job: enforce size limit only (20 MB, single file).
// Document validator's job: verify the file is actually
// a supported format.
// -------------------------------------------------------

import multer from "multer";

const storage = multer.memoryStorage();

export const documentUpload = multer({
  storage,
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB
    files: 1,
  },
});