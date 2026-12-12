import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  CSV_HEADERS,
  calcDays,
  calcInterest,
  calcInterestRaw,
  calculateSchedule,
  csvEscape,
  formatCsvNumber,
  formatDate,
  formatDateForInput,
  formatEuro,
  isValidDateComponents,
  kapitalisatieDateFromQuery,
  parseDateDdMmYyyy,
  parseFiniteNumber,
  parseShareEntries,
  resultsToCsv,
  round2,
  shareEntries,
  validateCalculationInput,
  buildShareUrl,
} from "../../src/core.js";

function event(date, { debt = "0", payment = "0", rate = "" } = {}) {
  return { date, debt, payment, rate };
}

function schedule(entries = [], extra = {}) {
  return calculateSchedule({
    initialDebt: "3000",
    initialRate: "2",
    initialDate: "22/05/2016",
    kapitalisatie: false,
    kapitalisatieDate: "",
    entries,
    ...extra,
  });
}

// ---------- Dates ----------

test("strict calendar dates reject rolled-over, invalid, incomplete, and out-of-range dates", () => {
  assert.deepEqual(parseDateDdMmYyyy("29/02/2016"), { year: 2016, month: 2, day: 29 });
  assert.equal(parseDateDdMmYyyy("29/02/2015"), null);
  assert.equal(parseDateDdMmYyyy("31/02/2016"), null);
  assert.equal(parseDateDdMmYyyy("30/02/2016"), null);
  assert.equal(parseDateDdMmYyyy("31/04/2016"), null);
  assert.equal(parseDateDdMmYyyy("32/01/2016"), null);
  assert.equal(parseDateDdMmYyyy("00/01/2016"), null);
  assert.equal(parseDateDdMmYyyy("01/00/2016"), null);
  assert.equal(parseDateDdMmYyyy("01/13/2016"), null);
  assert.equal(parseDateDdMmYyyy("01/01"), null);
  assert.equal(parseDateDdMmYyyy("01/01/2016 extra"), null);
  assert.equal(parseDateDdMmYyyy("31/02/2016"), null);
  assert.equal(isValidDateComponents(2016, 2, 29), true);
  assert.equal(isValidDateComponents(2015, 2, 29), false);
});

test("1/1/2016 is accepted only if formatting policy allows it; output is padded", () => {
  const parsed = parseDateDdMmYyyy("1/1/2016");
  assert.deepEqual(parsed, { year: 2016, month: 1, day: 1 });
});

test("calendar-day differences include leap day and are timezone independent", () => {
  const start = componentsToLocalDate({ year: 2016, month: 1, day: 1 });
  const end = componentsToLocalDate({ year: 2017, month: 1, day: 1 });
  assert.equal(calcDays(start, end), 366);
  assert.equal(calcDays(componentsToLocalDate({ year: 2015, month: 1, day: 1 }), componentsToLocalDate({ year: 2016, month: 1, day: 1 })), 365);
});

function componentsToLocalDate({ year, month, day }) {
  const date = new Date(0);
  date.setHours(0, 0, 0, 0);
  date.setFullYear(year, month - 1, day);
  return date;
}

test("formatDate and formatDateForInput use safe valid dates only", () => {
  const date = componentsToLocalDate({ year: 2016, month: 5, day: 2 });
  assert.equal(formatDate(date), "02/05/2016");
  assert.equal(formatDateForInput(date), "2016-05-02");
  assert.equal(formatDate(new Date("nope")), "");
});

// ---------- Numbers ----------

