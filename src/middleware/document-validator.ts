import path from "path";
import JSZip from "jszip";

// ─── Custom error (mirrors ImageValidationError pattern) ───────────
export class DocumentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentValidationError";
  }
}

// ─── Supported MIME types and their extensions ─────────────────────
//     DOCX/PPTX are resolved in Tier 2, not here.
const MIME_MAP = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "text/csv": "csv",
  "text/plain": "txt",
} as const;

export type SupportedMimeType = keyof typeof MIME_MAP;
export type SupportedExtension = (typeof MIME_MAP)[SupportedMimeType];

// ─── Magic byte signatures ─────────────────────────────────────────
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];       // DOC (legacy)
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];         // ZIP container

// ─── Result type ───────────────────────────────────────────────────
export interface DocumentValidationResult {
  mimeType: SupportedMimeType;
  extension: SupportedExtension;
  sanitizedName: string;
}
// -------------------------------------------------------
// Password-protection detection
// -------------------------------------------------------
// WHY: Encrypted documents produce empty metadata (0 pages,
// 0 words), bypass content limits, and can't be previewed
// or searched later. Reject early.
// -------------------------------------------------------

function checkPasswordProtected(buffer: Buffer, mimeType: string): void {
  if (mimeType === "application/pdf") {
    // PDF encryption: look for /Encrypt in the raw bytes.
    // This catches both user-password and owner-password PDFs.
    const pdfString = buffer.toString("latin1");
    if (pdfString.includes("/Encrypt")) {
      throw new DocumentValidationError(
        "Password-protected PDFs are not supported. Please remove the password and re-upload."
      );
    }
  }

  if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || 
    mimeType === "application/vnd.openxmlformats-officedocument.presentationml.presentation")  {
    // Encrypted OOXML files are ZIP archives containing an
    // "EncryptedPackage" entry instead of normal content.
    // If we got here, JSZip already opened the ZIP successfully
    // in tier-2 validation, so we can check the entries.
    //
    // We re-check the buffer for the EncryptedPackage filename
    // marker rather than parsing ZIP again (cheaper).
    const zipString = buffer.toString("latin1");
    if (zipString.includes("EncryptedPackage")) {
      throw new DocumentValidationError(
        "Password-protected documents are not supported. Please remove the password and re-upload."
      );
    }
  }

  if (mimeType === "application/msword") {
    // Encrypted .doc files use a different OLE2 stream layout.
    // The simplest check: look for the CLSID that Microsoft uses
    // for encrypted OLE2 documents. If present, the file is locked.
    // We also catch this later when officeparser fails to extract
    // text, but rejecting here gives a clearer error message.
    const docHex = buffer.toString("hex");
    // Microsoft Crypto Provider CLSID (little-endian in OLE2):
    // {0000061B-0000-0000-C000-000000000046} → encrypted document stream
    if (docHex.includes("0609020000000000c000000000000046")) {
      throw new DocumentValidationError(
        "Password-protected .doc files are not supported. Please remove the password and re-upload."
      );
    }
  }

  // CSV and TXT cannot be password-protected — no check needed.
}
// ─── Main validator ────────────────────────────────────────────────
// ─── Main validator ────────────────────────────────────────────────
export async function validateDocument(buffer: Buffer,claimedFilename: string): Promise<DocumentValidationResult> {
  if (buffer.length === 0) {
    throw new DocumentValidationError("Empty file");
  }

  // Sanitize the filename before anything else
  const sanitizedName = sanitizeFilename(claimedFilename);

  // Try each tier in order
  let detected: Omit<DocumentValidationResult, "sanitizedName"> | null = null;

  // Tier 1: Magic bytes — fast, reliable for PDF and DOC
  detected = detectByMagicBytes(buffer);

  // Tier 2: ZIP introspection — required for DOCX/PPTX
  if (!detected) {
    detected = await detectByZipIntrospection(buffer);
  }

  // Tier 3: Heuristics — for plain text formats (CSV, TXT)
  if (!detected) {
    detected = detectByHeuristics(buffer, sanitizedName);
  }

  // No tier matched — unsupported format
  if (!detected) {
    throw new DocumentValidationError(
      "Unsupported document type. Allowed: PDF, DOC, DOCX, PPTX, CSV, TXT"
    );
  }

  // Check for password protection AFTER type is confirmed
  checkPasswordProtected(buffer, detected.mimeType);

  return { ...detected, sanitizedName };
}

// ─── Tier 1: Magic bytes ──────────────────────────────────────────
function detectByMagicBytes(buffer: Buffer): Omit<DocumentValidationResult, "sanitizedName"> | null {
  if (matchesMagic(buffer, PDF_MAGIC)) {
    return { mimeType: "application/pdf", extension: "pdf" };
  }

  if (matchesMagic(buffer, OLE2_MAGIC)) {
    return { mimeType: "application/msword", extension: "doc" };
  }

  return null;
}

