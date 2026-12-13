// lib/extract/schema.ts. What the model is asked to record, as zod schemas (also sent to the model as the tool's JSON
// Schema). Amounts are decimal-dollar STRINGS exactly as printed; our code converts them to integer cents, so the model
// never does arithmetic. Every cited value carries a verbatim excerpt that our code cross-checks against the amount.
import { z } from "zod";

const Amount = z
  .string()
  .describe(
    'Decimal dollars exactly as printed, digits only with an optional minus and decimal point, e.g. "2500.00". Credits are negative.',
  );
const DateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, "not a real calendar date");
const Description = z.string().min(1).describe("The label exactly as printed in the document.");

const cite = {
  section: z.string().nullable().describe('Section or clause label as printed, e.g. "Section 3.1". null if none.'),
  page: z.number().int().min(1).nullable().describe("1-based page number where the text appears. null if unknown."),
  excerpt: z
    .string()
    .min(1)
    .describe("Verbatim text copied from the document that contains the amount. At most 300 characters."),
};

const meta = {
  confidence: z.enum(["high", "medium", "low"]).describe("How sure you are that every value was read correctly."),
  warnings: z
    .array(z.string())
    .describe("Short notes for the renter about anything missing, unclear, or hard to read."),
};

export const RawLeaseSchema = z.object({
  startDate: DateStr.nullable(),
  endDate: DateStr.nullable().describe("End of the lease term. null for month-to-month or if not stated."),
  monthlyRent: z.object({ amount: Amount, ...cite }).nullable(),
  fees: z
    .array(z.object({ description: Description, amount: Amount, ...cite }))
    .describe("Recurring monthly fees only (amenity, pet, parking...). Not rent, deposits or one-time charges."),
  concessions: z
    .array(
      z.object({
        description: Description,
        amount: Amount.describe("Positive dollars of the monthly discount or credit."),
        startDate: DateStr.nullable(),
        endDate: DateStr.nullable(),
        ...cite,
      }),
    )
    .describe("Discounts, free rent or credits the lease grants. Empty if none."),
  lateFee: z
    .object({
      amount: Amount,
      dueDay: z.number().int().min(1).max(31).describe("Day of the month rent is due."),
      graceDays: z.number().int().min(0).max(60).describe("Days after the due day before the fee applies."),
      ...cite,
    })
    .nullable(),
  managerEmail: z.string().nullable().describe("Property manager or landlord email if printed. null otherwise."),
  ...meta,
});

export const RawInvoiceSchema = z.object({
  period: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "expected YYYY-MM with month 01-12")
    .nullable()
    .describe("The billing month the charges are for, YYYY-MM."),
  invoiceDate: DateStr.nullable().describe("Date the invoice was issued. null if not printed."),
  dueDate: DateStr.nullable(),
  total: Amount.nullable().describe("Total due exactly as printed. null if not printed."),
  lines: z
    .array(
      z.object({
        description: Description,
        amount: Amount,
        category: z.enum(["rent", "fee", "utility", "concession", "tax", "other"]),
        utilityKind: z
          .enum(["water", "electric", "gas", "trash", "internet", "other"])
          .nullable()
          .describe("Only for utility lines."),
        page: z.number().int().min(1).nullable(),
      }),
    )
    .describe(
      "Every charge and credit line, one entry per printed line. Never merge or drop repeated lines. Credits are negative.",
    ),
  ...meta,
});

export type RawLease = z.infer<typeof RawLeaseSchema>;
export type RawInvoice = z.infer<typeof RawInvoiceSchema>;

/** JSON Schema for the model's tool input. */
export function toolSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _omit, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}
