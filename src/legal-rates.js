"use strict";

// Pure data and lookups for the Belgian statutory interest rate in civil matters
// (wettelijke rentevoet burgerlijke zaken: annual rate applicable from 1 January).
// Not the semi-annual commercial late-payment rate and not the tax collection rate.
// Rates are a documented interpretation, not legal advice; verify the official
// Belgian Staatsblad publication and current law before relying on a calculation.

export const LEGAL_RATES = Object.freeze({
  2016: 2.25,
  2017: 2.0,
  2018: 2.0,
  2019: 2.0,
  2020: 1.75,
  2021: 1.75,
  2022: 1.5,
  2023: 5.25,
  2024: 5.75,
  2025: 4.5,
  2026: 4.5,
});

export const LEGAL_RATE_REFERENCES = Object.freeze({
  2016: "B.S. 18/01/2016",
  2017: "B.S. 27/01/2017",
  2018: "B.S. 11/01/2018",
  2019: "B.S. 14/01/2019",
  2020: "B.S. 27/01/2020",
  2021: "B.S. 12/02/2021, p. 13273",
  2022: "B.S. 01/03/2022, p. 17447",
  2023: "B.S. 31/01/2023, p. 15059",
  2024: "B.S. 23/02/2024",
  2025: "B.S. 03/02/2025",
  2026: "B.S. 30/01/2026",
});

export const LEGAL_RATE_SOURCE = Object.freeze({
  label: "Wettelijke rentevoet burgerlijke zaken (jaarlijks vanaf 1 januari)",
  url: "https://www.elfri.be/artikel/wettelijke-interest",
  lastChecked: "2026-12-26",
  disclaimer:
    "Gedocumenteerde interpretatie van de wettelijke rentevoet burgerlijke zaken; geen juridisch of financieel advies. Controleer de officiële B.S.-publicatie en actuele wetgeving.",
});

export const LEGAL_RATE_YEARS = Object.freeze(Object.keys(LEGAL_RATES).map(Number));

function normalizeRate(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? (Object.is(value, -0) ? 0 : value) : null;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const normalized = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)
    ? trimmed.replace(",", ".")
    : null;
  if (normalized === null) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Object.is(parsed, -0) ? 0 : parsed;
}

function readOverride(overrides, key) {
  if (!overrides) return { present: false, value: null };
  if (overrides instanceof Map) {
    if (overrides.has(key)) return { present: true, value: normalizeRate(overrides.get(key)) };
    const numericKey = Number(key);
    if (overrides.has(numericKey)) return { present: true, value: normalizeRate(overrides.get(numericKey)) };
    return { present: false, value: null };
  }
  if (typeof overrides === "object" && Object.hasOwn(overrides, key)) {
    return { present: true, value: normalizeRate(overrides[key]) };
  }
  return { present: false, value: null };
}

export function legalRateForYear(year, overrides) {
  const key = String(year);
  const override = readOverride(overrides, key);
  if (override.present) return override.value;
  if (Object.hasOwn(LEGAL_RATES, key)) return LEGAL_RATES[key];
  return null;
}

export function resolveLegalRates(years, overrides) {
  const resolved = {};
  for (const year of years || []) {
    const key = String(year);
    const rate = legalRateForYear(key, overrides);
    if (rate !== null) resolved[key] = rate;
  }
  return resolved;
}
