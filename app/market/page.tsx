"use client";

import { useState } from "react";
import { Skyline } from "./skyline";
import Link from "next/link";
import { Check, Building2, Plus, ExternalLink, MapPin } from "lucide-react";
import { useApi } from "@/components/use-api";
import { api } from "@/lib/api";
import type { Listing } from "@/lib/contracts";
import { Report, ReportStatus, RentBars, price, useReportUrl } from "../upgrade/report";

export default function MarketPage() {
  return (
    <Report title="Market report">
      <Market />
    </Report>
  );
}

function Market() {
  const report = useApi(api.market);
  const url = useReportUrl();
  const [amenity, setAmenity] = useState("");
  const [sort, setSort] = useState("asc");
  const [selected, setSelected] = useState("");
  if (report.status !== "ok") return <ReportStatus error={report.status === "error" ? report.error : undefined} />;
  const data = report.data;
  const { comps, query, currentRent, medianAsking, proposedRenewalRent, premiumVsMedianPct, annualizedDifference } =
    data;
  const sample = data.source === "fixture";
  const source = <span className="chip">{sample ? "DEMO DATA · Fixture" : "Source · String"}</span>;
  if (!comps.length)
    return (
      <div className="panel cluster">
        {source}
        <p>No comparable listings were found in {query.neighborhood}.</p>
      </div>
    );
  const options = Array.from(new Set(comps.flatMap((c) => c.amenities ?? [])));
  const listings = comps
    .filter((c) => !amenity || c.amenities?.includes(amenity))
    .sort((a, b) => {
      if (sort === "size") return (b.sqft ?? 0) - (a.sqft ?? 0);
      return (sort === "asc" ? 1 : -1) * (a.askingRent.cents - b.askingRent.cents);
    });
  const active = listings.find((c) => c.id === selected);
  const title = (c: Listing) => (sample ? "Apartment " + (comps.indexOf(c) + 1) : c.title);
  const percent = premiumVsMedianPct;
  return (
    <>
      <div className="panel stack">
        <div className="cluster justify-between">
          <p className="cluster">
            <MapPin size={17} /> {query.neighborhood} · {query.beds} bed
            {query.sqft ? " · " + query.sqft + " sq ft" : ""}
          </p>
          {source}
        </div>
        <div className="rp-comparison">
          <div>
            {percent != null && proposedRenewalRent ? (
              <>
                <p className="muted">Renewal vs. median</p>
                <p className="rp-figure">
                  {percent > 0 && "+"}
                  {percent}%
                </p>
                {annualizedDifference && (
                  <p className="rp-caption">
                    {annualizedDifference.cents === 0
                      ? "The proposed rent matches the median."
                      : `${price(annualizedDifference).replace(/^-/, "")} ${annualizedDifference.cents < 0 ? "below" : "above"} the median over a year.`}
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="muted">Median asking rent</p>
                <p className="rp-figure">{price(medianAsking)}</p>
              </>
            )}
          </div>
          <RentBars
            rows={[
              { label: "Local median", value: medianAsking },
              { label: "Current rent", value: currentRent },
              ...(proposedRenewalRent ? [{ label: "Proposed rent", value: proposedRenewalRent, highlight: true }] : []),
              ...(active ? [{ label: sample ? title(active) : "Selected listing", value: active.askingRent }] : []),
            ]}
          />
        </div>
        <div className="cluster justify-between rp-note">
          <p className="muted">{data.caveat}</p>
          <Link href={url("/renewal")} className="cluster rp-link">
            Compare renewal
          </Link>
        </div>
      </div>

      <Skyline
        apartments={listings}
        current={currentRent}
        median={medianAsking}
        active={active}
        select={setSelected}
        name={title}
      />
      <div className="panel stack">
        <div className="cluster justify-between">
          <div>
            <h2>Comparable listings</h2>
            <p className="muted text-sm">
              {listings.length} of {comps.length} ·{" "}
              {new Date(data.fetchedAt).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
                timeZone: "UTC",
              })}
            </p>
          </div>
          <div className="cluster rp-options">
            {options.length > 0 && (
              <select
                className="field"
                aria-label="Filter by amenity"
                value={amenity}
                onChange={(event) => {
                  setAmenity(event.target.value);
                  setSelected("");
                }}
              >
                <option value="">All amenities</option>
                {options.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            )}
            <select
              className="field"
              aria-label="Sort apartments"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              <option value="asc">Lowest rent</option>
              <option value="desc">Highest rent</option>
              <option value="size">Largest first</option>
            </select>
          </div>
        </div>
        <p className="muted text-sm">
          Select a listing to add it to the chart. The median includes all {comps.length} listings.
        </p>
        <ul className="rp-list">
          {listings.map((c) => (
            <li key={c.id}>
              <button
                className="rp-listing"
                type="button"
                onClick={() => setSelected(active === c ? "" : c.id)}
                aria-pressed={active === c}
              >
                <Building2 className="rp-icon" size={21} />
                <span>
                  <strong>{title(c)}</strong>
                  <small>
                    {[c.sqft && c.sqft + " sq ft", c.beds + " bed", c.baths && c.baths + " bath"]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <span className="rp-amenities">{c.amenities?.join(", ")}</span>
                <b>{price(c.askingRent)}</b>
                {active === c ? <Check size={18} /> : <Plus size={18} />}
              </button>
              {active === c && (
                <div className="cluster justify-between rp-selected">
                  <span>
                    {c.neighborhood} ·{" "}
                    {c.askingRent.cents === medianAsking.cents
                      ? "At"
                      : c.askingRent.cents > medianAsking.cents
                        ? "Above"
                        : "Below"}{" "}
                    the median
                  </span>
                  {!sample && c.url?.startsWith("https://") && (
                    <a className="cluster rp-link" href={c.url} target="_blank" rel="noreferrer">
                      Open listing <ExternalLink size={14} />
                    </a>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
