// Sample data for the landing-page audit demo. These are the same fictional numbers as the demo account
// (fixtures/demo.*), restated here so the marketing page needs no network call. Not a real renter's records.

export type Scenario = "issues" | "clean";
export type Confidence = "High" | "Medium" | "Low";

export type DemoFinding = {
  id: string;
  title: string;
  excess: number;
  confidence: Confidence;
  rule: string;
  source: string;
  quote?: string;
  detail: string;
  inquiry: string;
};

export type DemoLine = {
  id: string;
  label: string;
  amount: number;
  /** Set when a rule flags this line. */
  finding?: DemoFinding;
};

const rentMismatch: DemoFinding = {
  id: "rent",
  title: "Rent is $100 above the lease",
  excess: 100,
  confidence: "High",
  rule: "rent_mismatch.v1",
  source: "Lease, Section 3.1",
  quote: "Monthly base rent shall be $2,500 through December 2026.",
  detail: "The December invoice charges $2,600 in base rent. The lease amount is $2,500.",
  inquiry:
    "My lease (Section 3.1) sets my monthly base rent at $2,500 through December 2026, but my December invoice shows a base rent charge of $2,600, a difference of $100. Could you please clarify this charge and, if appropriate, correct it on my account?",
};

const duplicate: DemoFinding = {
  id: "duplicate",
  title: "Amenity fee appears twice",
  excess: 50,
  confidence: "High",
  rule: "duplicate_charge.v1",
  source: "Lease, Section 4.2",
  quote: "Tenant shall pay a monthly amenity fee of $50.",
  detail: "The lease lists one $50 monthly amenity fee. The invoice has the same fee on two lines.",
  inquiry:
    "My lease (Section 4.2) lists one $50 monthly amenity fee, but my December invoice shows the amenity fee twice. Could you please clarify the second charge and, if appropriate, correct it on my account?",
};

const lateFee: DemoFinding = {
  id: "late",
  title: "Late fee on an on-time payment",
  excess: 50,
  confidence: "High",
  rule: "late_fee_on_time.v1",
  source: "Lease, Section 5.1 and payment record",
  quote: "A $50 late fee applies if rent is not received within 4 days of the due date.",
  detail: "Autopay paid on December 1. The grace period ran through December 5. The late fee posted on December 6.",
  inquiry:
    "My December rent was paid by autopay on December 1, within the grace period in Section 5.1 of my lease, but a $50 late fee was posted on December 6. Could you please clarify why it was charged and, if appropriate, remove it?",
};

const adminFee: DemoFinding = {
  id: "admin",
  title: "Administrative fee not in the lease",
  excess: 45,
  confidence: "Medium",
  rule: "unexplained_fee.v1",
  source: "Invoice line and lease fee schedule",
  detail: "A $45 administrative fee matches no fee in the lease. An amendment could explain it, so it is worth asking.",
  inquiry:
    "My December invoice includes a $45 administrative fee that I can't find in my lease. Could you point me to where it comes from, or let me know if there is an amendment I should have?",
};

const water: DemoFinding = {
  id: "water",
  title: "Water is 2.8x the recent average",
  excess: 180,
  confidence: "Low",
  rule: "utility_anomaly.v1",
  source: "Trailing three months of water bills",
  detail:
    "September $96, October $104, November $100: about $100 on average. December is $280. Flagged for review only.",
  inquiry:
    "My December water charge is $280, compared with about $100 in recent months. Could you share the meter readings or billing details behind it?",
};

export const SCENARIOS: Record<Scenario, { lines: DemoLine[]; billed: number; expected: number }> = {
  issues: {
    billed: 3100,
    expected: 2675,
    lines: [
      { id: "rent", label: "Base rent", amount: 2600, finding: rentMismatch },
      { id: "amenity", label: "Amenity fee", amount: 50 },
      { id: "amenity-2", label: "Amenity fee", amount: 50, finding: duplicate },
      { id: "pet", label: "Pet rent", amount: 25 },
      { id: "late", label: "Late fee", amount: 50, finding: lateFee },
      { id: "admin", label: "Administrative fee", amount: 45, finding: adminFee },
      { id: "water", label: "Water", amount: 280, finding: water },
    ],
  },
  clean: {
    billed: 2675,
    expected: 2675,
    lines: [
      { id: "rent", label: "Base rent", amount: 2500 },
      { id: "amenity", label: "Amenity fee", amount: 50 },
      { id: "pet", label: "Pet rent", amount: 25 },
      { id: "water", label: "Water", amount: 100 },
    ],
  },
};

export const usd = (value: number) =>
  value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