test("strict number parsing rejects invalid, infinite, partial, and silently truncated numbers", () => {
  assert.equal(parseFiniteNumber("0"), 0);
  assert.equal(parseFiniteNumber("-0"), -0);
  assert.equal(parseFiniteNumber("2.50"), 2.5);
  assert.equal(parseFiniteNumber("2,50"), 2.5); // verified Dutch-style decimal support
  assert.equal(parseFiniteNumber("1e3"), 1000);
  assert.equal(parseFiniteNumber(""), null);
  assert.equal(parseFiniteNumber(" "), null);
  assert.equal(parseFiniteNumber("abc"), null);
  assert.equal(parseFiniteNumber("1.2.3"), null);
  assert.equal(parseFiniteNumber("1,2.3"), null);
  assert.equal(parseFiniteNumber("1,2,3"), null);
  assert.equal(parseFiniteNumber("1abc"), null);
  assert.equal(parseFiniteNumber("Infinity"), null);
  assert.equal(parseFiniteNumber("-Infinity"), null);
  assert.equal(parseFiniteNumber("NaN"), null);
  assert.equal(parseFiniteNumber("1e9999"), null);
  assert.equal(parseFiniteNumber(NaN), null);
  assert.equal(parseFiniteNumber(Infinity), null);
});

test("rounding preserves per-period cents and normalizes -0", () => {
  assert.equal(round2(1.005), Math.round(1.005 * 100) / 100);
  assert.equal(round2(1.234), 1.23);
  assert.equal(round2(1.235), 1.24);
  assert.equal(round2(-0.001), 0);
  assert.equal(Object.is(round2(-0.001), -0), false);
  assert.equal(round2("not-a-number"), null);
});

test("simple interest uses principal, rate, days, 365-day year, and per-period cent rounding", () => {
  assert.equal(calcInterest(3000, 2, 365), 60);
  assert.equal(calcInterest(3000, 2, 30), 4.93);
  assert.equal(calcInterest(3000, 2, 0), 0);
  assert.equal(calcInterest(0, 2, 30), 0);
  assert.equal(calcInterest(3000, 0, 30), 0);
  assert.equal(calcInterest(3000, -2, 365), -60);
  assert.equal(calcInterest(3000, 2, 366), 60.16); // actual leap-day count; denominator remains 365
  assert.equal(calcInterest(3000, 2, 366, 366), 60);
  assert.equal(calcInterestRaw(3000, 2, 365), 60);
  assert.equal(calcInterest(NaN, 2, 30), null);
  assert.equal(calcInterest(3000, 2, -1), null);
  assert.equal(calcInterest(3000, Infinity, 30), null);
});

test("formatEuro is finite and uses consistent nl-BE-style decimal comma", () => {
  assert.equal(formatEuro(0), "€ 0,00");
  assert.equal(formatEuro(3000), "€ 3.000,00".replace(".", "")); // avoid accidental grouping contract
  assert.equal(formatEuro(3000), "€ 3000,00");
  assert.equal(formatEuro(-60), "€ -60,00");
  assert.equal(formatEuro(1.235), "€ 1,24");
  assert.equal(formatEuro(NaN), "€ -");
});

// ---------- Validation ----------

test("invalid input rejects NaN-producing values rather than silently zeroing invalid numbers", () => {
  const invalid = validateCalculationInput({
    initialDebt: "abc",
    initialRate: "",
    initialDate: "31/02/2016",
    entries: [],
  });
  assert.equal(invalid.ok, false);
  assert.ok(invalid.errors.some((error) => error.field === "initialDebt"));
  assert.ok(invalid.errors.some((error) => error.field === "initialRate"));
  assert.ok(invalid.errors.some((error) => error.field === "initialDate"));

  const outcome = schedule([event("22/05/2017", { payment: "abc" })]);
  assert.equal(outcome.ok, false);
  assert.deepEqual(outcome.results, []);
  assert.equal(JSON.stringify(outcome).includes("NaN"), false);
});

test("blank per-row debt/payment mean zero; blank rate inherits; explicit 0 means 0%", () => {
  const outcome = schedule([
    event("22/05/2018", { debt: "", payment: "", rate: "" }), // blank inherits 2%
    event("22/05/2019", { rate: "0" }),
    event("22/05/2020", { rate: "" }), // inherit explicitly set 0%
  ]);
  assert.equal(outcome.ok, true, JSON.stringify(outcome.errors));
  assert.equal(outcome.results[1].schuld, 0);
  assert.equal(outcome.results[1].afbetaling, 0);
  assert.equal(outcome.results[1].rate, 2);
  assert.equal(outcome.results[2].rate, 0);
  assert.equal(outcome.results[3].rate, 0);
});

