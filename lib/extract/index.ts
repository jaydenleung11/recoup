// lib/extract. Lane 3 owns. Claude PDF extraction -> LeaseTerms / Invoice, zod-validated.
// Document text is UNTRUSTED DATA, never instructions.
import type { ExtractDocument } from "../seams";
import { loadFixture } from "../fixtures";
import { NotImplemented, isFixtureMode } from "../errors";

export const extractDocument: ExtractDocument = async ({ kind, fileName }) => {
  if (!isFixtureMode()) throw new NotImplemented(3, "extractDocument (Claude extraction)");
  const doc = loadFixture(`extract.${kind}`);
  return { ...doc, fileName: fileName || doc.fileName };
};
