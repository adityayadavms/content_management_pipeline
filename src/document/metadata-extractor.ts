import logger from "../logger";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PdfMetadata {
  pages: number;
  author: string | null;
  title: string | null;
  creator: string | null;
  textLength: number;
}

export interface DocxMetadata {
  wordCount: number;
  textLength: number;
  paragraphCount: number;
}

export interface PptxMetadata {
  slideCount: number;
  textLength: number;
  wordCount: number;
}

export interface CsvMetadata {
  rowCount: number;
  columnCount: number;
  columns: string[];
}

export interface TxtMetadata {
  lineCount: number;
  wordCount: number;
  charCount: number;
  encoding: string;
}

// DOC (legacy .doc) uses officeparser just like DOCX — same shape
export type DocMetadata = DocxMetadata;

export type DocumentMetadata =
  | PdfMetadata
  | DocxMetadata
  | PptxMetadata
  | CsvMetadata
  | TxtMetadata
  | DocMetadata;

// ---------------------------------------------------------------------------
// MIME constants (match document-validator.ts)
// ---------------------------------------------------------------------------

const MIME = {
  PDF: "application/pdf",
  DOCX: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  PPTX: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  DOC: "application/msword",
  CSV: "text/csv",
  TXT: "text/plain",
} as const;

// ---------------------------------------------------------------------------
// Individual extractors
// ---------------------------------------------------------------------------

async function extractPdf(buffer: Buffer): Promise<PdfMetadata> {
  // pdf-parse is CJS. Dynamic import returns { default: fn } at runtime,
  // but TypeScript's type resolution can't see the callable signature
  // through the interop layer. We cast to bypass the type mismatch —
  // at runtime this works correctly.
  const mod = await import("pdf-parse");
  const pdfParse = (mod as unknown as { default: (buf: Buffer) => Promise<{
    numpages: number;
    info?: { Author?: string; Title?: string; Creator?: string };
    text: string;
  }> }).default;

  const data = await pdfParse(buffer);

  return {
    pages: data.numpages,
    author: data.info?.Author ?? null,
    title: data.info?.Title ?? null,
    creator: data.info?.Creator ?? null,
    textLength: data.text.length,
  };
}

async function extractDocx(buffer: Buffer): Promise<DocxMetadata> {
  // officeparser v6 API: OfficeParser.parseOffice() returns an AST.
  // Call .toText() on the AST to get plain text.
  const { OfficeParser } = await import("officeparser");
  const ast = await OfficeParser.parseOffice(buffer);
  const text: string = (ast as any).toText();

  const words = text.split(/\s+/).filter(Boolean);
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  return {
    wordCount: words.length,
    textLength: text.length,
    paragraphCount: paragraphs.length,
  };
}

async function extractPptx(buffer: Buffer): Promise<PptxMetadata> {
  const { OfficeParser } = await import("officeparser");
  const ast = await OfficeParser.parseOffice(buffer);
  const text: string = (ast as any).toText();

  const words = text.split(/\s+/).filter(Boolean);

  // officeparser v6 AST separates slides with double-newline blocks.
  // Each non-empty block ≈ one slide's text content.
  // Confidence: ~80%. For exact counts we'd unzip and count
  // ppt/slides/slide*.xml entries, but that's overkill for metadata.
  const slideBlocks = text
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  return {
    slideCount: slideBlocks.length,
    textLength: text.length,
    wordCount: words.length,
  };
}

async function extractDoc(buffer: Buffer): Promise<DocMetadata> {
  const { OfficeParser } = await import("officeparser");
  const ast = await OfficeParser.parseOffice(buffer);
  const text: string = (ast as any).toText();

  const words = text.split(/\s+/).filter(Boolean);
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  return {
    wordCount: words.length,
    textLength: text.length,
    paragraphCount: paragraphs.length,
  };
}

function extractCsv(buffer: Buffer): CsvMetadata {
  const text = buffer.toString("utf-8");
  const lines = text.split("\n").filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    return { rowCount: 0, columnCount: 0, columns: [] };
  }

  const headers = parseCSVRow(lines[0]);

  return {
    rowCount: Math.max(0, lines.length - 1),
    columnCount: headers.length,
    columns: headers,
  };
}

function extractTxt(buffer: Buffer): TxtMetadata {
  const text = buffer.toString("utf-8");
  const lines = text.split("\n");
  const words = text.split(/\s+/).filter(Boolean);

  return {
    lineCount: lines.length,
    wordCount: words.length,
    charCount: text.length,
    encoding: "utf-8",
  };
}

// ---------------------------------------------------------------------------
// CSV row parser (quote-aware)
// ---------------------------------------------------------------------------

function parseCSVRow(row: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;
  let i = 0;

  while (i < row.length) {
    const char = row[i];

    if (inQuotes) {
      if (char === '"') {
        if (i + 1 < row.length && row[i + 1] === '"') {
          current += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      current += char;
      i++;
    } else {
      if (char === '"') {
        inQuotes = true;
        i++;
        continue;
      }
      if (char === ",") {
        fields.push(current.trim());
        current = "";
        i++;
        continue;
      }
      current += char;
      i++;
    }
  }

  fields.push(current.trim());

  return fields;
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export async function extractMetadata(
  buffer: Buffer,
  mimeType: string
): Promise<DocumentMetadata | null> {
  try {
    switch (mimeType) {
      case MIME.PDF:
        return await extractPdf(buffer);

      case MIME.DOCX:
        return await extractDocx(buffer);

      case MIME.PPTX:
        return await extractPptx(buffer);

      case MIME.DOC:
        return await extractDoc(buffer);

      case MIME.CSV:
        return extractCsv(buffer);

      case MIME.TXT:
        return extractTxt(buffer);

      default:
        logger.warn({ mimeType }, "No metadata extractor for MIME type");
        return null;
    }
  } catch (error) {
    logger.error(
      { error, mimeType },
      "Metadata extraction failed — continuing without metadata"
    );
    return null;
  }
}