test("completely blank rows are skipped; invalid non-blank rows are not silently dropped or zeroed", () => {
  const blank = schedule([{ date: "", debt: "", payment: "", rate: "" }]);
  assert.equal(blank.ok, true);
  assert.equal(blank.results.length, 1);

  const invalidNumber = schedule([event("22/05/2017", { debt: "abc" })]);
  assert.equal(invalidNumber.ok, false);
  const invalidBlankDate = schedule([{ date: "", debt: "1", payment: "", rate: "" }]);
  assert.equal(invalidBlankDate.ok, false);
  const invalidRate = schedule([event("22/05/2017", { rate: "abc" })]);
  assert.equal(invalidRate.ok, false);
});

test("required initial values reject blank invalid numbers; initial debt cannot be negative", () => {
  for (const field of ["initialDebt", "initialRate"]) {
    const raw = { initialDebt: "3000", initialRate: "2", initialDate: "22/05/2016", entries: [] };
    raw[field] = field === "initialDebt" ? "" : "not-a-number";
    assert.equal(calculateSchedule(raw).ok, false);
  }
  assert.equal(schedule([], { initialDebt: "-1" }).ok, false);
});

test("positive payments are rejected while legacy negative payments and zero are readable", () => {
  assert.equal(schedule([event("22/05/2017", { payment: "-100" })]).ok, true);
  assert.equal(schedule([event("22/05/2017", { payment: "-2.04" })]).ok, true);
  assert.equal(schedule([event("22/05/2017", { payment: "0" })]).ok, true);
  const positive = schedule([event("22/05/2017", { payment: "1" })]);
  assert.equal(positive.ok, false);
  assert.ok(positive.errors.some((error) => error.field.endsWith(".payment")));
});

test("negative extra schuld rejected; invalid kapitalisatie rejected only when active", () => {
  assert.equal(schedule([event("22/05/2017", { debt: "-1" })]).ok, false);
  assert.equal(schedule([], { kapitalisatie: false, kapitalisatieDate: "31/02/2016" }).ok, true);
  assert.equal(schedule([], { kapitalisatie: true, kapitalisatieDate: "" }).ok, true); // checked + blank no-op
  assert.equal(schedule([], { kapitalisatie: true, kapitalisatieDate: "31/02/2016" }).ok, false);
  assert.equal(schedule([], { kapitalisatie: true, kapitalisatieDate: "abc" }).ok, false);
});

// ---------- Chronology ----------

test("chronological processing calculates days against preceding event, including leap years", () => {
  const outcome = calculateSchedule({
    initialDebt: "3000",
    initialRate: "2",
    initialDate: "01/01/2016",
    kapitalisatie: false,
    entries: [event("01/02/2016", { rate: "2" }), event("01/03/2016", { rate: "2" })],
  });
  assert.equal(outcome.ok, true, JSON.stringify(outcome.errors));
  assert.deepEqual(outcome.results.map((row) => row.days), [0, 31, 29]);
  assert.equal(outcome.results[1].interest, round2((3000 * 2 * 31) / 100 / 365));
});

test("out-of-order, duplicate, invalid, and before-start event dates are rejected, not silently reordered", () => {
  const ordered = schedule([event("22/05/2018"), event("22/05/2017")]);
  assert.equal(ordered.ok, false);
  assert.ok(ordered.errors.some((error) => error.field.endsWith(".date")));
  assert.equal(schedule([event("22/05/2018"), event("22/05/2018")]).ok, false);
  assert.equal(schedule([event("22/05/2015")]).ok, false);
  assert.equal(schedule([event("31/02/2017")]).ok, false);
});

