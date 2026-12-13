import { money } from "@/lib/ui";
import { getRent, SCENARIOS, usd } from "./audit-demo-data";

export const { invoice, line, leaseAmount, source } = getRent("issues");
export const { lateFee, managerEmail } = SCENARIOS.issues.snapshot.lease;
export const due = lateFee.dueDay + lateFee.graceDays;
const payment = SCENARIOS.issues.snapshot.payments.find((item) => item.dueDate === invoice.dueDate)!;
export const sample = { rent: line.amount.cents, day: new Date(payment.paidAt).getUTCDate() };

// This isolated simulation only explores the rent and late fee rules. The original
// five-finding sample and the signed-in audit keep their own immutable data.
export function evaluateExample({ rent, day }: typeof sample) {
  const over = money(Math.max(0, rent - leaseAmount.cents));
  const fee = money(day <= due ? lateFee.amount.cents : 0);
  const total = money(over.cents + fee.cents);
  const rentText =
    over.cents > 0
      ? `My December rent was billed at ${usd(money(rent))}. Section 3.1 sets it at ${usd(leaseAmount)}, a difference of ${usd(over)}.`
      : "";
  const feeText =
    fee.cents > 0
      ? `I paid on December ${day}, within the grace period in Section 5.1. My statement includes a ${usd(fee)} late fee.`
      : "";
  const message = total.cents
    ? [
        "Hello,",
        [rentText, feeText].filter(Boolean).join(" "),
        "Could you check my statement and correct any errors?",
        "Thank you,\nAlex Demo",
      ].join("\n\n")
    : "";
  return { over, fee, total, message };
}
