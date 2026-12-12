"use client";
import { useState } from "react";
import { Building2, Moon } from "lucide-react";
import type { Listing, Money } from "@/lib/contracts";
import { currency } from "@/components/evidence";
import "./skyline.css";

type Props = {
  apartments: Listing[];
  current: Money;
  median: Money;
  active?: Listing;
  select: (id: string) => void;
  name: (item: Listing) => string;
};
export function Skyline({ apartments, current, median, active, select, name }: Props) {
  const [limit, setLimit] = useState(current.cents);
  const [hover, setHover] = useState("");
  if (!apartments.length) return null;
  const amounts = apartments.map((c) => c.askingRent.cents);
  const low = Math.floor(Math.min(...amounts, current.cents, median.cents) / 10000) * 10000 - 10000;
  const high = Math.ceil(Math.max(...amounts, current.cents, median.cents) / 10000) * 10000 + 10000;
  const percent = (amount: number) => 18 + (72 * (amount - low)) / (high - low);
  const highlighted = apartments.find((a) => a.id === hover) ?? active;
  const matched = apartments.filter((c) => c.askingRent.cents <= limit).length;
  const price = currency({ ...current, cents: limit });
  return (
    <section className="skyline panel" aria-label="Rent explorer">
      <header>
        <div>
          <p className="eyebrow">Monthly budget</p>
          <h2>Explore the neighborhood</h2>
        </div>
        <div className="sky-metric">
          <b>{price}</b>
          <span aria-live="polite">
            {matched} of {apartments.length} in budget
          </span>
        </div>
      </header>
      <div className="sky-chart">
        <div className="sky-night" aria-hidden="true">
          <Moon size={39} fill="#ffd8cb" color="#ffd8cb" strokeWidth={1} />
          {Array.from({ length: 44 }, (_, i) => (
            <i
              key={i}
              style={{ left: ((i * 31) % 99) + "%", top: ((i * 17) % 73) + "%", animationDelay: -(i % 9) * 0.4 + "s" }}
            />
          ))}
        </div>
        <div className="sky-columns">
          {apartments.map((a, i) => {
            const height = percent(a.askingRent.cents);
            const index = Number(a.id.match(/\d+$/)?.[0] ?? i);
            const lit = a.askingRent.cents <= limit;
            return (
              <button
                className="tower"
                key={a.id}
                aria-label={name(a) + " · " + currency(a.askingRent)}
                aria-pressed={active === a}
                data-highlight={highlighted === a}
                data-lit={lit}
                onMouseEnter={() => setHover(a.id)}
                onMouseLeave={() => setHover("")}
                onFocus={() => setHover(a.id)}
                onBlur={() => setHover("")}
                onClick={() => select(active === a ? "" : a.id)}
                style={{ "--height": height + "%", "--delay": i * 0.06 + "s" } as React.CSSProperties}
              >
                <span className="tower-label">{currency(a.askingRent)}</span>
                <span className="building" aria-hidden="true">
                  <span className="tower-windows">
                    {Array.from({ length: 54 }, (_, k) => (
                      <i
                        key={k}
                        style={{
                          opacity: Math.sin(index * 121 + k * 85) > -0.17 ? 0.92 : 0.17,
                          transitionDelay: (k % 7) * 0.022 + "s",
                        }}
                      />
                    ))}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="budget-line" style={{ bottom: percent(limit) + "%" }} />
      </div>
      <div className="sky-budget">
        <label htmlFor="max-rent">Rent limit</label>
        <input
          id="max-rent"
          type="range"
          min={low}
          max={high}
          step={500}
          value={limit}
          aria-valuetext={price + " per month"}
          onChange={(e) => setLimit(e.target.valueAsNumber)}
        />
        <button className="chip" onClick={() => setLimit(median.cents)}>
          Use median
        </button>
      </div>
      <div className="sky-caption">
        <Building2 size={19} />
        {highlighted ? (
          <p key={highlighted.id}>
            <b>{name(highlighted)}</b> · {currency(highlighted.askingRent)}
            {highlighted.sqft ? " · " + highlighted.sqft + " sq ft" : ""} ·{" "}
            {highlighted.askingRent.cents <= limit ? "Within budget" : "Over budget"}
          </p>
        ) : (
          <p>Slide to light up apartments in budget. Select a building to compare its rent.</p>
        )}
      </div>
    </section>
  );
}