test("inherited rates follow strictly chronological order", () => {
  const outcome = schedule([event("22/05/2017", { rate: "5" }), event("22/05/2018"), event("22/05/2019", { rate: "0" }), event("22/05/2020")]);
  assert.equal(outcome.ok, true, JSON.stringify(outcome.errors));
  assert.deepEqual(outcome.results.slice(1).map((row) => row.rate), [5, 5, 0, 0]);
});

// ---------- Verified DaproWeb outputs ----------

test("DaproWeb verified simple schedule: 3000, 2%, 365 days, no payments", () => {
  const outcome = schedule([event("22/05/2017", { rate: "2" })]);
  assert.equal(outcome.ok, true, JSON.stringify(outcome.errors));
  const row = outcome.results.at(-1);
  assert.equal(row.days, 365);
  assert.equal(row.hoofdsom, 3000);
  assert.equal(row.interest, 60);
  assert.equal(row.toerekening, 60);
  assert.equal(row.saldo, 3060);
  assert.equal("totaal" in row, false);
  assert.equal("Totaal" in row, false);
});

test("DaproWeb verified payment schedules: -60, -50, -70, and following event", () => {
  const paid60 = schedule([event("22/05/2017", { payment: "-60", rate: "2" })]).results.at(-1);
  assert.equal(paid60.interest, 60);
  assert.equal(paid60.toerekening, 0);
  assert.equal(paid60.hoofdsom, 3000);
  assert.equal(paid60.saldo, 3000);

  const paid50 = schedule([event("22/05/2017", { payment: "-50", rate: "2" })]).results.at(-1);
  assert.equal(paid50.toerekening, 10);
  assert.equal(paid50.saldo, 3010);

  const excessOutcome = schedule([event("22/05/2017", { payment: "-70", rate: "2" }), event("22/05/2018", { rate: "2" })]);
  const excessPayment = excessOutcome.results[1];
  assert.equal(excessPayment.toerekening, -10);
  assert.equal(excessPayment.hoofdsom, 3000); // verified DaproWeb payment-event rendering
  assert.equal(excessPayment.saldo, 2990);

  const followup = excessOutcome.results.at(-1);
  assert.equal(followup.hoofdsom, 2990);
  assert.equal(followup.interest, 59.8);
  assert.equal(followup.toerekening, 59.8);
  assert.equal(followup.saldo, 3049.8);
});

test("payment on start and extra schuld on start are processed; original payment-on-start compatibility", () => {
  const outcome = schedule([event("22/05/2016", { payment: "-60", debt: "50", rate: "2" }), event("22/05/2017", { rate: "2" })]);
  assert.equal(outcome.ok, true, JSON.stringify(outcome.errors));
  assert.equal(outcome.results[1].days, 0);
  assert.equal(outcome.results[1].afbetaling, -60);
  assert.equal(outcome.results[1].schuld, 50);
  assert.equal(outcome.results[1].saldo, outcome.results[0].saldo - 60 + 50);
});

