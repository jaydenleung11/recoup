import { useState } from "react";
import { RotateCcw, SlidersHorizontal } from "lucide-react";
import type { RenewalComparison, RenewalRow } from "@/lib/contracts";
import { price } from "../upgrade/report";
import { counterofferRange, estimateRenewal } from "./scenario";
import "./counteroffer.css";

export function Counteroffer({ report, base }: { report: RenewalComparison; base: RenewalRow }) {
  const { minimum, maximum, step, initial } = counterofferRange(base);
  const [target, setTarget] = useState(initial);
  const { rent, monthlyTotal, change, savings } = estimateRenewal(report, base.proposed, target);
  const progress = (target - minimum) / (maximum - minimum);
  return (
    <section aria-labelledby="counter-title" className="panel stack counter-panel">
      <div className="cluster justify-between">
        <div className="cluster">
          <SlidersHorizontal className="rp-accent" size={18} />
          <h2 id="counter-title">Try a counteroffer</h2>
        </div>
        <span className="chip">Hypothetical</span>
      </div>
      <div className="counter-grid">
        <div>
          <div className="cluster justify-between">
            <label htmlFor="counter-rent">Monthly base rent</label>
            <strong className="counter-value">{price(rent)}</strong>
          </div>
          <input
            id="counter-rent"
            type="range"
            min={minimum}
            max={maximum}
            step={step}
            value={target}
            aria-valuetext={price(rent) + " per month"}
            aria-describedby="counter-note"
            onChange={(e) => setTarget(e.currentTarget.valueAsNumber)}
            style={{
              backgroundImage: `linear-gradient(to right, var(--pink) ${progress * 100}%, #484047 ${progress * 100}%)`,
            }}
          />
          <div className="cluster justify-between text-sm muted">
            <span>{price({ ...rent, cents: minimum })}</span>
            <span>Offer · {price(base.proposed)}</span>
          </div>
          <div className="cluster mt-4">
            {base.current.cents < maximum && (
              <button
                type="button"
                className="chip"
                aria-pressed={target === base.current.cents}
                onClick={() => setTarget(base.current.cents)}
              >
                Match current rent
              </button>
            )}
            <button type="button" className="chip" onClick={() => setTarget(maximum)} disabled={target === maximum}>
              <RotateCcw size={13} />
              Reset to offer
            </button>
          </div>
        </div>
        <div aria-live="polite" aria-atomic="true">
          <dl className="counter-numbers">
            <div>
              <dt>Annual change vs. current lease</dt>
              <dd key={change.cents}>
                {change.cents > 0 && "+"}
                {price(change)}
              </dd>
            </div>
            <div>
              <dt>Annual savings vs. offer</dt>
              <dd key={savings.cents}>{price(savings)}</dd>
            </div>
          </dl>
          <p className="counter-total">
            Monthly total with fees <strong>{price(monthlyTotal)}</strong>
          </p>
        </div>
      </div>
      <p id="counter-note" className="muted text-sm">
        Move the slider to compare 12 months at a different rent. The proposed fees stay fixed. Nothing is sent to your
        building.
      </p>
    </section>
  );
}
