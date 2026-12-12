// lib/extract. Lane 3 owns. Claude reads an uploaded lease, renewal offer or invoice and records its terms; our code
// converts, cross-checks and validates them. The document is UNTRUSTED DATA: the model's only tool is a recorder, nothing in
// a document can trigger an action, and every value gets a consistency check against its own quoted excerpt (not independent verification).
//
// Pipeline: file checks -> model (forced tool call) -> zod -> retry once with the reasons -> normalize (cents, excerpt
// consistency check, totals, injection flags) -> ExtractedDocument. Unreadable documents come back with no lease/invoice,
// confidence "low" and a warning, so the UI can ask for a clearer copy.
import type { z } from "zod";
import type { DocKind, ExtractedDocument } from "../contracts";
import { BadRequest, isFixtureMode } from "../errors";
import { loadFixture } from "../fixtures";
import type { ExtractDocument } from "../seams";
import { TruncatedError, createAnthropicExtractClient, type ExtractClient, type FileMime } from "./client";
import { normalizeInvoice, normalizeLease, worst } from "./normalize";
import { INSTRUCTION, SYSTEM, TOOL, feedbackText } from "./prompts";
import { RawInvoiceSchema, RawLeaseSchema, toolSchema } from "./schema";

export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export interface ExtractDeps {
  /** Inject a client (tests). Omitted -> built from the environment; null -> extraction is unavailable. */
  client?: ExtractClient | null;
}

const hasPrefix = (b: Uint8Array, prefix: number[], from = 0): boolean => prefix.every((v, i) => b[from + i] === v);

function detectMime(bytes: Uint8Array, claimed: string, sniff = true): FileMime {
  const type = claimed.split(";")[0]!.trim().toLowerCase();
  if (type === "application/pdf") {
    if (!sniff) return "application/pdf";
    const head = Buffer.from(bytes.subarray(0, 1024)).toString("latin1");
    if (!head.includes("%PDF-")) throw new BadRequest("invalid_file", "This file does not look like a PDF.");
    return "application/pdf";
  }
  if (type === "image/png") {
    if (sniff && !hasPrefix(bytes, [0x89, 0x50, 0x4e, 0x47]))
      throw new BadRequest("invalid_file", "This file does not look like a PNG image.");
    return "image/png";
  }
  if (type === "image/jpeg" || type === "image/jpg") {
    if (sniff && !hasPrefix(bytes, [0xff, 0xd8, 0xff]))
      throw new BadRequest("invalid_file", "This file does not look like a JPEG image.");
    return "image/jpeg";
  }
  throw new BadRequest("unsupported_type", "Upload a PDF, PNG or JPEG file.");
}

const safeName = (name: string): string =>
  name
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .split(/[\\/]/)
    .pop()!
    .trim()
    .slice(0, 200) || "document";

const unavailable = (): BadRequest =>
  new BadRequest(
    "extraction_unavailable",
    "Reading documents is temporarily unavailable. Please try again in a moment.",
  );

async function callModel<S extends z.ZodType>(
  client: ExtractClient,
  schema: S,
  base: Omit<Parameters<ExtractClient["extract"]>[0], "feedback">,
): Promise<z.infer<S> | undefined> {
  let feedback: string | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    let output: unknown;
    try {
      output = await client.extract(feedback ? { ...base, feedback } : base);
    } catch (e) {
      if (e instanceof TruncatedError)
        throw new BadRequest(
          "extraction_truncated",
          "This document is too long or dense to read completely. Try a shorter or clearer copy.",
        );
      throw unavailable();
    }
    const parsed = schema.safeParse(output);
    if (parsed.success) return parsed.data;
    const problems =
      output === undefined
        ? ["No tool call was made."]
        : parsed.error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    feedback = feedbackText(problems);
  }
  return undefined;
}

const unreadable = (kind: DocKind, fileName: string): ExtractedDocument => ({
  kind,
  fileName,
  confidence: "low",
  warnings: ["This document could not be read reliably. Try a clearer or complete copy."],
});

/** `sniff: false` skips the content-signature check (fixture mode, where the file is never read). */
function checkFile(bytes: Uint8Array, mimeType: string, sniff = true): FileMime {
  if (bytes.byteLength === 0) throw new BadRequest("empty_file", "The file is empty.");
  if (bytes.byteLength > MAX_FILE_BYTES)
    throw new BadRequest("file_too_large", "The file is too large. The limit is 20 MB.");
  return detectMime(bytes, mimeType, sniff);
}

/** Build an extractor around a client. Tests inject a fake. */
export function createExtractor(deps: ExtractDeps = {}): ExtractDocument {
  return async ({ fileName, mimeType, bytes, kind }) => {
    const mime = checkFile(bytes, mimeType);
    const name = safeName(fileName);
    const client = deps.client !== undefined ? deps.client : createAnthropicExtractClient();
    if (!client) throw unavailable();

    const tool = TOOL[kind];
    const base = {
      kind,
      system: SYSTEM[kind],
      instruction: INSTRUCTION[kind],
      file: { mimeType: mime, base64: Buffer.from(bytes).toString("base64") },
      tool: { ...tool, inputSchema: toolSchema(kind === "invoice" ? RawInvoiceSchema : RawLeaseSchema) },
    };

    if (kind === "invoice") {
      const raw = await callModel(client, RawInvoiceSchema, base);
      if (!raw) return unreadable(kind, name);
      const n = normalizeInvoice(raw, { fileName: name });
      return {
        kind,
        fileName: name,
        ...(n.value ? { invoice: n.value } : {}),
        confidence: n.value ? n.confidence : "low",
        warnings: n.warnings,
      };
    }
    const raw = await callModel(client, RawLeaseSchema, base);
    if (!raw) return unreadable(kind, name);
    const n = normalizeLease(raw, { fileName: name, kind });
    return {
      kind,
      fileName: name,
      ...(n.value ? { lease: n.value } : {}),
      confidence: n.value ? n.confidence : worst(n.confidence, "low"),
      warnings: n.warnings,
    };
  };
}

/** The seam. Fixture mode returns the demo documents (so the demo never depends on a live model); otherwise Claude reads the file. */
export const extractDocument: ExtractDocument = async (input) => {
  if (isFixtureMode()) {
    // The demo never reads the bytes, so only check size and type. The smoke script uploads a 4-byte stub.
    checkFile(input.bytes, input.mimeType, false);
    const doc = loadFixture(`extract.${input.kind}`);
    const note = "DEMO DATA: this is sample data, not your document.";
    return { ...doc, warnings: [note, ...doc.warnings.filter((w) => w !== note)] };
  }
  return createExtractor()(input);
};
