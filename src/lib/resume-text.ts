// Resume text extraction — reads the actual bytes of an uploaded file and
// returns its plain text. Everything runs on-device in the browser; nothing
// is uploaded to a server.
//
// Supported: .txt, .pdf (text layer only), .docx. Legacy .doc is rejected
// with a clear message because it has no reliable in-browser parser.
//
// The work is split in two honest stages so callers can show real progress:
//   1. readResumeFile — validates size/type and reads the file's bytes
//   2. parseResumeBytes — parses those bytes into plain text

export const MAX_RESUME_BYTES = 10 * 1024 * 1024; // 10MB, as advertised

export type ResumeTextErrorKind =
  | "unsupported"
  | "empty"
  | "unreadable"
  | "too-large"
  | "scanned";

/** An error with a message that is safe to show to the user as-is. */
export class ResumeTextError extends Error {
  readonly kind: ResumeTextErrorKind;
  constructor(message: string, kind: ResumeTextErrorKind) {
    super(message);
    this.name = "ResumeTextError";
    this.kind = kind;
  }
}

function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot + 1).toLowerCase();
}

export interface ResumeFileBytes {
  buffer: ArrayBuffer;
  ext: string;
  filename: string;
}

/** Stage 1: validate the file and read its bytes. */
export async function readResumeFile(file: File): Promise<ResumeFileBytes> {
  if (file.size > MAX_RESUME_BYTES) {
    throw new ResumeTextError(
      `“${file.name}” is larger than the 10MB limit. Please upload a smaller file.`,
      "too-large",
    );
  }
  const ext = extensionOf(file.name);
  if (ext === "doc") {
    throw new ResumeTextError(
      "Legacy .doc files are not supported. Please upload a PDF, DOCX, or TXT file instead.",
      "unsupported",
    );
  }
  if (ext !== "txt" && ext !== "pdf" && ext !== "docx") {
    throw new ResumeTextError(
      "That file type is not supported. Please upload a PDF, DOCX, or TXT file.",
      "unsupported",
    );
  }
  return { buffer: await file.arrayBuffer(), ext, filename: file.name };
}

async function parsePdf(buffer: ArrayBuffer): Promise<string> {
  // Lazy-loaded so the PDF parser (and its worker) only ships to users who
  // actually upload a PDF. The worker is bundled by Vite via the ?url import.
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  let pdf;
  try {
    pdf = await pdfjs.getDocument({ data: buffer }).promise;
  } catch {
    throw new ResumeTextError(
      "That PDF could not be opened. Make sure it is a valid PDF file and try again.",
      "unreadable",
    );
  }

  const parts: string[] = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const pageText = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ");
    if (pageText.trim()) parts.push(pageText);
  }

  const text = parts.join("\n");
  if (text.trim().length < 30) {
    // A valid PDF with (almost) no extractable text is almost always a scan
    // or an image-only export — there is nothing real to analyze.
    throw new ResumeTextError(
      "This PDF has no selectable text — it looks like a scanned image. Please upload a text-based PDF, a DOCX, or a TXT file instead.",
      "scanned",
    );
  }
  return text;
}

async function parseDocx(buffer: ArrayBuffer): Promise<string> {
  const mammoth = await import("mammoth");
  let result;
  try {
    result = await mammoth.extractRawText({ arrayBuffer: buffer });
  } catch {
    throw new ResumeTextError(
      "That DOCX file could not be read. Make sure it is a valid Word document and try again.",
      "unreadable",
    );
  }
  return result.value;
}

/** Stage 2: parse previously read bytes into plain text. */
export async function parseResumeBytes({ buffer, ext }: ResumeFileBytes): Promise<string> {
  let text: string;
  switch (ext) {
    case "txt":
      // TextDecoder instead of Blob.text() so this also works where Blob
      // lacks .text() (e.g. jsdom in tests).
      text = new TextDecoder().decode(buffer);
      break;
    case "pdf":
      text = await parsePdf(buffer);
      break;
    case "docx":
      text = await parseDocx(buffer);
      break;
    default:
      throw new ResumeTextError(
        "That file type is not supported. Please upload a PDF, DOCX, or TXT file.",
        "unsupported",
      );
  }

  if (!text || text.trim().length < 10) {
    throw new ResumeTextError(
      "We could not find any readable text in that file. Please check the file and try again.",
      "empty",
    );
  }
  return text;
}

/** Convenience wrapper: read + parse in one call. */
export async function extractResumeText(file: File): Promise<string> {
  return parseResumeBytes(await readResumeFile(file));
}