// ─── Tier 2: ZIP introspection for OOXML ──────────────────────────
//     DOCX, PPTX, XLSX are all ZIP archives.
//     We distinguish them by checking internal directory structure.
async function detectByZipIntrospection(buffer: Buffer): Promise<Omit<DocumentValidationResult, "sanitizedName"> | null> {
  // Not a ZIP? Skip.
  if (!matchesMagic(buffer, ZIP_MAGIC)) {
    return null;
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    // Corrupted ZIP — not a valid document
    throw new DocumentValidationError(
      "File has ZIP signature but is corrupted or unreadable"
    );
  }

  const entries = Object.keys(zip.files);

  // DOCX: contains word/document.xml
  if (entries.some((e) => e === "word/document.xml")) {
    return {
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      extension: "docx",
    };
  }

  // PPTX: contains ppt/presentation.xml
  if (entries.some((e) => e === "ppt/presentation.xml")) {
    return {
      mimeType:
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      extension: "pptx",
    };
  }

  // It's a valid ZIP, but not a document format we support
  throw new DocumentValidationError(
    "ZIP archive is not a supported document format (expected DOCX or PPTX)"
  );
}

// ─── Tier 3: Heuristics for plain text ────────────────────────────
function detectByHeuristics(buffer: Buffer,sanitizedName: string): Omit<DocumentValidationResult, "sanitizedName"> | null {
  // Must be valid UTF-8 text
  if (!isValidUtf8(buffer)) {
    return null;
  }

  const text = buffer.toString("utf-8");

  // Empty text after decode? Not a valid document.
  if (text.trim().length === 0) {
    throw new DocumentValidationError("File is empty or contains only whitespace");
  }

  // Check if it looks like CSV first (more specific wins)
  if (looksLikeCsv(text)) {
    return { mimeType: "text/csv", extension: "csv" };
  }

  // Fall back to extension for TXT
  const ext = path.extname(sanitizedName).slice(1).toLowerCase();
  if (["txt", "text", "csv"].includes(ext)) {
    // If extension says csv but content doesn't look like csv,
    // still accept as plain text
    return { mimeType: "text/plain", extension: "txt" };
  }

  return null;
}

// ─── Helper: match magic bytes ────────────────────────────────────
function matchesMagic(buffer: Buffer, signature: number[]): boolean {
  if (buffer.length < signature.length) return false;
  return signature.every((byte, i) => buffer[i] === byte);
}

// ─── Helper: UTF-8 validation ─────────────────────────────────────
//     Checks for replacement characters that indicate invalid UTF-8.
//     Also rejects buffers with null bytes (binary files).
function isValidUtf8(buffer: Buffer): boolean {
  // Null bytes → binary file, not text
  if (buffer.includes(0x00)) return false;

  // Decode and check for replacement character (U+FFFD)
  // which indicates the buffer contained invalid UTF-8 sequences
  const text = buffer.toString("utf-8");
  return !text.includes("\uFFFD");
}

// ─── Helper: CSV heuristic ────────────────────────────────────────
//     A file "looks like CSV" if:
//     1. It has at least 2 non-empty lines
//     2. At least 2 columns (commas in the first line)
//     3. Comma count is consistent across the first N lines
//        (allows some variance for quoted fields)
function looksLikeCsv(text: string): boolean {
  const lines = text.split("\n").filter((line) => line.trim().length > 0);

  // Need at least 2 rows (header + 1 data row)
  if (lines.length < 2) return false;

  const commaCountFirstLine = countDelimiters(lines[0], ",");

  // Need at least 1 comma (2+ columns)
  if (commaCountFirstLine < 1) return false;

  // Check consistency across first 10 lines (or fewer)
  const sampleSize = Math.min(lines.length, 10);
  let consistentLines = 0;

  for (let i = 0; i < sampleSize; i++) {
    const count = countDelimiters(lines[i], ",");
    // Allow +/- 1 variance for quoted fields containing commas
    if (Math.abs(count - commaCountFirstLine) <= 1) {
      consistentLines++;
    }
  }

  // At least 80% of sampled lines should have consistent comma count
  return consistentLines / sampleSize >= 0.8;
}

// ─── Helper: count delimiters (ignoring quoted sections) ──────────
function countDelimiters(line: string, delimiter: string): number {
  let count = 0;
  let inQuotes = false;

  for (const char of line) {
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === delimiter && !inQuotes) {
      count++;
    }
  }

  return count;
}

// ─── Filename sanitization ────────────────────────────────────────
//     Strips path traversal, null bytes, OS-illegal characters.
//     Limits total length to 255 characters.
export function sanitizeFilename(filename: string): string {
  let sanitized = filename;

  // 1. Take only the basename (strip any directory path)
  sanitized = path.basename(sanitized);

  // 2. Remove null bytes
  sanitized = sanitized.replace(/\0/g, "");

  // 3. Remove OS-illegal characters
  //    Windows: \ / : * ? " < > |
  //    Also strip control characters (0x00-0x1F)
  sanitized = sanitized.replace(/[\\/:*?"<>|\x00-\x1f]/g, "");

  // 4. Remove leading/trailing dots and spaces (Windows issue)
  sanitized = sanitized.replace(/^[\s.]+|[\s.]+$/g, "");

  // 5. Limit to 255 characters (filesystem limit)
  if (sanitized.length > 255) {
    const ext = path.extname(sanitized);
    const nameWithoutExt = sanitized.slice(0, 255 - ext.length);
    sanitized = nameWithoutExt + ext;
  }

  // 6. If nothing remains after sanitization, use a default
  if (sanitized.length === 0) {
    sanitized = "unnamed-document";
  }

  return sanitized;
}