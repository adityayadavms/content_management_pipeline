// -------------------------------------------------------
// Content limits configuration
// -------------------------------------------------------
// WHY: Configurable per-format limits for page count, word
// count, slide count, and row count. Change these numbers
// to match your team lead's requirements.
// -------------------------------------------------------

export interface ContentLimits {
  maxPages?: number;
  maxWords?: number;
  maxSlides?: number;
  maxRows?: number;
  maxCharacters?: number;
}

// MIME constants (same as document-validator.ts)
const PDF = "application/pdf";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PPTX =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const DOC = "application/msword";
const CSV = "text/csv";
const TXT = "text/plain";

// -------------------------------------------------------
// Change these numbers to whatever your team lead wants.
// Set a field to undefined (or remove it) to skip that check.
// -------------------------------------------------------
const DEFAULT_LIMITS: Record<string, ContentLimits> = {
  [PDF]:  { maxPages: 50, maxWords: 25_000 },
  [DOCX]: { maxPages: 50, maxWords: 25_000 },
  [PPTX]: { maxSlides: 50 },
  [DOC]:  { maxPages: 50, maxWords: 25_000 },
  [CSV]:  { maxRows: 50_000 },
  [TXT]:  { maxWords: 25_000, maxCharacters: 500_000 },
};

export function getLimitsForMime(mimeType: string): ContentLimits {
  return DEFAULT_LIMITS[mimeType] ?? {};
}