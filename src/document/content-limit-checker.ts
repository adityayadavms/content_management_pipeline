// -------------------------------------------------------
// Content limit checker
// -------------------------------------------------------
// WHY: Checks parsed metadata against configured limits.
// Called AFTER extractMetadata() but BEFORE storage.put()
// so rejected files never waste storage space.
//
// If metadata is null (parsing failed), we allow the file
// through — we can't reject what we can't measure.
// -------------------------------------------------------

import { getLimitsForMime } from "./content-limits";
import { DocumentValidationError } from "../middleware/document-validator";
import type { DocumentMetadata } from "./metadata-extractor";
import logger from "../logger";

export function checkContentLimits(
  metadata: DocumentMetadata | null,
  mimeType: string,
): void {
  // -------------------------------------------------------
  // If metadata extraction failed, we have nothing to check.
  // Allow the file through — the alternative is rejecting
  // every file whose parser hiccupped, which is worse.
  // -------------------------------------------------------
  if (!metadata) {
    logger.warn({ mimeType }, "No metadata available — skipping content limit check");
    return;
  }

  const limits = getLimitsForMime(mimeType);

  // Page limit (PDF) — field is "pages" in PdfMetadata
  if (
    limits.maxPages !== undefined &&
    "pages" in metadata &&
    typeof metadata.pages === "number" &&
    metadata.pages > limits.maxPages
  ) {
    throw new DocumentValidationError(
      `Document exceeds page limit: ${metadata.pages} pages (maximum allowed: ${limits.maxPages})`,
    );
  }

  // Word limit (DOCX, DOC, PPTX, TXT) — field is "wordCount"
  if (
    limits.maxWords !== undefined &&
    "wordCount" in metadata &&
    typeof metadata.wordCount === "number" &&
    metadata.wordCount > limits.maxWords
  ) {
    throw new DocumentValidationError(
      `Document exceeds word limit: ${metadata.wordCount} words (maximum allowed: ${limits.maxWords})`,
    );
  }

  // Slide limit (PPTX) — field is "slideCount"
  if (
    limits.maxSlides !== undefined &&
    "slideCount" in metadata &&
    typeof metadata.slideCount === "number" &&
    metadata.slideCount > limits.maxSlides
  ) {
    throw new DocumentValidationError(
      `Presentation exceeds slide limit: ${metadata.slideCount} slides (maximum allowed: ${limits.maxSlides})`,
    );
  }

  // Row limit (CSV) — field is "rowCount"
  if (
    limits.maxRows !== undefined &&
    "rowCount" in metadata &&
    typeof metadata.rowCount === "number" &&
    metadata.rowCount > limits.maxRows
  ) {
    throw new DocumentValidationError(
      `CSV exceeds row limit: ${metadata.rowCount} rows (maximum allowed: ${limits.maxRows})`,
    );
  }

  // Character limit (TXT) — field is "charCount" not "characterCount"
  if (
    limits.maxCharacters !== undefined &&
    "charCount" in metadata &&
    typeof metadata.charCount === "number" &&
    metadata.charCount > limits.maxCharacters
  ) {
    throw new DocumentValidationError(
      `Text file exceeds character limit: ${metadata.charCount} characters (maximum allowed: ${limits.maxCharacters})`,
    );
  }

  logger.debug({ mimeType, metadata }, "Content limits check passed");
}