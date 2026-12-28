"use strict";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const SHARE_QUERY_KEYS = Object.freeze(["k", "e", "d", "r", "s", "w", "wr"]);
export const CSV_HEADERS = Object.freeze([
  "Datum",
  "Dagen",
  "Schuld",
  "Afbetaling",
  "Rentevoet",
  "Hoofdsom",
  "Interest",
  "Toerekening",
  "Saldo",
]);

const NUMBER_DOT_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const NUMBER_COMMA_RE = /^[+-]?(?:\d+(?:,\d*)?|,\d+)$/;
const DATE_DD_MM_YYYY_RE = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/;
const DATE_ISO_RE = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})\s*$/;

export function isBlank(value) {
  return value === null || value === undefined || String(value).trim() === "";
}

function parseStrictFiniteNumberString(trimmed) {
  if (NUMBER_DOT_RE.test(trimmed)) {
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }

  if (NUMBER_COMMA_RE.test(trimmed)) {
    const parsed = Number(trimmed.replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

const MAX_EXPRESSION_LENGTH = 512;
const MAX_EXPRESSION_DEPTH = 32;
const EXPRESSION_NUMBER_RE = /^(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?/;

// Safe arithmetic parser for simple sums in number fields. No eval/Function.
export function evaluateNumericExpression(value) {
  if (typeof value !== "string") return null;
  const input = value.trim();
  if (input === "" || input.length > MAX_EXPRESSION_LENGTH) return null;

  let index = 0;
  let depth = 0;

  function skipWhitespace() {
    while (index < input.length && /\s/.test(input[index])) index += 1;
  }

  function parseNumber() {
    skipWhitespace();
    const match = EXPRESSION_NUMBER_RE.exec(input.slice(index));
    if (!match) return null;
    index += match[0].length;
    const parsed = Number(match[0].replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }

  function parsePrimary() {
    skipWhitespace();
    if (input[index] === "(") {
      depth += 1;
      if (depth > MAX_EXPRESSION_DEPTH) return null;
      index += 1;
      const inner = parseExpression();
      if (inner === null) return null;
      skipWhitespace();
      if (input[index] !== ")") return null;
      index += 1;
      depth -= 1;
      return inner;
    }
    return parseNumber();
  }

  function parseUnary() {
    skipWhitespace();
    if (input[index] === "+" || input[index] === "-") {
      const operator = input[index];
      index += 1;
      depth += 1;
      if (depth > MAX_EXPRESSION_DEPTH) return null;
      const operand = parseUnary();
      depth -= 1;
      if (operand === null) return null;
      return operator === "-" ? -operand : operand;
    }
    return parsePrimary();
  }

  function parseTerm() {
    let left = parseUnary();
    if (left === null) return null;
    for (;;) {
      skipWhitespace();
      const operator = input[index];
      if (operator !== "*" && operator !== "/") break;
      index += 1;
      const right = parseUnary();
      if (right === null) return null;
      if (operator === "/" && right === 0) return null;
      left = operator === "*" ? left * right : left / right;
      if (!Number.isFinite(left)) return null;
    }
    return left;
  }

  function parseExpression() {
    let left = parseTerm();
    if (left === null) return null;
    for (;;) {
      skipWhitespace();
      const operator = input[index];
      if (operator !== "+" && operator !== "-") break;
      index += 1;
      const right = parseTerm();
      if (right === null) return null;
      left = operator === "+" ? left + right : left - right;
      if (!Number.isFinite(left)) return null;
    }
    return left;
  }

  const result = parseExpression();
  if (result === null) return null;
  skipWhitespace();
  if (index !== input.length) return null;
  if (!Number.isFinite(result)) return null;
  return Object.is(result, -0) ? 0 : result;
}

export function parseFiniteNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  if (trimmed === "") return null;

  const strict = parseStrictFiniteNumberString(trimmed);
  if (strict !== null) return strict;

  return evaluateNumericExpression(trimmed);
}

export function parseFiniteNumberOrBlank(value) {
  if (isBlank(value)) return { blank: true, value: null };
  const parsed = parseFiniteNumber(value);
  return { blank: false, value: parsed, invalid: parsed === null };
}

export function isLeapYear(year) {
  return year % 400 === 0 || (year % 4 === 0 && year % 100 !== 0);
}

export function daysInMonth(year, month) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return 0;
  const monthLengths = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return monthLengths[month - 1];
}

export function isValidDateComponents(year, month, day) {
  return (
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    Number.isInteger(day) &&
    year >= 1000 &&
    year <= 9999 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month)
  );
}

function makeUtcDate(year, month, day) {
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

export function calendarDayNumberFromComponents(components) {
  if (!components || !isValidDateComponents(components.year, components.month, components.day)) return null;
  return Math.floor(makeUtcDate(components.year, components.month, components.day).getTime() / MS_PER_DAY);
}

export function parseDateDdMmYyyy(value) {
  if (typeof value !== "string") return null;
  const match = DATE_DD_MM_YYYY_RE.exec(value);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (!isValidDateComponents(year, month, day)) return null;
  return { year, month, day };
}

export function parseDateIso(value) {
  if (typeof value !== "string") return null;
  const match = DATE_ISO_RE.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidDateComponents(year, month, day)) return null;
  return { year, month, day };
}

export function pad2(value) {
  return String(value).padStart(2, "0");
}

export function formatDateComponents(components) {
  if (!components) return "";
  return `${pad2(components.day)}/${pad2(components.month)}/${components.year}`;
}

export function toIsoDate(components) {
  if (!components) return "";
  return `${components.year}-${pad2(components.month)}-${pad2(components.day)}`;
}

export function formatDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
  return formatDateComponents({
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
  });
}

export function formatDateForInput(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
  return toIsoDate({
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
  });
}

export function componentsToDate(components) {
  if (!components) return null;
  const date = new Date(0);
  date.setHours(0, 0, 0, 0);
  date.setFullYear(components.year, components.month - 1, components.day);
  return date;
}

export function formatDayNumber(dayNumber) {
  if (!Number.isFinite(dayNumber)) return "";
  const date = new Date(dayNumber * MS_PER_DAY);
  return formatDateComponents({
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  });
}

export function calendarDayNumberFromDate(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  return calendarDayNumberFromComponents({
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
  });
}

export function calcDays(d1, d2) {
  const day1 = calendarDayNumberFromDate(d1);
  const day2 = calendarDayNumberFromDate(d2);
  if (day1 === null || day2 === null) return null;
  return day2 - day1;
}

export function round2(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return null;
  const rounded = Math.round(Number(value) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function calcInterestRaw(principal, rate, days, yearDenominator = 365) {
  if (!Number.isFinite(principal) || !Number.isFinite(rate) || !Number.isFinite(days)) return null;
  if (!Number.isFinite(yearDenominator) || yearDenominator <= 0 || days < 0) return null;
  return (principal * rate * days) / (100 * yearDenominator);
}

export function calcInterest(principal, rate, days, yearDenominator = 365) {
  const raw = calcInterestRaw(principal, rate, days, yearDenominator);
  return raw === null ? null : round2(raw);
}

export function formatEuro(amount) {
  if (amount === null || amount === undefined || !Number.isFinite(Number(amount))) return "€ -";
  const value = round2(Number(amount)) ?? 0;
  const sign = value < 0 ? "-" : "";
  const absolute = Math.abs(value);
  return `€ ${sign}${absolute.toFixed(2).replace(".", ",")}`;
}

function validationError(errors, field, message, rowIndex = null) {
  errors.push({ field, message, rowIndex });
}

function readRequiredNumber(raw, field, label, errors) {
  if (isBlank(raw)) {
    validationError(errors, field, `${label} is verplicht.`);
    return 0;
  }
  const parsed = parseFiniteNumber(raw);
  if (parsed === null) {
    validationError(errors, field, `${label} moet een geldig eindig getal of een eenvoudige som zijn.`);
    return 0;
  }
  return parsed;
}

function readOptionalNumber(raw, field, label, errors, blankValue = 0) {
  if (isBlank(raw)) return blankValue;
  const parsed = parseFiniteNumber(raw);
  if (parsed === null) {
    validationError(errors, field, `${label} moet een geldig eindig getal of een eenvoudige som zijn.`);
    return blankValue;
  }
  return parsed;
}

function rowHasContent(row) {
  if (!row) return false;
  return !isBlank(row.date) || !isBlank(row.debt) || !isBlank(row.payment) || !isBlank(row.rate);
}

export function validateCalculationInput(raw) {
  const input = raw || {};
  const errors = [];
  const legalInterest = input.legalInterest === true;

  const initialDebt = readRequiredNumber(input.initialDebt, "initialDebt", "Initiële schuld", errors);
  if (initialDebt < 0) validationError(errors, "initialDebt", "Initiële schuld mag niet negatief zijn.");

  let initialRate = 0;
  if (!legalInterest) {
    initialRate = readRequiredNumber(input.initialRate, "initialRate", "Rentevoet", errors);
  } else if (!isBlank(input.initialRate)) {
    const parsedInitialRate = parseFiniteNumber(input.initialRate);
    initialRate = parsedInitialRate === null ? 0 : parsedInitialRate;
  }

  const initialDateComponents = parseDateDdMmYyyy(input.initialDate || "");
  if (!initialDateComponents) validationError(errors, "initialDate", "Startdatum moet een geldige datum zijn (dd/mm/yyyy).");
  const initialDay = calendarDayNumberFromComponents(initialDateComponents);

  if (legalInterest && initialDateComponents) {
    if (initialDateComponents.year < 1900 || initialDateComponents.year > 2100) {
      validationError(errors, "initialDate", "Startdatum moet in wettelijke modus een jaar tussen 1900 en 2100 hebben.");
    }
  }

  let kapitalisatieDateComponents = null;
  let kapitalisatieDay = null;
  const kapitalisatie = input.kapitalisatie === true;
  if (kapitalisatie) {
    if (isBlank(input.kapitalisatieDate)) {
      kapitalisatieDateComponents = null;
    } else {
      kapitalisatieDateComponents = parseDateDdMmYyyy(input.kapitalisatieDate);
      if (!kapitalisatieDateComponents) {
        validationError(errors, "kapitalisatieDate", "Kapitalisatiedatum moet een geldige datum zijn (dd/mm/yyyy).");
      } else {
        kapitalisatieDay = calendarDayNumberFromComponents(kapitalisatieDateComponents);
      }
    }
  }

  const rawEntries = Array.isArray(input.entries) ? input.entries : [];
  const entries = [];
  let lastDay = initialDay;
  let lastLegalEventYear = null;

  rawEntries.forEach((row, index) => {
    if (!rowHasContent(row)) return;

    const originalIndex = Number.isInteger(row.originalIndex) ? row.originalIndex : index;
    const fieldPrefix = `entries[${originalIndex}]`;
    const rowIndex = originalIndex;

    const eventDateComponents = parseDateDdMmYyyy(isBlank(row.date) ? "" : String(row.date));
    let eventDay = null;
    if (!eventDateComponents) {
      validationError(errors, `${fieldPrefix}.date`, "Datum moet een geldige datum zijn (dd/mm/yyyy).", rowIndex);
    } else {
      eventDay = calendarDayNumberFromComponents(eventDateComponents);
      if (initialDay !== null && eventDay < initialDay) {
        validationError(errors, `${fieldPrefix}.date`, "Datum kan niet vóór de startdatum liggen.", rowIndex);
      }
      if (lastDay !== null && eventDay < lastDay) {
        validationError(errors, `${fieldPrefix}.date`, "Datums moeten elkaar in tijd opvolgen; vroegere datums zijn ongeldig.", rowIndex);
      }
      if (eventDay !== null) lastDay = Math.max(lastDay, eventDay);
      if (legalInterest) {
        if (eventDateComponents.year < 1900 || eventDateComponents.year > 2100) {
          validationError(
            errors,
            `${fieldPrefix}.date`,
            "Datum moet in wettelijke modus een jaar tussen 1900 en 2100 hebben.",
            rowIndex,
          );
        } else if (lastLegalEventYear === null || eventDateComponents.year > lastLegalEventYear) {
          lastLegalEventYear = eventDateComponents.year;
        }
      }
    }

    const debt = readOptionalNumber(row.debt, `${fieldPrefix}.debt`, "Schuld", errors, 0);
    if (debt < 0) validationError(errors, `${fieldPrefix}.debt`, "Schuld moet een geldig positief bedrag zijn (of nul).", rowIndex);

    const payment = readOptionalNumber(row.payment, `${fieldPrefix}.payment`, "Afbetaling", errors, 0);
    if (payment > 0) validationError(errors, `${fieldPrefix}.payment`, "Afbetaling moet een geldig negatief bedrag zijn (of nul).", rowIndex);

    let rate = null;
    if (!legalInterest && !isBlank(row.rate)) {
      rate = parseFiniteNumber(row.rate);
      if (rate === null) {
        validationError(errors, `${fieldPrefix}.rate`, "Rentevoet moet een geldig eindig getal of een eenvoudige som zijn.", rowIndex);
      }
    }

    if (eventDateComponents && eventDay !== null) {
      entries.push({
        date: formatDateComponents(eventDateComponents),
        dayNumber: eventDay,
        debt,
        payment,
        rate,
        originalIndex,
      });
    }
  });

  const legalRates = {};
  if (legalInterest) {
    if (input.legalRatesInvalid === true) {
      validationError(errors, "wr", "Wettelijke rentetabel in deel-URL is ongeldig.");
    } else {
      const startYear = initialDateComponents?.year;
      const startYearInRange = startYear !== undefined && startYear >= 1900 && startYear <= 2100;
      if (startYearInRange) {
        const endYear = Math.max(startYear, lastLegalEventYear ?? startYear);
        const providedRates = input.legalRates && typeof input.legalRates === "object" ? input.legalRates : {};
        for (let year = startYear; year <= endYear; year += 1) {
          const key = String(year);
          const hasRate = Object.hasOwn(providedRates, key) && !isBlank(providedRates[key]);
          if (!hasRate) {
            validationError(errors, `legalRates[${key}]`, `Geen wettelijke rentevoet voor jaar ${key}.`);
            continue;
          }
          const parsedRate = parseFiniteNumber(providedRates[key]);
          if (parsedRate === null) {
            validationError(
              errors,
              `legalRates[${key}]`,
              `Wettelijke rentevoet voor jaar ${key} moet een geldig eindig getal of een eenvoudige som zijn.`,
            );
          } else if (parsedRate < 0) {
            validationError(errors, `legalRates[${key}]`, `Wettelijke rentevoet voor jaar ${key} mag niet negatief zijn.`);
          } else {
            legalRates[key] = parsedRate;
          }
        }
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    value: {
      initialDebt,
      initialRate,
      initialDate: initialDateComponents ? formatDateComponents(initialDateComponents) : "",
      initialDay,
      kapitalisatie,
      kapitalisatieDate: kapitalisatieDateComponents ? formatDateComponents(kapitalisatieDateComponents) : "",
      kapitalisatieDay,
      entries,
      legalInterest,
      legalRates,
      legalRatesInvalid: input.legalRatesInvalid === true,
    },
  };
}

function outputRow(event, fields) {
  // Keep non-finite rounding results as `null` so calculateSchedule's finite
  // filter reports an invalid calculation instead of masking overflow as zero.
  const hoofdsom = round2(fields.hoofdsom);
  const toerekening = round2(fields.toerekening);
  const saldo = round2(fields.saldo);
  return {
    date: event.date || formatDayNumber(event.dayNumber),
    days: Number.isFinite(fields.days) ? fields.days : event.days || 0,
    schuld: Number.isFinite(event.debt) ? event.debt : 0,
    afbetaling: Number.isFinite(event.payment) ? event.payment : 0,
    rate: Number.isFinite(event.rate) ? event.rate : 0,
    hoofdsom,
    interest: round2(fields.interest),
    toerekening,
    saldo,
    kind: event.kind || "payment",
    // Original share/render naming aliases; output contract has no `totaal`.
    debt: Number.isFinite(event.debt) ? event.debt : 0,
    payment: Number.isFinite(event.payment) ? event.payment : 0,
    principal: hoofdsom,
  };
}

function resolveRates(events, initialRate) {
  let lastRate = initialRate;
  for (const event of events) {
    if (event.kind === "initial") {
      event.rate = initialRate;
    } else if (event.kind === "kapitalisatie") {
      event.rate = lastRate;
    } else if (event.rate === null || event.rate === undefined) {
      event.rate = lastRate;
      lastRate = event.rate;
    } else {
      lastRate = event.rate;
    }
  }
  return events;
}

function baseEvents(value) {
  const initial = {
    kind: "initial",
    dayNumber: value.initialDay,
    date: value.initialDate,
    debt: 0,
    payment: 0,
    rate: value.legalInterest ? null : value.initialRate,
    originalIndex: -1,
  };
  const payments = value.entries.map((entry) => ({ kind: "payment", ...entry }));
  return [initial, ...payments];
}

const EVENT_KIND_PRIORITY = Object.freeze({
  initial: 0,
  "legal-boundary": 1,
  kapitalisatie: 2,
  payment: 3,
});

function sortEvents(events) {
  return events.sort(
    (a, b) =>
      a.dayNumber - b.dayNumber ||
      (EVENT_KIND_PRIORITY[a.kind] ?? 9) - (EVENT_KIND_PRIORITY[b.kind] ?? 9) ||
      a.originalIndex - b.originalIndex,
  );
}

function yearFromDayNumber(dayNumber) {
  return new Date(dayNumber * MS_PER_DAY).getUTCFullYear();
}

function insertLegalBoundaries(events, value) {
  if (!value.legalInterest || !events.length) return events;
  const firstDay = events[0].dayNumber;
  const lastDay = events[events.length - 1].dayNumber;
  const startYear = yearFromDayNumber(firstDay);
  const lastYear = yearFromDayNumber(lastDay);
  for (let year = startYear + 1; year <= lastYear; year += 1) {
    const previousYear = year - 1;
    const previousRate = value.legalRates[String(previousYear)];
    const newRate = value.legalRates[String(year)];
    if (previousRate === undefined || newRate === undefined) continue;
    const rateChanged = previousRate !== newRate;
    const yearLengthChanged = isLeapYear(previousYear) !== isLeapYear(year);
    if (!rateChanged && !yearLengthChanged) continue;
    const boundaryDay = calendarDayNumberFromComponents({ year, month: 1, day: 1 });
    if (boundaryDay === null || boundaryDay <= firstDay || boundaryDay > lastDay) continue;
    if (events.some((event) => event.kind === "legal-boundary" && event.dayNumber === boundaryDay)) continue;
    events.push({
      kind: "legal-boundary",
      dayNumber: boundaryDay,
      date: formatDayNumber(boundaryDay),
      debt: 0,
      payment: 0,
      rate: newRate,
      originalIndex: Number.MAX_SAFE_INTEGER,
    });
  }
  return events;
}

function insertKapitalisatieBoundary(events, kapitalisatieDay) {
  if (kapitalisatieDay === null || kapitalisatieDay === undefined) return events;
  if (!events.length) return events;
  const firstDay = events[0].dayNumber;
  const lastDay = events[events.length - 1].dayNumber;
  const alreadyPresent = events.some((event) => event.dayNumber === kapitalisatieDay);
  if (kapitalisatieDay > firstDay && kapitalisatieDay < lastDay && !alreadyPresent) {
    events.push({
      kind: "kapitalisatie",
      dayNumber: kapitalisatieDay,
      date: formatDayNumber(kapitalisatieDay),
      debt: 0,
      payment: 0,
      rate: null,
      originalIndex: Number.MAX_SAFE_INTEGER,
    });
  }
  return events;
}

function applyRatePlan(events, value) {
  if (value.legalInterest) {
    for (let index = 0; index < events.length; index += 1) {
      const event = events[index];
      const eventYear = yearFromDayNumber(event.dayNumber);
      // Display column shows the rate on the event date (new rate on a 1 January row).
      event.rate = value.legalRates[String(eventYear)] ?? 0;
      if (index === 0) {
        event.accrualRate = event.rate;
        event.yearDenominator = isLeapYear(eventYear) ? 366 : 365;
      } else {
        const periodStartYear = yearFromDayNumber(events[index - 1].dayNumber);
        // Accrual uses the rate and leap denominator of the period-start year.
        event.accrualRate = value.legalRates[String(periodStartYear)] ?? 0;
        event.yearDenominator = isLeapYear(periodStartYear) ? 366 : 365;
      }
    }
    return events;
  }

  resolveRates(events, value.initialRate);
  for (const event of events) {
    event.accrualRate = event.rate ?? 0;
    event.yearDenominator = 365;
  }
  return events;
}

function buildEvents(value, kapitalisatieActive, kapitalisatieDay) {
  let events = sortEvents(baseEvents(value));
  if (value.legalInterest) {
    insertLegalBoundaries(events, value);
    events = sortEvents(events);
  }
  if (kapitalisatieActive) {
    insertKapitalisatieBoundary(events, kapitalisatieDay);
    events = sortEvents(events);
  }
  applyRatePlan(events, value);
  return events;
}

function calculateDaproWeb(value) {
  const events = buildEvents(value, false, null);
  const results = [];
  let hoofdsom = round2(value.initialDebt) ?? 0;
  let toerekening = 0;

  const first = events[0];
  results.push(
    outputRow(first, {
      days: 0,
      hoofdsom,
      interest: 0,
      toerekening,
      saldo: hoofdsom,
    }),
  );
  // Match DaproWeb initial event: first-event `afbetaling` is rendered but not applied.
  // In the original repo, payments are separate events on or after start.
  let previousDate = first.dayNumber;

  for (let index = 1; index < events.length; index++) {
    const event = events[index];
    const currentDate = event.dayNumber;
    const days = currentDate - previousDate;
    const m = results[index - 1];
    const eventSchuld = event.debt || 0;
    const eventAfbetaling = event.payment || 0;
    const rate = value.legalInterest ? event.accrualRate : event.rate || 0;

    const interestBase = m.toerekening > 0 ? m.hoofdsom : m.saldo;
    const yearDenominator = value.legalInterest ? event.yearDenominator : 365;
    const interestRaw = (interestBase * days * rate) / (100 * yearDenominator);

    let toerekeningRaw;
    if (m.toerekening > 0) {
      toerekeningRaw = m.toerekening + interestRaw + eventAfbetaling;
    } else {
      toerekeningRaw = interestRaw + eventAfbetaling;
    }

    let hoofdsomRaw;
    if (m.toerekening < 0) {
      hoofdsomRaw = m.hoofdsom + m.toerekening + eventSchuld;
    } else {
      hoofdsomRaw = m.hoofdsom + eventSchuld;
    }

    const saldoRaw = hoofdsomRaw + toerekeningRaw;

    results.push(
      outputRow(event, {
        days,
        hoofdsom: hoofdsomRaw,
        interest: interestRaw,
        toerekening: toerekeningRaw,
        saldo: saldoRaw,
      }),
    );

    previousDate = currentDate;
  }

  return results;
}

function calculateKapitalisatie(value) {
  const kapitalisatieDay = value.kapitalisatieDay;
  const kapitalisatieActive = value.kapitalisatie && kapitalisatieDay !== null && kapitalisatieDay !== undefined;
  const events = buildEvents(value, kapitalisatieActive, kapitalisatieDay);

  const results = [];
  let overflow = false;
  const safeRound = (raw, fallback) => {
    const rounded = round2(raw);
    if (rounded === null) {
      overflow = true;
      return fallback;
    }
    return rounded;
  };
  let principal = round2(value.initialDebt) ?? 0;
  let simpleInterest = 0;
  let compoundInterest = 0;
  let previousDate = value.initialDay;

  results.push(
    outputRow(events[0], {
      days: 0,
      hoofdsom: principal,
      interest: 0,
      toerekening: 0,
      saldo: principal,
    }),
  );

  for (let index = 1; index < events.length; index++) {
    const event = events[index];
    const days = event.dayNumber - previousDate;
    const periodStartDay = previousDate;
    const compoundingThisPeriod = kapitalisatieActive && periodStartDay >= kapitalisatieDay;
    const interestBase = compoundingThisPeriod && compoundInterest > 0 ? principal + compoundInterest : principal;
    const periodRate = value.legalInterest ? event.accrualRate : event.rate;
    const yearDenominator = value.legalInterest ? event.yearDenominator : 365;
    // Recommended corrected model under documented assumptions. Keep kapitalisatie
    // accrual separate from verified DaproWeb matching; legal semantics need confirmation.
    const interest = safeRound(calcInterest(interestBase, periodRate, days, yearDenominator), 0);

    if (compoundingThisPeriod) compoundInterest = safeRound(compoundInterest + interest, compoundInterest);
    else simpleInterest = safeRound(simpleInterest + interest, simpleInterest);

    // Minimal corrected accrual: when kapitalisatie applies and accumulated interest is positive,
    // interest was accrued on principal + accumulated interest; output remains hoofdsom + toerekening.
    const paymentAbs = Math.abs(event.payment || 0);
    let remaining = paymentAbs;
    if (remaining > 0) {
      const fromSimple = Math.min(simpleInterest, remaining);
      simpleInterest = safeRound(simpleInterest - fromSimple, simpleInterest);
      remaining = safeRound(remaining - fromSimple, remaining);

      const fromCompound = Math.min(compoundInterest, remaining);
      compoundInterest = safeRound(compoundInterest - fromCompound, compoundInterest);
      remaining = safeRound(remaining - fromCompound, remaining);

      if (remaining > 0) principal = safeRound(principal - remaining, principal);
    }

    if ((event.debt || 0) > 0) principal = safeRound(principal + event.debt, principal);

    const totalToerekening = safeRound(simpleInterest + compoundInterest, 0);
    const totalSaldo = safeRound(principal + totalToerekening, principal);
    results.push(
      outputRow(event, {
        days,
        hoofdsom: principal,
        interest,
        toerekening: totalToerekening,
        saldo: totalSaldo,
      }),
    );

    previousDate = event.dayNumber;
  }

  return overflow ? null : results;
}

function invalidCalculation() {
  return {
    ok: false,
    results: [],
    errors: [{ field: "calculation", message: "Ongeldige berekening; resultaat is gewist.", rowIndex: null }],
  };
}

export function calculateSchedule(raw) {
  const validation = validateCalculationInput(raw);
  if (!validation.ok) return { ok: false, results: [], errors: validation.errors };

  const value = validation.value;
  const kapitalisatieActive = value.kapitalisatie && value.kapitalisatieDay !== null && value.kapitalisatieDay !== undefined;
  const results = kapitalisatieActive ? calculateKapitalisatie(value) : calculateDaproWeb(value);
  if (!results) return invalidCalculation();
  const safeResults = results.filter((row) =>
    [
      row.days,
      row.schuld,
      row.afbetaling,
      row.rate,
      row.hoofdsom,
      row.interest,
      row.toerekening,
      row.saldo,
    ].every((number) => Number.isFinite(number)),
  );

  if (safeResults.length !== results.length || safeResults.some((row) => /NaN|Infinity/.test(row.date))) {
    return invalidCalculation();
  }

  return { ok: true, results: safeResults, errors: [] };
}

export function csvEscape(value) {
  const stringValue = value === null || value === undefined ? "" : String(value);
  if (/[",;\n\r,]/.test(stringValue) || /^\s|\s$/.test(stringValue)) {
    return `"${stringValue.replace(/"/g, '""')}"`;
  }
  return stringValue;
}

export function formatCsvNumber(value, fractionDigits = 2) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "";
  const numericValue = Number(value) === 0 ? 0 : Number(value);
  return numericValue.toFixed(fractionDigits).replace(".", ",");
}

export function resultsToCsv(results) {
  const rows = [CSV_HEADERS.join(";")];
  for (const result of results || []) {
    const cells = [
      result.date,
      String(Number.isFinite(result.days) ? result.days : 0),
      formatCsvNumber(result.schuld ?? result.debt ?? 0),
      formatCsvNumber(result.afbetaling ?? result.payment ?? 0),
      formatCsvNumber(result.rate ?? 0),
      formatCsvNumber(result.hoofdsom ?? result.principal ?? 0),
      formatCsvNumber(result.interest ?? 0),
      formatCsvNumber(result.toerekening ?? 0),
      formatCsvNumber(result.saldo ?? 0),
    ];
    rows.push(cells.map((cell) => csvEscape(cell)).join(";"));
  }
  return `\ufeff${rows.join("\n")}\n`;
}

function trimRaw(value) {
  return value === null || value === undefined ? "" : String(value).trim();
}

function shareNumber(value) {
  const trimmed = trimRaw(value);
  if (trimmed === "") return "";
  // Canonicalize to a dot decimal so `,` stays a safe `e` field delimiter.
  const parsed = parseFiniteNumber(trimmed);
  return parsed === null ? trimmed : String(parsed);
}

export function parseShareEntries(entriesStr) {
  if (isBlank(entriesStr)) return [];
  return String(entriesStr)
    .split("|")
    .map((piece, index) => {
      if (piece.trim() === "") return null;
      const parts = piece.split(",");
      return {
        date: parts[0] ?? "",
        debt: parts[1] ?? "",
        payment: parts[2] ?? "",
        rate: parts[3] ?? "",
        originalIndex: index,
      };
    })
    .filter(Boolean);
}

export function shareEntries(entries) {
  return (entries || [])
    .map((entry) => ({
      date: trimRaw(entry.date),
      debt: shareNumber(entry.debt),
      payment: shareNumber(entry.payment),
      rate: shareNumber(entry.rate),
    }))
    .filter((entry) => entry.date || entry.debt || entry.payment || entry.rate)
    .map((entry) => `${entry.date},${entry.debt},${entry.payment},${entry.rate}`)
    .join("|");
}

export function kapitalisatieDateFromQuery(value) {
  if (value === null || value === undefined) return "";
  if (value === "1") return "22/05/2018";
  return String(value);
}

const STRICT_SHARE_NUMBER_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export function parseLegalRatesParam(value) {
  if (typeof value !== "string") return { ok: false, rates: {} };
  const input = value.trim();
  if (input === "") return { ok: false, rates: {} };
  const rates = {};
  for (const piece of input.split("|")) {
    const parts = piece.split(":");
    if (parts.length !== 2) return { ok: false, rates: {} };
    const yearText = parts[0];
    const rateText = parts[1].trim();
    if (!/^\d{4}$/.test(yearText)) return { ok: false, rates: {} };
    const year = Number(yearText);
    if (!Number.isInteger(year) || year < 1900 || year > 2100) return { ok: false, rates: {} };
    const key = String(year);
    if (Object.hasOwn(rates, key)) return { ok: false, rates: {} };
    if (!STRICT_SHARE_NUMBER_RE.test(rateText)) return { ok: false, rates: {} };
    const parsed = Number(rateText);
    if (!Number.isFinite(parsed) || parsed < 0) return { ok: false, rates: {} };
    rates[key] = Object.is(parsed, -0) ? 0 : parsed;
  }
  return { ok: true, rates };
}

function readLegalRateFromTable(rates, key) {
  if (!rates) return null;
  if (rates instanceof Map) {
    if (rates.has(key)) return rates.get(key);
    const numericKey = Number(key);
    if (rates.has(numericKey)) return rates.get(numericKey);
    return null;
  }
  if (typeof rates === "object" && Object.hasOwn(rates, key)) return rates[key];
  return null;
}

export function formatLegalRatesParam(rates, yearsForTable) {
  let keys;
  if (Array.isArray(yearsForTable)) {
    keys = yearsForTable.map((year) => String(year));
  } else {
    if (!rates) return "";
    if (rates instanceof Map) keys = [...rates.keys()].map(String);
    else if (typeof rates === "object") keys = Object.keys(rates);
    else keys = [];
    keys = [...new Set(keys)].sort((a, b) => Number(a) - Number(b));
  }
  const pieces = [];
  for (const key of [...new Set(keys)]) {
    if (!/^\d{4}$/.test(key)) continue;
    const parsed = parseFiniteNumber(readLegalRateFromTable(rates, key));
    if (parsed === null || parsed < 0) continue;
    pieces.push(`${key}:${String(Object.is(parsed, -0) ? 0 : parsed)}`);
  }
  return pieces.join("|");
}

function neededLegalShareYears(raw) {
  const initialDate = parseDateDdMmYyyy(trimRaw(raw.initialDate ?? raw.s ?? ""));
  const entriesSource = raw.entries || raw.e;
  const entries = Array.isArray(entriesSource)
    ? entriesSource
    : typeof entriesSource === "string"
      ? parseShareEntries(entriesSource)
      : [];
  let startYear = initialDate ? initialDate.year : null;
  if (startYear !== null && (startYear < 1900 || startYear > 2100)) startYear = null;
  let lastYear = startYear;
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const parsedDate = parseDateDdMmYyyy(trimRaw(entry.date ?? ""));
    if (!parsedDate || parsedDate.year < 1900 || parsedDate.year > 2100) continue;
    lastYear = lastYear === null ? parsedDate.year : Math.max(lastYear, parsedDate.year);
  }
  if (startYear === null) {
    const rates = raw.legalRates;
    if (!rates) return [];
    const keys = rates instanceof Map ? [...rates.keys()] : Object.keys(rates);
    return keys
      .map(String)
      .filter((key) => /^\d{4}$/.test(key) && Number(key) >= 1900 && Number(key) <= 2100)
      .sort((a, b) => Number(a) - Number(b));
  }
  const endYear = lastYear === null || lastYear < startYear ? startYear : lastYear;
  const years = [];
  for (let year = startYear; year <= endYear; year += 1) years.push(String(year));
  return years;
}

export function buildShareUrl(raw, baseUrl) {
  const params = new URLSearchParams();
  const legalInterest = raw.legalInterest === true;
  const initialRateRaw = raw.initialRate ?? raw.r ?? "";
  const initialRateForShare =
    legalInterest && parseFiniteNumber(initialRateRaw) === null ? "" : initialRateRaw;
  params.set("d", shareNumber(raw.initialDebt ?? raw.d ?? ""));
  params.set("r", shareNumber(initialRateForShare));
  params.set("s", trimRaw(raw.initialDate ?? raw.s ?? ""));

  if (legalInterest) {
    params.set("w", "1");
    const years = neededLegalShareYears(raw);
    params.set("wr", formatLegalRatesParam(raw.legalRates, years));
  }

  if (raw.kapitalisatie) {
    params.set("k", trimRaw(raw.kapitalisatieDate ?? raw.k ?? ""));
  }

  const entrySource = raw.entries || raw.e || [];
  const entriesForShare =
    legalInterest && Array.isArray(entrySource)
      ? entrySource.map((entry) => ({
          ...entry,
          rate: parseFiniteNumber(entry.rate) === null ? "" : entry.rate,
        }))
      : entrySource;
  const entries = shareEntries(entriesForShare);
  if (entries) params.set("e", entries);

  const url = new URL(baseUrl);
  url.search = "";
  url.hash = "";
  url.search = params.toString();
  return url.toString();
}

export const parseDate = parseDateDdMmYyyy;
