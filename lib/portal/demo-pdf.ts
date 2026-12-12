// lib/portal/demo-pdf.ts (Lane 2, portal-fetch). A FAKE invoice PDF for the mock portal, built from fixtures/demo data
// (no real data). Uncompressed text, labelled DEMO DATA, with a correct xref table.
import type { Invoice } from "../contracts";
import { loadFixture } from "../fixtures";

const usd = (cents: number) => `$${(cents / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
const pdfText = (s: string) => s.replace(/[^\x20-\x7e]/g, "?").replace(/([\\()])/g, "\\$1");

export function latestDemoInvoice(): Invoice {
  const invoices = [...loadFixture("demo.snapshot").invoices].sort((a, b) => a.period.localeCompare(b.period));
  return invoices[invoices.length - 1];
}

export function buildDemoInvoicePdf(invoice: Invoice = latestDemoInvoice()): Uint8Array {
  const lines = [
    "DEMO DATA - sample invoice from the Recoup mock resident portal",
    `Invoice ${invoice.id}   Period ${invoice.period}   Due ${invoice.dueDate}`,
    "",
    ...invoice.lines.map((l) => `${l.description}   ${usd(l.amount.cents)}`),
    "",
    `Total due   ${usd(invoice.total.cents)}`,
  ];
  const content = [
    "BT",
    "/F1 11 Tf",
    "14 TL",
    "56 760 Td",
    ...lines.map((l, i) => `${i === 0 ? "" : "T* "}(${pdfText(l)}) Tj`),
    "ET",
  ].join("\n");

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`,
    "<< /Title (DEMO DATA invoice) /Producer (Recoup demo portal) >>",
  ];

  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, "latin1"));
}
