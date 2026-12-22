// src/middleware/upload.ts

import multer from "multer";
import { BadRequestError } from "../errors";

// Memory storage = file stays in RAM as a Buffer
// We NEED the buffer for: magic-byte sniffing, sharp resizing, checksum
// We never write the raw upload to disk — it goes to MinIO/R2 after processing

const storage = multer.memoryStorage();

// File filter — first line of defense before we even read the bytes
const fileFilter: multer.Options["fileFilter"] = (_req, file, cb) => {
  // Check the CLIENT-REPORTED mime type (not trusted, but cheap first check)
  // Real validation happens later with file-type magic bytes (Step 9)
  const allowedMimes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/svg+xml",
  ];

  if (!allowedMimes.includes(file.mimetype)) {
    cb(new BadRequestError(`File type ${file.mimetype} is not allowed`));
    return;
  }

  cb(null, true);
};

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB in bytes
    files: 1,                    // only one file per request
  },
});