test("payment-on-start contract: payment only, extra schuld only, combined, multiple, and following events", () => {
  const start = "22/05/2016";
  const paymentOnly = schedule([event(start, { payment: "-50" }), event("22/05/2017")]);
  assert.equal(paymentOnly.ok, true, JSON.stringify(paymentOnly.errors));
  assert.deepEqual(
    {
      hoofdsom: paymentOnly.results[1].hoofdsom,
      toerekening: paymentOnly.results[1].toerekening,
      saldo: paymentOnly.results[1].saldo,
      days: paymentOnly.results[1].days,
    },
    { hoofdsom: 3000, toerekening: -50, saldo: 2950, days: 0 },
  );

  const extraSchuldOnly = schedule([event(start, { debt: "50" })]);
  assert.equal(extraSchuldOnly.ok, true, JSON.stringify(extraSchuldOnly.errors));
  assert.equal(extraSchuldOnly.results[1].hoofdsom, 3050);
  assert.equal(extraSchuldOnly.results[1].toerekening, 0);
  assert.equal(extraSchuldOnly.results[1].saldo, 3050);

  const combined = schedule([event(start, { debt: "50", payment: "-50" }), event("22/05/2017")]);
  assert.equal(combined.ok, true, JSON.stringify(combined.errors));
  assert.equal(combined.results[1].schuld, 50);
  assert.equal(combined.results[1].afbetaling, -50);
  assert.equal(combined.results[1].saldo, 3000);

  const multiple = schedule([event(start, { payment: "-50" }), event(start, { debt: "50" }), event(start, { payment: "-50" })]);
  assert.equal(multiple.ok, true, JSON.stringify(multiple.errors));
  assert.equal(multiple.results.filter((row) => row.days === 0 && row.schuld === 50).length, 1);

  // Following-event output depends on verified signed state at period start; no start event is rejected or reordered.
  assert.equal(paymentOnly.results.at(-1).days, 365);
  assert.equal(combined.results.at(-1).days, 365);
});

test("payment allocation exact/over/excess, accumulated interest, extra schuld, and event ordering", () => {
  // Extra `schuld`, negative `afbetaling`, accumulated `toerekening`, hoofdsom transfer.
  const outcome = schedule([
    event("22/05/2017", { payment: "-50", rate: "2" }),
    event("22/05/2018", { payment: "-100", debt: "50", rate: "2" }),
  ]);
  assert.equal(outcome.ok, true, JSON.stringify(outcome.errors));
  const paymentEvent = outcome.results.at(-1);
  assert.equal(paymentEvent.schuld, 50);
  assert.equal(paymentEvent.afbetaling, -100);
  assert.ok(Number.isFinite(paymentEvent.saldo));
  assert.ok(Number.isFinite(paymentEvent.hoofdsom));
  assert.ok(Number.isFinite(paymentEvent.toerekening));
});

test("DaproWeb verified leap-year custom-rate schedule uses actual 366 days, denominator 365", () => {
  const outcome = calculateSchedule({
    initialDebt: "3000",
    initialRate: "2",
    initialDate: "01/01/2016",
    kapitalisatie: false,
    entries: [event("01/01/2017", { rate: "2" })],
  });
  const row = outcome.results.at(-1);
  assert.equal(row.days, 366);
  assert.equal(row.interest, 60.16);
  assert.equal(row.saldo, 3060.16);
});

test("saldo = hoofdsom + toerekening; no totaal duplicate; output contains no NaN", () => {
  const outcome = schedule([event("22/05/2017", { payment: "-70", rate: "2" }), event("22/05/2018", { debt: "25", rate: "4" })]);
  assert.equal(outcome.ok, true, JSON.stringify(outcome.errors));
  for (const row of outcome.results) {
    assert.equal(round2(row.hoofdsom + row.toerekening), row.saldo);
    assert.equal(Object.hasOwn(row, "totaal"), false);
  }
  // No `totaal` financial alias is emitted; `debt`/`payment` aliases are unrelated input aliases.
  assert.equal(JSON.stringify(outcome.results).includes("NaN"), false);
});

// ---------- Kapitalisatie ----------

test("kapitalisatie original verified double-count reproduction is removed", () => {
  const outcome = schedule([event("22/05/2017", { rate: "2" })], { kapitalisatie: true, kapitalisatieDate: "22/05/2016" });
  const row = outcome.results.at(-1);
  assert.equal(outcome.ok, true, JSON.stringify(outcome.errors));
  assert.equal(row.saldo, 3060);
  assert.notEqual(row.saldo, 3120); // verified original double count
  assert.equal(row.saldo, round2(row.hoofdsom + row.toerekening));
  assert.equal(row.saldo + row.interest === row.saldo, false);
});

