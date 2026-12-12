"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import type { Finding, Money } from "@/lib/contracts";
import { currency } from "./evidence";
import "./credit-lab.css";

const chargeNames = {
  rent_mismatch: "Rent difference",
  duplicate_charge: "Duplicate charge",
  late_fee_on_time: "Late fee",
  unexplained_fee: "Unlisted fee",
  utility_anomaly: "Utility spike",
  missing_concession: "Missing credit",
};
const palette = ["#ff9db9", "#ffbe91", "#c8baff", "#9fe2cb", "#bd81bb"];

// Keep each segment in place when it is deselected, so it can be added back.
function arc(start: number, share: number) {
  const angle = share * 2 * Math.PI;
  const gap = Math.min(0.023, angle / 5);
  const point = (a: number) => [125 + 99 * Math.sin(a), 125 - 99 * Math.cos(a)].join(" ");
  const from = start * 2 * Math.PI + gap;
  return `M ${point(from)} A 99 99 0 ${angle - 2 * gap > Math.PI ? 1 : 0} 1 ${point(from + angle - 2 * gap)}`;
}

export function CreditLab({ findings, billed }: { findings: Finding[]; billed: Money }) {
  const [excluded, setExcluded] = useState<string[]>([]);
  const [active, setActive] = useState<string>();
  const choices = findings.filter((item) => item.recoverable.cents > 0);
  if (!choices.length) return <p className="muted">No flagged charges to compare this month.</p>;
  const total = choices.reduce((sum, f) => sum + f.recoverable.cents, 0);
  const included = choices.filter((f) => !excluded.includes(f.id));
  const credit = included.reduce((sum, f) => sum + f.recoverable.cents, 0);
  const newBill = currency({ ...billed, cents: billed.cents - credit });
  const proposedCredit = currency({ ...billed, cents: credit });
  const items = choices.map((item, i) => {
    const offset = choices.slice(0, i).reduce((sum, f) => sum + f.recoverable.cents, 0);
    return {
      ...item,
      path: arc(offset / total, item.recoverable.cents / total),
      checked: !excluded.includes(item.id),
      color: palette[i % palette.length],
      label: chargeNames[item.kind],
      amount: currency(item.recoverable),
    };
  });
  function toggle(id: string) {
    setExcluded((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }
  return (
    <section className="credit-lab">
      <h2>What if these charges were credited?</h2>
      <p className="muted">Choose a segment or charge to see how your bill would change.</p>
      <div className="credit-layout">
        <div className="credit-ring">
          <svg role="group" aria-label="Potential credits by charge" viewBox="0 0 250 250">
            {items.map((item, i) => (
              <path
                key={item.id}
                role="button"
                tabIndex={0}
                aria-pressed={item.checked}
                aria-label={item.label + " · " + item.amount}
                className={active === item.id ? "is-active" : ""}
                d={item.path}
                fill="none"
                stroke={item.color}
                style={{ animationDelay: i * 55 + "ms" }}
                onClick={() => toggle(item.id)}
                onMouseEnter={() => setActive(item.id)}
                onMouseLeave={() => setActive(undefined)}
                onFocus={() => setActive(item.id)}
                onBlur={() => setActive(undefined)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    if (!event.repeat) toggle(item.id);
                  }
                }}
              >
                <title>
                  {item.title} · {item.amount}
                </title>
              </path>
            ))}
          </svg>
          <div className="credit-readout" aria-live="polite" aria-atomic="true">
            <span>Possible credit</span>
            <strong key={credit} style={{ fontSize: proposedCredit.length > 6 ? "1.45rem" : undefined }}>
              {proposedCredit}
            </strong>
            <span>New bill</span>
            <b>{newBill}</b>
          </div>
        </div>
        <div>
          <div className="credit-options">
            <span>
              {included.length} of {choices.length} selected
            </span>
            <button type="button" onClick={() => setExcluded([])} disabled={included.length === choices.length}>
              Select all
            </button>
            <button type="button" onClick={() => setExcluded(choices.map((f) => f.id))} disabled={!included.length}>
              Clear
            </button>
          </div>
          {items.map((item) => (
            <label
              key={item.id}
              title={item.title}
              className={"credit-choice" + (active === item.id ? " is-active" : "")}
              onMouseEnter={() => setActive(item.id)}
              onMouseLeave={() => setActive(undefined)}
            >
              <input
                type="checkbox"
                checked={item.checked}
                onChange={() => toggle(item.id)}
                onFocus={() => setActive(item.id)}
                onBlur={() => setActive(undefined)}
              />
              <span style={{ borderColor: item.color, backgroundColor: item.checked ? item.color : "transparent" }}>
                {item.checked && <Check aria-hidden="true" size={14} strokeWidth={3} />}
              </span>
              {item.label}
              <b>{item.amount}</b>
            </label>
          ))}
        </div>
      </div>
      <p className="credit-note">
        Your actual bill is {currency(billed)}. This estimate assumes full credit for each selected charge. No credits
        have been applied.
      </p>
    </section>
  );
}