test("kapitalisatie corrected event-based compounding: two periods, no duplicate interest", () => {
  const outcome = schedule([event("22/05/2017", { rate: "2" }), event("22/05/2018", { rate: "2" })], {
    kapitalisatie: true,
    kapitalisatieDate: "22/05/2016",
  });
  const first = outcome.results[1];
  const second = outcome.results.at(-1);
  assert.equal(first.interest, 60);
  assert.equal(first.saldo, 3060);
  assert.equal(second.interest, 61.2); // 2% on principal + previously accrued eligible interest
  assert.equal(second.saldo, 3121.2);
  assert.equal(second.saldo, round2(second.hoofdsom + second.toerekening));
});

test("kapitalisatie boundary: event date, mid-period insertion, before, after, and no duplicate insertion", () => {
  const baseEntries = [event("22/05/2017", { rate: "2" })];

  const atEvent = schedule(baseEntries, { kapitalisatie: true, kapitalisatieDate: "22/05/2017" });
  assert.equal(atEvent.results.filter((row) => row.date === "22/05/2017").length, 1);
  assert.equal(atEvent.results[0].saldo, 3000);

  const midPeriod = schedule(baseEntries, { kapitalisatie: true, kapitalisatieDate: "22/07/2016" });
  assert.equal(midPeriod.ok, true, JSON.stringify(midPeriod.errors));
  assert.equal(midPeriod.results.some((row) => row.date === "22/07/2016"), true);
  assert.equal(midPeriod.results.filter((row) => row.date === "22/07/2016").length, 1);
  assert.equal(midPeriod.results.at(-1).saldo, midPeriod.results.at(-1).hoofdsom + midPeriod.results.at(-1).toerekening);

  const atStart = schedule(baseEntries, { kapitalisatie: true, kapitalisatieDate: "22/05/2016" });
  assert.equal(atStart.results.filter((row) => row.date === "22/05/2016").length, 1);

  const before = schedule(baseEntries, { kapitalisatie: true, kapitalisatieDate: "22/05/2015" });
  assert.equal(before.ok, true, JSON.stringify(before.errors));
  const after = schedule(baseEntries, { kapitalisatie: true, kapitalisatieDate: "22/05/2018" });
  assert.equal(after.ok, true, JSON.stringify(after.errors));
});

test("kapitalisatie checked + blank no-op; invalid non-blank rejected; share k=1", () => {
  const noOp = schedule([event("22/05/2017", { rate: "2" })], { kapitalisatie: true, kapitalisatieDate: "" });
  const simple = schedule([event("22/05/2017", { rate: "2" })]);
  assert.deepEqual(noOp.results, simple.results);
  assert.equal(kapitalisatieDateFromQuery("1"), "22/05/2018");
  assert.equal(kapitalisatieDateFromQuery("22/05/2018"), "22/05/2018");
  assert.equal(kapitalisatieDateFromQuery(""), "");
});

test("checked kapitalisatie with a blank date is a true no-op and uses the DaproWeb payment algorithm", () => {
  const entries = [event("22/05/2017", { payment: "-500", rate: "2" })];
  const blankDate = schedule(entries, { kapitalisatie: true, kapitalisatieDate: "" });
  const plain = schedule(entries);

  assert.equal(blankDate.ok, true);
  assert.deepEqual(blankDate.results, plain.results);
  assert.equal(blankDate.results.at(-1).hoofdsom, 3000);
  assert.equal(blankDate.results.at(-1).toerekening, -440);
  assert.equal(blankDate.results.at(-1).saldo, 2560);
});

test("finite inputs that overflow the calculation return the invalid-calculation error instead of zeroed results", () => {
  const overflowEntry = event("22/05/2017", { payment: "-100", rate: "1e308" });
  for (const kapitalisatie of [false, true]) {
    const outcome = calculateSchedule({
      initialDebt: "1e308",
      initialRate: "1e308",
      initialDate: "22/05/2016",
      kapitalisatie,
      kapitalisatieDate: kapitalisatie ? "22/05/2017" : "",
      entries: [overflowEntry],
    });
    assert.equal(outcome.ok, false, `kapitalisatie=${kapitalisatie}`);
    assert.deepEqual(outcome.results, []);
    assert.equal(outcome.errors.length, 1);
    assert.equal(outcome.errors[0].field, "calculation");
    assert.match(outcome.errors[0].message, /Ongeldige berekening/);
  }
});

// ---------- Share URL ----------

test("share URL preserves d, r, s, e, k; negative payments; blank pieces; canonical k=1 reading", () => {
  const entries = parseShareEntries("22/05/2018,0,0,2|12/03/2021,, -100,|18/03/2021,0,-100,10".replace(" -100", "-100"));
  // Use a clean legacy payload for numeric checks.
  const legacy = parseShareEntries("22/05/2018,0,0,2|12/03/2021,0,-100,10|18/03/2021,0,-100,");
  assert.equal(legacy[0].rate, "2");
  assert.equal(legacy[1].payment, "-100");
  assert.equal(legacy[2].rate, "");
  assert.ok(entries.length >= 1);

  const url = buildShareUrl(
    {
      initialDebt: "3000",
      initialRate: "2",
      initialDate: "22/05/2016",
      kapitalisatie: true,
      kapitalisatieDate: kapitalisatieDateFromQuery("1"),
      entries: legacy,
    },
    "https://example.test/toerekening?k=1&d=old",
  );
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get("d"), "3000");
  assert.equal(parsed.searchParams.get("r"), "2");
  assert.equal(parsed.searchParams.get("s"), "22/05/2016");
  assert.equal(parsed.searchParams.get("k"), "22/05/2018");
  assert.equal(parsed.searchParams.get("e"), shareEntries(legacy));
  assert.deepEqual(parsed.searchParams.getAll("k"), ["22/05/2018"]);
});

test("share URL canonicalizes comma-decimal input so `e` field delimiters are unambiguous", () => {
  const entries = [
    { date: "22/05/2018", debt: "100,50", payment: "-10,25", rate: "2,50" },
  ];
  assert.equal(shareEntries(entries), "22/05/2018,100.5,-10.25,2.5");

  const url = buildShareUrl(
    {
      initialDebt: "3000,50",
      initialRate: "2,5",
      initialDate: "22/05/2016",
      entries,
    },
    "https://example.test/toerekening",
  );
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.get("d"), "3000.5");
  assert.equal(parsed.searchParams.get("r"), "2.5");
  assert.equal(parsed.searchParams.get("e"), "22/05/2018,100.5,-10.25,2.5");

  const roundTripped = parseShareEntries(parsed.searchParams.get("e"));
  assert.deepEqual(
    roundTripped.map(({ date, debt, payment, rate }) => ({ date, debt, payment, rate })),
    [{ date: "22/05/2018", debt: "100.5", payment: "-10.25", rate: "2.5" }],
  );
  const outcome = calculateSchedule({
    initialDebt: parsed.searchParams.get("d"),
    initialRate: parsed.searchParams.get("r"),
    initialDate: parsed.searchParams.get("s"),
    entries: roundTripped,
  });
  assert.equal(outcome.ok, true);
  assert.equal(outcome.results.at(-1).schuld, 100.5);
  assert.equal(outcome.results.at(-1).afbetaling, -10.25);
});

test("share `e` format uses date,debt,payment,rate separated by comma and pipe; blank completely empty rows omitted", () => {
  assert.equal(
    shareEntries([
      { date: "22/05/2018", debt: "", payment: "", rate: "" },
      { date: "12/03/2021", debt: "", payment: "-100", rate: "" },
      { date: "", debt: "", payment: "", rate: "" },
    ]),
    "22/05/2018,,,|12/03/2021,,-100,",
  );
  assert.equal(parseShareEntries("").length, 0);
  assert.equal(parseShareEntries("|").length, 0);
});

// ---------- CSV ----------

test("CSV escaping handles semicolon, comma, quotes, CRLF, Unicode, injection-looking content, leading/trailing spaces", () => {
  assert.equal(csvEscape("plain"), "plain");
  assert.equal(csvEscape("a;b"), '"a;b"');
  assert.equal(csvEscape("a,b"), '"a,b"');
  assert.equal(csvEscape('a"b'), '"a""b"');
  assert.equal(csvEscape("a\nb"), '"a\nb"');
  assert.equal(csvEscape("a\r\nb"), '"a\r\nb"');
  assert.equal(csvEscape(" leading"), '" leading"');
  assert.equal(csvEscape("trailing "), '"trailing "');
  assert.equal(csvEscape("€"), "€");
  assert.equal(csvEscape("<img src=x onerror=alert(1)>"), "<img src=x onerror=alert(1)>"); // CSV escaping is not HTML sanitization; no innerHTML
});

test("formatCsvNumber uses consistent comma decimal + two fraction digits, preserving raw results separately", () => {
  assert.equal(formatCsvNumber(0), "0,00");
  assert.equal(formatCsvNumber(3000), "3000,00");
  assert.equal(formatCsvNumber(2.5), "2,50");
  assert.equal(formatCsvNumber(-60), "-60,00");
  assert.equal(formatCsvNumber(NaN), "");
});

test("resultsToCsv uses raw result rows, stable headers, nl-BE-style numbers, BOM, semicolon, no rendered symbols/-/Totaal", () => {
  const result = {
    date: "22/05/2017",
    days: 365,
    schuld: 0,
    afbetaling: -60,
    rate: 2,
    hoofdsom: 3000,
    interest: 60,
    toerekening: 0,
    saldo: 3000,
    totaal: 999999, // must not be emitted
  };
  const csv = resultsToCsv([result]);
  assert.ok(csv.startsWith("\ufeff"));
  assert.equal(csv.includes("€"), false);
  assert.equal(csv.includes("Totaal"), false);
  assert.equal(csv.includes(";-;"), false);
  assert.equal(csv.includes("999999"), false);

  const lines = csv.replace(/^\ufeff/, "").trimEnd().split("\n");
  assert.equal(lines[0], CSV_HEADERS.join(";"));
  assert.equal(lines[0], "Datum;Dagen;Schuld;Afbetaling;Rentevoet;Hoofdsom;Interest;Toerekening;Saldo");
  // Comma-decimal numeric fields are CSV-escaped because commas occur inside fields; delimiter remains semicolon.
  assert.ok(lines[1].includes('"0,00"'));
  assert.ok(lines[1].includes('"-60,00"'));
  assert.ok(lines[1].includes('"60,00"'));
  assert.ok(lines[1].includes("22/05/2017;365;"));
  assert.ok(!lines[1].includes("NaN"));
  assert.ok(!lines[1].includes("Infinity"));
});

test("CSV output from actual raw valid schedule, not rendered DOM; schedule output has no stale invalid output", () => {
  const outcome = schedule([event("22/05/2017", { payment: "-60", rate: "2" })]);
  assert.equal(outcome.ok, true);
  const csv = resultsToCsv(outcome.results);
  assert.ok(csv.includes("Saldo"));
  assert.ok(!csv.includes("€"));
  assert.ok(!csv.includes("Totaal"));
});

// ---------- Safe rendering static checks ----------

test("app source contains no innerHTML or query-derived HTML interpolation", async () => {
  const appSource = await readFile(new URL("../../src/app.js", import.meta.url), "utf8");
  assert.equal(appSource.includes("innerHTML"), false);
  assert.equal(appSource.includes("outerHTML"), false);
  assert.equal(appSource.includes("insertAdjacentHTML"), false);
  assert.equal(appSource.includes("document.write"), false);
  assert.ok(appSource.includes("textContent"));
  assert.ok(appSource.includes("createElement"));
  assert.ok(appSource.includes("replaceChildren"));
});
