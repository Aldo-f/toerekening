# Toerekening Calculator

**Toerekening van betalingen** is a no-build, browser-only calculator for allocating payments under **art. 5.210 BW**. It shows, per chronological event:

- `Datum`
- `Dagen`
- `Schuld` — **extra** principal on that date, not current total outstanding
- `Afbetaling` — payment on that date; **negative**, or blank/`0`
- `Rentevoet` — percent per annum; blank inherits; explicit `0` means `0%`
- `Hoofdsom`
- `Interest`
- `Toerekening`
- `Saldo` — **`Saldo = Hoofdsom + Toerekening`**, i.e. total outstanding

`Saldo` / `saldo` means total outstanding. There is **no separate `Totaal` / `totaal`** column; the verified duplicate-`Totaal` defect was fixed by changing the output contract. No output adds `Interest` to `Saldo` again.

The interface is Dutch. The original share keys, negative payments, non-decreasing chronological events (same-day events allowed in row order), and legacy shared URLs are preserved where compatible. Number fields accept strict finite numbers and safe simple arithmetic sums; date inputs use a native calendar picker while data, share URLs, CSV, and results keep `dd/mm/yyyy`. A **wettelijke interesten** mode applies a yearly Belgian civil statutory rate table with 1 January boundary rows and editable/overridable yearly rates. Kapitalisatie is an **optional corrected event-based rente-op-rente model**, with explicitly documented assumptions; it is **not legal confirmation**. Matching valid separate-day schedules without kapitalisatie are checked against [DaproWeb Toerekening](https://daproweb.be/nl/toerekening), including its shipped client calculation, payment-event representation, per-period rounding order, leap-day behavior, and verified outputs. Same-day multi-action schedules and the wettelijke mode are documented original-repo interpretations/extensions, not newly verified DaproWeb parity claims.

## Disclaimer

**This application is not legal, tax, accounting, or financial advice. It does not determine whether kapitalisatie/anatocisme is permitted in your situation. No warranty is made about correctness, completeness, current law, or suitability. Check authoritative Belgian sources and consult a qualified lawyer, accountant, or financial professional.**

Relevant starting points, not a substitute for current legal verification:

- **Art. 5.210 BW** (formerly art. 1254 BW): payments are allocated first to accumulated/current interest, then to principal; other agreements and legal rules may affect the situation.
- **Art. 5.207 BW** (formerly art. 1154 BW): anatocisme. In Belgium, interest-on-interest is not automatically permitted; depending on the situation, an explicit contractual clause or judicial dunning (gerechtelijke aanmaning) and other conditions may be required. The checkbox does not create a legal claim.
- [DaproWeb Toerekening](https://daproweb.be/nl/toerekening): independently verified public reference for matching valid schedules. Its `Toerekening` calculator does **not** expose kapitalisatie in the verified interface.
- [Art. 5.207 BW overview — elfri.be](https://www.elfri.be/anatocisme): secondary explanatory source; verify current authoritative text.
- **Wettelijke rentevoet burgerlijke zaken** (wet 5 mei 1865; since 2023 art. 5.203 BW): annual statutory interest from 1 January. This is **not** the semi-annual commercial late-payment rate for handelstransacties and not the tax collection rate. The built-in table is a documented interpretation from a secondary source (`elfri.be`, checked 2026-12-26) with recorded B.S. references; it is **not** independently legally verified or a guarantee of current law. Verify official B.S. publications and current law, and override rates per year when needed.

### Kapitalisatie / anatocisme status

Verified defects in the original repository were:

1. current-period interest was added to `principal` while also remaining in `toerekening`, while `saldo` included both;
2. period-end `entry.date >= kapitalisatieDate` was tested instead of period start;
3. kapitalisatie periods were not split at `kapitalisatieDate`;
4. no check prevented internally duplicate `totaal` interest.

The corrected implementation removes the extra `principal += interest`, removes `totaal = saldo + interest`, uses `periodStart`, inserts a boundary at `kapitalisatieDate`, and keeps `saldo = hoofdsom + toerekening`. Regression tests cover verified original double-counting and boundaries.

This implementation does **not** independently establish legal correctness. Exact legal/financial semantics still require confirmation, especially:

- art. 5.207 BW conditions, contractual/judicial trigger, and effective date;
- whether accumulated interest is **compounded accrual**, periodically **capitalized**, paid, or both;
- kapitalisatie frequency and which accumulated interest is eligible;
- pre-kapitalisatie accumulated interest;
- payment-allocation order and interaction with payments;
- periodicity and payment/capitalization boundary rules;
- rounding requirements and authoritative worked examples.

### Currently documented corrected kapitalisatie contract

Unless legal/financial requirements say otherwise, this app implements:

- kapitalisatie active only when checked with valid `kapitalisatieDate`;
- checked + blank kapitalisatie date is a no-op; checked + invalid non-blank date is invalid;
- process non-decreasing chronological events in row order (same-day actions allowed);
- accumulated interest before kapitalisatie is not retroactively included;
- `kapitalisatieDate` splits a period when strictly inside it;
- insert an internal no-payment/no-extra-`schuld` event on `kapitalisatieDate`; don't insert duplicate event on existing date;
- `compoundingThisPeriod = periodStart >= kapitalisatieDate`;
- `compoundInterest` = accumulated interest accrued in periods subject to kapitalisatie, reduced by payments allocated to it;
- `simpleInterest` = other accumulated interest, reduced by payments allocated to it;
- `interestBase = principal + compoundInterest` when kapitalisatie applies and `compoundInterest > 0`, otherwise `principal`;
- interest accrued in subject periods is added to `compoundInterest`, not separately added to `hoofdsom`;
- payments reduce `simpleInterest` first, then `compoundInterest`, then `principal`; excess payment reduces principal; extra `schuld` is added;
- per-period interest is rounded to cents;
- no extra interest is added to `saldo`; `saldo = hoofdsom + toerekening`.

### Wettelijke interesten status and interpretation

The wettelijke mode is an **optional documented interpretation**, not legal/financial verification and not legal advice. It uses:
- the Belgian **civil** annual statutory interest rate applicable from 1 January (not the semi-annual commercial late-payment rate or tax collection rate);
- built-in default rates for 2016–2026 in `src/legal-rates.js`, each with a recorded B.S. reference, editable per year in the UI and overridable through shared `wr` values;
- no silent extrapolation or carry-forward: years before 2016 or after 2026 (and any missing needed year) must be supplied explicitly or validation fails with `legalRates[YYYY]: Geen wettelijke rentevoet voor jaar YYYY.`;
- `initialRate` optional/ignored in this mode (the UI disables rate inputs; values are retained when switching back), and per-row custom rates ignored;
- calendar-year periods split on 1 January only when the rate changes **or** the leap-year status/year length changes (so equal rate and equal year length such as 2025→2026 does not add a row);
- inserted `legal-boundary` rows and user rows sorted by date, with boundary rows before same-day user events;
- period accrual at the rate and leap denominator of the **period-start year**: `yearDenominator = 366` in a leap start year, otherwise `365` (actual calendar days; this is the documented DaproWeb legal-rate condition and applies only in wettelijke mode — custom-rate schedules remain 365);
- `Rentevoet` display column showing the rate applicable on the row date; on a 1 January boundary row this is the **new** year's rate while the row's accrued `Interest` still covers the preceding period at the old rate;
- the same rate resolver, boundary insertion, and leap denominator when combined with kapitalisatie (which remains experimental/unverified);
- output `kind` (`initial`, `payment`, `kapitalisatie`, `legal-boundary`) for display/tests only; CSV headers remain unchanged and CSV includes boundary rows.

Built-in civil annual rates:

| From 1 January | Rate | Recorded B.S. reference |
|---|---|---|
| 2016 | 2.25% | B.S. 18/01/2016 |
| 2017 | 2.00% | B.S. 27/01/2017 |
| 2018 | 2.00% | B.S. 11/01/2018 |
| 2019 | 2.00% | B.S. 14/01/2019 |
| 2020 | 1.75% | B.S. 27/01/2020 |
| 2021 | 1.75% | B.S. 12/02/2021, p. 13273 |
| 2022 | 1.50% | B.S. 01/03/2022, p. 17447 |
| 2023 | 5.25% | B.S. 31/01/2023, p. 15059 |
| 2024 | 5.75% | B.S. 23/02/2024 |
| 2025 | 4.50% | B.S. 03/02/2025 |
| 2026 | 4.50% | B.S. 30/01/2026 |

The recorded source link is `LEGAL_RATE_SOURCE` in `src/legal-rates.js` and the UI source line; last checked 26/12/2026. Full official B.S. control numbers were not all independently confirmed for this implementation; treat the table as needing yearly maintenance and verification. The official FOD Financiën commercial late-payment page is not used as a source for this civil annual rate.

## Requirements

- **Node.js 20 or newer** and npm.
- Browser with JavaScript. Chart.js `4.4.9` is checked in at `vendor/chart.umd.js`.
- Playwright + Chromium only for browser tests.
- No bundler, transpiler, package CDN, or build step is required for the app itself.
- **Checked-in generated Tailwind CSS** (`vendor/tailwind.css`), app CSS (`src/app.css`), Chart.js (`vendor/chart.umd.js`), and source modules (`src/core.js`, `src/app.js`, `src/legal-rates.js`) are served locally. Offline rendering, calculation, sharing, charting, and CSV do not require external runtime assets.
- `npm run build:css` regenerates `vendor/tailwind.css` from `styles/tailwind-input.css` + `index.html` + `src/app.js`, using pinned Tailwind `4.3.5`. Regeneration needs development dependencies, but is **not** required at runtime or for `npm run prepare:pages`.
- No query data is sent by application rendering. HTML sets `referrer=no-referrer`, restrictive CSP, `base-uri=none`, `form-action=none`, `object-src=none`, `script-src=self`, `style-src=self`, `connect-src=self`, `default-src=self`, and restricted image sources. External `<a>` links affect navigation only.

## Run locally

```sh
npm install
npm start
```

Open `http://127.0.0.1:8000`. `npm start` runs `scripts/serve.js`. Set `PORT` or `HOST` if needed. The server exposes only the runtime assets (`index.html`, `src/`, `vendor/`), never repository internals such as `.git`, tests, or package files; production Pages serves the prepared `_site` artifact.

Because `src/app.js` is an ES module, use the local HTTP server rather than relying on `file://`. No `npx serve`, `npx http-server`, or other uninstalled server command is required.

## Tests

Install test dependencies first with `npm install`. Then, for browser tests only, install Chromium once:

```sh
npm run test:e2e:install
```

Run:

```sh
npm test                 # unit + browser tests
npm run test:unit        # Node test runner
npm run test:e2e         # Playwright + Chromium
```

There is **no required app build step and no lint command**. Stylesheet generation is optional: `npm run build:css` regenerates the checked-in `vendor/tailwind.css` with pinned Tailwind when `styles/tailwind-input.css`, `index.html`, or `src/app.js` change. The app and Pages artifact run from the checked-in CSS. There is also a no-build artifact-preparation command:

```sh
npm run prepare:pages
```

This creates `_site/`, which contains every local runtime asset. It does not require `npm install`.

### Tests included

**Unit (Node):**

- strict real calendar dates and ISO parsing; reject `31/02`, invalid leap days, rolled-over dates, invalid/incomplete input, `NaN`, `Infinity`, malformed numbers, silently truncated numbers, silently zeroed invalid numbers;
- safe arithmetic expressions in number fields (`120+60`→`180`, precedence, parentheses, unary signs, `1e3+2`, comma decimals, invalid/div-by-zero/depth/length rejected); no `eval`; share canonicalizes expressions to values;
- explicit `0`, blank fields, blank per-row rate inheritance, explicit `0%`, negative payments, rejected positive payments, negative `schuld`, invalid kapitalisatie;
- simple interest, rate, day counts, 365-day custom-rate years, actual leap-day `366`, per-period cent rounding, verified DaproWeb rounding order;
- payment allocation: accumulated + current interest first, principal remainder, partial/exact/excess/overpayment payments, signed `toerekening`, `hoofdsom`, extra `schuld`, event ordering;
- totals, no `Totaal`, `saldo = hoofdsom + toerekening`;
- non-decreasing chronology with no silent reordering; same-day events in row order (second action `days=0`, order-dependent row results); descending/out-of-order/before-start dates rejected; payments on `initialDate` accepted; calendar `days`; chronological rate inheritance;
- **wettelijke mode:** 2016–2026 default table/source/lookups, rate resolution with overrides; 1 January boundary rows only on rate or leap-status change; old-rate/old-denominator accrual vs new-rate display; leap `366` denominator; same-day boundary before payment; missing/invalid/negative required years; no silent defaults/carry-forward; 1900–2100 range; kapitalisatie composition; `kind`; unchanged CSV headers including boundary rows; strict `wr` parsing;
- **verified DaproWeb fixtures:** `3000`, `2%`, `365`; payments `-50`, `-60`, `-70`, `-70 + following event`; `-50 + extra schuld + payment`; leap custom-rate; simple/payment/excess output; verified rounding outputs;
- **kapitalisatie:** original verified double-counting reproduction removed; corrected two-period compounding; no `hoofdsom += interest`; no `saldo + interest`; `saldo` identity; event date, mid-period insertion, before/after, start, no duplicate insertion; checked + blank; `k=1`; invalid; payments/accumulated-interest separation under documented model;
- share URL `k`, `k=1`, `k=`, `k=<dd/mm/yyyy>`, `k=1`→`22/05/2018`, `w`, `wr`, `d`, `r`, `s`, `e`; `e=date,debt,payment,rate|...`; negative payments; blank `debt`,`payment`,`rate`; blank rows; same-day dates; canonicalization; effective needed-year `wr` emission; `w=1` without `wr`; invalid `wr`/missing years; `URLSearchParams`; safe output;
- CSV headers, raw result source, BOM, `;`, comma-decimal + two decimals, `nl-BE`-style number formatting contract, quoting `;`, `,`, `"`, CR/LF, Unicode, leading/trailing spaces, doubled `"`, no `€`/`formatEuro` artifacts (valid negative payments keep `-`), no `NaN`, no `Infinity`, no `Totaal`, no stale output;
- no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`; `textContent`, `createElement`, `.value`, `replaceChildren`; `src/legal-rates.js` included in asset/unsafe-runtime scans and `_site` packaging.

**Browser (Playwright/Chromium):**

- app shell, accessible labels, button names, table `scope`, caption, `aria-live`, `role=status`, `role=alert`, `aria-busy`, `aria-invalid`, `aria-describedby`, canvas description + table alternative; native `type="date"` Startdatum and per-row date inputs with ISO DOM values;
- **verified chart canvas-reuse reproduction:** repeated `calculate`, `triggerCalculate`, edits, shared/reset paths; one `Chart`, three finite datasets, no `Canvas is already in use`, no `NaN`; chart datasets `Hoofdsom`, `Toerekening`, `Saldo`; destroy + `Chart.getChart`; empty/invalid clears chart; loading hidden;
- invalid input: stale result/chart/share output cleared; `NaN`, `Infinity`, `-Infinity`, invalid number/expression, positive payment, invalid `31/02`, invalid kapitalisatie, out-of-order, stale output removed; no rolled-over output; no silently `0`; no `NaN`; hidden spinners; `aria-busy=false`; invalid raw shared dates remain visible validation errors rather than disappearing in native date inputs; manual edit recovers;
- invalid query injection + `e`/`d`/`r`/`s`/`k`/`k=1`/`w`/`wr`: no query-derived `innerHTML`, no injected `img`, `svg`, `script`, event handler, markup; no payload echo; `.value`, `.textContent`, `createElement`, `replaceChildren`;
- share keys `k`, `k=1`, `k=`, `k=<dd/mm/yyyy>`, `k=1`, `w`, `wr`, `e`, `d`, `r`, `s`, combinations; k-only/r-only/s-only/d-only/e-only/w-only/wr-only trigger shared loading; legacy `e`; blank `e`; blank `debt`,`payment`,`rate`; blank rate inherit; explicit `0`; legacy negative payments; `k=1`→`22/05/2018`; canonical generated URL round trip; no default-example fallback on supported query;
- **CSV actual downloaded `toerekening.csv`:** BOM, exact header, `;`, comma-decimal + two-decimal output, CSV escaping contract, raw result output, no `€`/`formatEuro` artifacts (valid negative payments keep `-`), no `Totaal`, no `NaN`, no `Infinity`, no DOM scraping, object URL revocation; pure CSV `;`, `,`, `"`, CR/LF, Unicode, quoting, escaping tests;
- **reset:** fields restored (ISO date value `2016-05-22` in DOM); entries removed; output rows/chart/share/query/errors/status/invalid marks/spinners/`aria-busy` cleared; `lastResults` no stale; kapitalisatie off + blank + hidden; wettelijke off + overrides cleared + editor hidden + rate inputs enabled; pending debounce cancelled; pending output can't restore; share/history reset to base without `k`, `k=1`, `w`, `wr`, `e`, `d`, `r`, `s`; empty state; reset itself clears all output;
- loading cleanup on valid, invalid, rapid replacement, chart error, exception, reset; `showLoading`, `hideLoading`, `calculate`, `triggerCalculate`, early return; `isCalculating`; pending timer;
- kapitalisatie checkbox + date + invalid + boundary + original verified reproduction + `k=1` + share/reset flows; checked + blank remains no-op;
- expressions with inline `= 180,00` preview and canonical share output; same-day rows render two result rows without duplicate-date error; new row focuses blank date, prefills last visible rate, Enter on last field of last row adds a row; wettelijke mode toggle disables rate inputs, edits yearly rates with expressions/errors, renders amber boundary row + title + legend + source link, round-trips `w`/`wr`, uses standard table for `w=1` without `wr`, rejects invalid/incomplete `wr`, and resets;
- default example + `loadDefaultExample`, invalid query, sample data fictional.

## Field and payment conventions

### Start fields

| Field | Convention |
|---|---|
| `initialDebt` / Initiële schuld | Required finite number; `>= 0`; explicit `0` valid; blank/invalid not silently `0`; currency €; accepts safe simple sums. |
| `initialRate` / Rentevoet | Required finite percent per annum normally; explicit `0` valid; blank/invalid not silently `0`; accepts safe simple sums. In wettelijke mode optional/ignored and field disabled. |
| `initialDate` / Startdatum | Required strictly valid date; no rolled-over dates; actual leap days accepted. UI input is `type="date"` with ISO DOM value; data/share/CSV/results use `dd/mm/yyyy`. |
| `legalInterest` / Wettelijke interesten | Optional checkbox; off by default; enables yearly statutory table, disables/ignores `initialRate` and row rates, renders yearly rate editor/legend. |
| `kapitalisatie` | Optional checkbox. |
| `kapitalisatieDate` / Rente-op-rente vanaf datum | UI `type="date"` (ISO DOM); data `dd/mm/yyyy`; checked + blank no-op; checked + invalid non-blank rejected; no invalid `NaN`. |

### Per-event fields

Dates are `dd/mm/yyyy` in data/share/CSV/results, strictly valid, chronological, and cannot precede `initialDate`. UI date inputs are `type="date"` (ISO DOM values). Events on `initialDate`, including payments + extra `schuld`, are accepted. Later dates may be **equal** (same-day actions in row order; the second action gets `days=0`) or later; dates may never decrease. Same-day multi-action schedules are an original-repo extension, not a DaproWeb parity claim. Descending/out-of-order event dates are rejected; input is not silently reordered. Raw invalid shared dates remain visible validation errors through `data-rawDate` until the user edits the field. Every event has `debt`, `payment`, `rate`, and `date`. Completely blank rows are ignored. A non-blank incomplete or invalid row is invalid.

| Field | Blank | Valid values | Invalid |
|---|---|---|---|
| `Schuld` / `debt` | `0` | Finite extra principal `>= 0` or safe simple sum. **Not** current total `saldo`. | Negative, `abc`, `NaN`, `Infinity`, malformed, silently truncated, invalid/div-by-zero expression. |
| `Afbetaling` / `Betaling` / `payment` | `0` | Finite **negative** payment or safe simple sum evaluating negative; `0`. Negative amounts represent payment. | Positive non-zero payment, `abc`, `NaN`, `Infinity`, malformed, silently truncated, invalid/div-by-zero expression. No silent sign inversion/auto-negating. |
| `Rentevoet` / `rate` | Inherit previous rate in chronological order; initial rate if none. Ignored/disabled in wettelijke mode. | Finite percent per annum or safe simple sum; explicit `0` means **0%**, not inherit. | Invalid non-blank number/expression. Blank never silently means `0%`. |

Dutch-style comma-decimal input is accepted when unambiguous; `1,5` means `1.5`. `1,2.3`, `1.2,3`, `1,2,3`, `1abc`, `Infinity`, and `NaN` are rejected. Simple sums use `+`, `-`, `*`, `/`, unary `+`/`-`, parentheses, `.`/`,` decimals, and optional `e` exponent (`120+60`, `120 + 60*2`, `(120+60)/3`, `-100+20`, `1e3+2`, `120,5+0,5`). The parser is a safe recursive-descent evaluator (no `eval`/`Function`) with length/depth limits; division by zero, unbalanced/malformed expressions, `2**3`, and non-finite results are rejected. Error messages ask for a valid finite number or simple sum. Inline UI previews show `= 180,00` via `textContent`; expressions are canonicalized to numeric values in share URLs, not preserved. Strict numeric parsing never falls back to `parseFloat(...) || 0`. The original legacy negative `Afbetaling` values remain readable.

### Event ordering

On an event date:

1. Interest accrued through that date is included.
2. Negative payment `afbetaling` is applied. It reduces accumulated/current interest first, then principal; excess reduces `hoofdsom`; any rendered `toerekening` remains signed according to verified DaproWeb formula.
3. Extra `schuld` is added.

Payment + extra `schuld` on same event are both processed according to formula. Payments cannot precede start; payments and extra `schuld` on `initialDate`, and multiple events on `initialDate` or any later same day, are accepted in row order. Dates after `initialDate` are non-decreasing (same day allowed, never descending); duplicate later dates are no longer errors, while descending/out-of-order dates are rejected. Same-day actions are processed in row order, so `Schuld 120` followed by `Afbetaling -60` on one day produces deterministic, different intermediate rows than the reverse order (the final saldo may coincide); the second same-day action has `days=0` and zero interest. Event sorting is by calendar day, then priority `initial` → `legal-boundary` → `kapitalisatie` → user rows by `originalIndex`. Legacy DaproWeb verification includes a separate check of DaproWeb’s verified first-event `afbetaling` boundary; matching schedules with separate payments on `initialDate` or same-day multi-actions are original-repo extensions, not separate DaproWeb output/parity.

## Calculation rules

### Baseline schedule matching verified DaproWeb output

Initial event output:

```text
hoofdsom   = first.schuld / initial principal
toerekening = 0
saldo      = hoofdsom
interest   = 0
days       = 0
```

`initialDebt` supplies first `hoofdsom`; per-event `Schuld` is extra principal. Original share `d`,`r`,`s`,`e` map to initial debt, initial rate, start date, payment events.

For each later event `i`, let `m` be previous output and event `i` contain `eventSchuld`, `eventAfbetaling`, `rate`, `days`:

```js
days = calendarDays(previousDate, currentDate)

interestBase =
  m.toerekening > 0
    ? m.hoofdsom
    : m.saldo

interestRaw =
  interestBase * days * rate / (100 * yearDenominator)

if (m.toerekening > 0) {
  toerekeningRaw = m.toerekening + interestRaw + eventAfbetaling
} else {
  toerekeningRaw = interestRaw + eventAfbetaling
}

if (m.toerekening < 0) {
  hoofdsomRaw = m.hoofdsom + m.toerekening + eventSchuld
} else {
  hoofdsomRaw = m.hoofdsom + eventSchuld
}

saldoRaw = hoofdsomRaw + toerekeningRaw
```

Output per period:

```js
interestOutput   = round2(interestRaw)
toerekeningOutput= round2(toerekeningRaw)
hoofdsomOutput   = round2(hoofdsomRaw)
saldoOutput      = round2(saldoRaw)
```

`saldoOutput = round2(hoofdsomOutput + toerekeningOutput)` in verified schedules, but **`saldoRaw`, not `round2(interestRaw)`, is used for output `saldo`**; match DaproWeb ordering exactly. Previous periods read already output-rounded `m`. `round2` rounds to cents and normalizes `-0`. No retroactive re-rounding.

### `toerekening`, `hoofdsom`, `saldo`

- `saldo = hoofdsom + toerekening`.
- `saldo` = `hoofdsom` + `toerekening`; total outstanding.
- `hoofdsom` = principal component rendered by DaproWeb.
- `toerekening` is **not** rendered simply as accumulated unpaid interest in every signed payment case. Verified outputs include:
  - `m.toerekening > 0` accumulated-interest side;
  - `m.toerekening === 0` no adjustment;
  - `m.toerekening < 0` excess-payment adjustment toward `hoofdsom`.
- Payments reduce interest/current interest first; only remainder reduces principal.
- `toerekening=-x`, `hoofdsom` unchanged at an excess-payment event, `saldo` reduced; next event `hoofdsom` absorbs `m.toerekening`. `saldo` remains correct.
- `Saldo`, rendered `Saldo`, CSV `Saldo`, and chart `Saldo` all use `saldo`; no `Totaal`.

### `Interest`, `Dagen`, rate, rounding

- `interest = round2(interestRaw)` per period.
- `days` = actual calendar-day difference; no DST shifting; leap days count.
- `rate` = percent per annum; per-row blank inheritance as above.
- **Custom rate `yearDenominator = 365`.** A full leap-year custom-rate period can have `days=366`; it does not divide by `366`. Verified `3000`, `2%`, `366`, `yearDenominator=365` output `interest=60.16`.
- `calcInterest(3000, 2, 365) = 60`.
- `calcInterest(3000, 2, 30) = 4.93`.
- `calcInterest(3000, 2, 366) = 60.16`.
- `calcInterest(principal, rate, days) = round2(principal * rate / 100 * days / 365)`.
- **Rounding** preserves verified DaproWeb per-period + raw `saldo` ordering, per-period cent rounding; not unlimited-precision output or retroactive recalculation.
- Custom-rate schedules keep denominator `365`; only wettelijke mode uses the legal-year denominator below.
- **Wettelijke mode** uses `rate = legalRates[year(periodStart)]` and `yearDenominator = isLeapYear(year(periodStart)) ? 366 : 365`, with the same existing DaproWeb formula and per-period cent rounding. Displayed `Rentevoet` is `legalRates[year(eventDate)]`, so a 1 January boundary row shows the new rate while accruing the preceding period at the old rate/denominator. See “Wettelijke interesten status and interpretation”.
- **Kapitalisatie branch** uses documented corrected event-based accrual + per-period cent rounding and, when wettelijke mode is also on, the same legal rate plan/boundaries/leap denominator; it is not claimed DaproWeb-verified legal output.

### Verified examples

```text
3000 + 2% + 365 + no payment
→ interest=60, toerekening=60, hoofdsom=3000, saldo=3060
```

```text
same + payment -60
→ interest=60, toerekening=0, hoofdsom=3000, saldo=3000
```

```text
same + payment -50
→ interest=60, toerekening=10, hoofdsom=3000, saldo=3010
```

```text
same + payment -70
→ interest=60, toerekening=-10, hoofdsom=3000, saldo=2990
following period, no new payment/extra schuld, same rate/days
→ hoofdsom=2990, interest=59.80, toerekening=59.80, saldo=3049.80
```

```text
01/01/2016 + 2% + 01/01/2017 + no payment
→ days=366, interest=60.16, saldo=3060.16
```

## Consumer migration: `Totaal`, signed output, and `Saldo`

- **Total outstanding:** read **`Saldo`** (`saldo`; CSV `Saldo`; chart `Saldo`). `Saldo = Hoofdsom + Toerekening`.
- **Period interest:** read `Interest`, not `Totaal`.
- **Accumulated/allocation output:** read verified signed `Toerekening` and `Hoofdsom` according to DaproWeb semantics. Original normalization differences are intentional; consumers needing only total outstanding should depend on `Saldo`, not individual signed components.
- **Removed `Totaal` / `totaal` / CSV `Totaal` / chart `Totaal`:** no `Totaal` alias is emitted. Map `Totaal` to `Saldo` **only if it meant total outstanding**. Never map original `Totaal` to `Saldo + Interest`; verified original `Totaal=Saldo+Interest` double-counted interest. Adding `Totaal=Saldo` would conflict with this repo contract and requires explicit change; `Totaal=Saldo+Interest` would preserve a known error.
- **Rendered/CSV header mapping:** `Totaal` → `Saldo`; `Saldo + Interest` → no supported equivalent. Do not infer a replacement from rendered rounded cells.
- Safe rendering prevents markup injection; it is not consumer-output compatibility or privacy.

## Share URL

Generated URL base = current `origin + pathname`; query/hash are replaced; project-page subpaths work. `URLSearchParams` safely encodes values. Share URL rendered with `textContent`, not HTML.

### Keys `k`, `k=1`, `e`, `d`, `r`, `s`, `w`, `wr`

| Key | Content |
|---|---|
| `d` | `initialDebt` (expressions canonicalized to values). |
| `r` | `initialRate` (expressions canonicalized; may be blank in wettelijke mode; ignored there). |
| `s` | `initialDate`, `dd/mm/yyyy`. |
| `e` | Payment rows. |
| `k` | Kapitalisatie. |
| `k=1` | **Legacy shorthand:** kapitalisatie checked + `kapitalisatieDate=22/05/2018`. |
| `k=` / `k` | Kapitalisatie checked; blank kapitalisatie date; readable; calculation without kapitalisatie unless separately invalid. `k=` canonicalizes only when generated share output has kapitalisatie checked + blank. |
| `k=<dd/mm/yyyy>` | Kapitalisatie checked + strictly valid date `kapitalisatieDate`. |
| `k=1` output | Reading `k=1` works; after loading, generated share URL may canonicalize to `k=22/05/2018`, still readable. |
| `w` | `w=1` enables wettelijke mode. Other values do not enable it; supported key still triggers shared loading. |
| `wr` | Effective yearly rates for needed years, `YYYY:rate|YYYY:rate` with 4-digit years 1900–2100, point decimals, non-negative finite values, no duplicates/expressions/comma/empty pieces. Always emitted by generated legal share URLs for needed years. |
| `k=1`,`k`,`k=`,`k=<date>` | All supported. Invalid non-blank `k` values are invalid; no `NaN`, rollover, or silent no-op conversion. |
| `w=1` without `wr` | UI uses the standard built-in table for known years; unknown/missing needed years still require explicit input and error. |
| `w=1` with `wr` | Strictly parsed as the exact effective table; missing needed years produce missing-year errors (no silent default); invalid `wr` clears output with a safe `wr` error and no raw echo. |

Any supported key on its own triggers shared URL loading + calculation; it is not required that `d` or `e` be present. `k`, `k=1`, `e`, `d`, `r`, `s`, `w`, `wr`, and combinations remain readable; old URLs without `w`/`wr` keep exact prior behavior. Unsupported query keys aren't part of generated output. Invalid query-derived values never reach `innerHTML`; validation error output does not echo raw payload. `k=1` special-case runs before strict `dd/mm/yyyy` parsing. Generated share URLs always emit `w=1` and effective `wr` in wettelijke mode so calculations remain reproducible after table updates; expressions in number fields are serialized as their evaluated values.

### `e` format

```text
e=date,debt,payment,rate|date,debt,payment,rate|...
```

Per event:

```text
date     dd/mm/yyyy, non-decreasing in row order (same day allowed; descending rejected)
debt     blank/0/positive extra principal or simple sum; blank→0
payment  blank/0/negative payment or simple sum; blank→0; positive non-zero invalid
rate     blank→inherit; explicit 0→0%; invalid non-blank rejected; ignored/serialized safely in wettelijke mode; missing trailing piece→blank where safe
```

Example:

```text
e=22/05/2018,,,|12/03/2021,,-100,10|18/03/2021,,-100,
```

`|` separates events, `,` separates fields. Commas/pipes are not allowed inside serialized field content in this legacy `e` format. Dutch comma-decimal input is accepted and canonicalized to dot decimals when a URL is generated (for example `100,50`→`100.5`), so the `,` delimiter stays unambiguous; legacy dot decimals are also read. `URLSearchParams` percent-encodes the URL itself. Blank completely empty pieces are skipped. `shareEntries` omits completely blank rows. Legacy negative payments read correctly. Blank per-row `debt`,`payment`,`rate`, and `rate` pieces remain readable according contract. Blank per-row rate inherits; blank per-row `debt`,`payment`→`0`. Original `k=1`,`k`,`e`,`d`,`r`,`s` shared URLs are not rewritten into query-derived HTML.

### Reset

Reset clears all output and restores only form defaults, then removes query parameters:

```text
initialDebt=3000
initialRate=2
initialDate=22/05/2016 (input DOM value 2016-05-22)
kapitalisatie=false
kapitalisatieDate=""
legalInterest=false
legalRates overrides/editor cleared, yearly inputs removed, rate inputs re-enabled
```

It clears pending calculation; `lastResults`; rendered `Saldo`/`Hoofdsom`/`Toerekening`/`Interest`/`Dagen`/etc.; chart + `Chart.getChart`; share URL + history query `k`, `k=1`, `w`, `wr`, `e`, `d`, `r`, `s`; errors; `aria-invalid`; `statusMessage`; `formErrors`; `chartLoading`; `tableLoading`; `aria-busy`; injected nodes; empty state; legal boundary legend/editor; and transient output. `aria-describedby=formErrors` remains pointing to the empty error region. Share URL resets to canonical base without query. Reset does **not** call `updateShareUrl()` afterward in a way that re-adds `d`,`r`,`s`,`e`,`k`,`w`,`wr`. Default reset doesn't restore sample payments; `loadDefaultExample` is separate and keeps wettelijke mode off.

### Privacy

**A share URL contains the complete schedule**, including dates, extra principal, negative payments, rates, kapitalisatie date, initial values, and wettelijke mode flag/yearly rates. Treat it as sensitive personal/financial data. Don't share, paste, commit, log, test, screenshot, or publish real share URLs. Shared links may persist in browser history, clipboard, chat logs, server logs, referrer contexts, analytics, or copied messages. The app's safe rendering prevents markup injection; it does not anonymize or protect query content. Use fictional test data.

### Privacy hardening vs. sharing semantics

The app itself is offline at runtime; generated share URLs are not. No query-derived value reaches HTML or error output, no query data is logged by app code, `referrer=no-referrer`, restrictive CSP blocks external runtime requests, generated `<a rel="noopener noreferrer">` links are used, reset clears query/history, and `copyUrl` only copies when requested. **These controls do not make a full schedule private after it is shared or stored in history.**

**Disposition:** choose **accept + harden** while retaining this share-URL contract. Stronger closure requires a product change, not stronger rendering:

1. **explicit sharing only** (don't auto-populate query; render/copy full URL on request), which reduces accidental exposure but shared URLs remain sensitive and changes current `updateShareUrl`/history tests;
2. **fragment instead of query**, reducing HTTP/referrer exposure but retaining history/clipboard exposure and changing share keys;
3. **private share backend**, encrypted tokens, expiry/access controls, or schedule storage, requiring infrastructure + threat model;
4. **disable share URLs**, breaking this feature.

No backend, encryption, analytics policy, or share-semantic change is invented here. Current auto-`history.replaceState` sharing remains for backwards compatibility; it places sensitive generated query data in address bar/history. Receiving a shared schedule necessarily reveals it to the recipient.

## CSV

Button **CSV** (`exportCsv`; `exportExcel` compatibility alias) downloads **`toerekening.csv`**.

- Generated from raw `lastResults`, **not scraped rendered DOM**.
- No rendered `€` or `formatEuro` currency artifacts, `Totaal`, `Saldo + Interest`, `NaN`, `Infinity`, or `undefined`; valid negative payments keep their `-` sign.
- Invalid/stale/empty schedules export nothing and leave no stale result.
- Exactly:

```text
Datum;Dagen;Schuld;Afbetaling;Rentevoet;Hoofdsom;Interest;Toerekening;Saldo
```

- `Datum` `dd/mm/yyyy`; `Dagen` integer; `Schuld`,`Afbetaling`,`Rentevoet`,`Hoofdsom`,`Interest`,`Toerekening`,`Saldo` raw result fields formatted numerically.
- **Locale:** `;` column separator; **comma decimal**; exactly **two fractional digits** for `formatCsvNumber`; BOM `\ufeff`; UTF-8; Unicode preserved; line ending `\n`.
- `Schuld` = extra `schuld`; `Afbetaling` = negative `afbetaling`; `Rentevoet` numeric percent; `Saldo` total.
- Raw result precision remains available in `lastResults`; CSV applies documented output formatting.
- `csvEscape` wraps any field containing `;`, `,`, `"`, CR, LF, or leading/trailing space in `"`; embedded `"` is doubled (`""`). Because comma-decimal numeric fields contain `,`, numeric output is quoted when necessary; `;` is the delimiter. `csvEscape` doesn't rely on rendered `€` stripping.
- Browser `Blob` MIME `text/csv;charset=utf-8;`; safe temporary `<a download>`; object URL revoked; no query-derived `innerHTML`.

### Pure API

```js
resultsToCsv(rawResults); // includes BOM + headers
csvEscape(value);
formatCsvNumber(value, fractionDigits = 2);
```

## Rendering, errors, invalid output, loading

- **No query-derived value reaches `innerHTML`.** There is no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, query HTML interpolation, query-derived event handler, query-derived `src`, or query-derived markup in `src/app.js`.
- Static `index.html` contains no query interpolation.
- Dynamic payment `<input>`s are created with `createElement`; query/share values assigned only to `.value`, never HTML.
- Result `<td>` / `<th>` content uses `textContent`; rendered data can't create nodes.
- Dynamic `<button>`, `<label>`, `<span>`, `<li>`, `<tr>`, etc. are built safely.
- `formErrors` uses `role="alert"`, `aria-live="assertive"`; `statusMessage` uses `role="status"`, `aria-live="polite"`.
- `resultPanel[aria-busy]`; `chartLoading`,`tableLoading`; hidden cleanup; safe generated status.
- `formErrors` field mapping uses generated field names; raw query values aren't echoed.
- `renderResults`, `renderChart`, `clearOutput`, `resetForm`, `addEntry`, `getEntries`, `calculate`, `triggerCalculate`, `showLoading`, `hideLoading`, `updateShareUrl`, `loadFromUrl`, `copyUrl`, `exportCsv`, `toggleKapitalisatieDate`, `loadDefaultExample`.

### Invalid-input guarantees

On invalid input, an invalid shared URL, an invalid calculation, or an exception:

- no `NaN`, `Infinity`, `-Infinity`, `undefined`, `null`, `Invalid Date`, rolled-over date, silently zeroed invalid number, partial result, stale result, stale chart, or stale share output;
- `lastResults=[]`; result rows removed; chart destroyed + canvas cleared; empty state; safe error; output not left from prior valid schedule;
- raw invalid user input can remain in form for correction, but isn't rendered as markup or echoed in error payload;
- blank complete rows aren't accidentally converted into invalid payments; blank per-row `debt`,`payment`→`0`, blank `rate`→inherit; invalid non-blank rejected;
- no invalid number is replaced silently with `0`; no invalid date is rolled over; finite inputs that overflow to non-finite results are rejected with the invalid-calculation error;
- `renderErrors` + `clearOutput` + `clearShareUrlToBase` + `hideLoading`.

**Chart-error exception:** a chart-construction failure (or unavailable `Chart` global) does not invalidate the schedule. `renderChart` returns `false`, shows a safe chart error, clears/withholds the chart, and keeps the rendered table and `lastResults` available; loading still hides and the status says the table was updated without a chart.

### Loading

```js
try {
  showLoading();
  // validate → clear invalid OR calculate → render → chart → share
} catch (error) {
  clearOutput();
  // safe error; no query-derived HTML
} finally {
  hideLoading();
  isCalculating = false;
}
```

- No early return bypasses `finally`.
- `triggerCalculate` clears pending `debounceTimer`, replaces rapid runs, shows loading; only latest run can render.
- `calculate` called directly cancels pending duplicate.
- `showLoading`/`hideLoading` always restore overlays + `aria-busy`.
- Reset calls `clearTimeout`, `hideLoading`, cancels pending output.
- Invalid + valid + exception + chart error + rapid + reset tested.

## Accessibility

- `<label for="...">` for main controls; unique per-row accessible names + placeholders.
- Per-row `Datum`, `Schuld`, `Afbetaling`, `Rentevoet`, `Verwijder betaling N`; no icon-only button without name. Delete buttons remain normal keyboard-focusable buttons (no `tabindex="-1"`).
- Date inputs use `type="date"` with calendar picker while keeping labels and `dd/mm/jjjj (kalenderpicker)` hint; ISO DOM values are converted to `dd/mm/yyyy` for core/share/CSV/results.
- Named Reset, Voeg betaling toe, Kopieer deel-URL, Exporteer CSV, Kopieer, CSV; accessible name vs visible name aligned.
- Kapitalisatie checkbox + conditional date label + legal explanation; wettelijke interesten checkbox + yearly rate fieldset/legend + source link `rel="noopener noreferrer"` + last-checked date + legal/experimental disclaimer + amber boundary legend.
- Payment convention help: negative or blank/`0`; positive invalid; `Schuld` extra principal not total; `Saldo` identity; non-decreasing dates, same-day row order, simple sums; Enter in last field of last row adds a row.
- New payment row focuses blank `.date-input`, scrolls into view, and prefills last non-blank visible rate (or initial rate); wettelijke mode disables rate inputs and does not prefill. Inline number-sum previews use `textContent` and are not an extra result column.
- Table `<caption>`, `<th scope="col">`, row headers where rendered, correct headers; no `Totaal`; sticky table header CSS only.
- `role=status`, `role=alert`, `aria-live`, `aria-busy`, `aria-invalid`, `aria-describedby`.
- Canvas `role="img"`, `aria-label`; table is rendered alternative.
- Keyboard-operable `<button>`, `<input>`; no click-only `<div>`.
- `lang="nl"`; form `autocomplete` disabled on payment rows; legal rate inputs have accessible labels and `aria-invalid` mapping.
- No query-derived HTML.

## Deployment to GitHub Pages

Existing `.github/workflows/deploy.yml`, no build.

```yaml
on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

steps:
  - uses: actions/checkout@v4
  - uses: actions/configure-pages@v4
  - run: node scripts/prepare-pages.js
  - uses: actions/upload-pages-artifact@v3
    with:
      path: _site
  - uses: actions/deploy-pages@v4
```

Pages source = **GitHub Actions**. Trigger `main` push or `workflow_dispatch`. No secrets required for static app. Concurrency `pages`. GitHub Pages project-page URLs require **relative** `./src/...`, `./vendor/...`, not root-absolute `/src`. `<script src="./vendor/chart.umd.js">`, `<script type="module" src="./src/app.js">`. No query-derived asset URLs.

### Complete `_site` artifact

`npm run prepare:pages` removes/recreates `_site`, then copies:

```text
index.html
src/core.js
src/app.js
src/legal-rates.js
src/app.css
vendor/chart.umd.js
vendor/tailwind.css
```

Every checked-in runtime asset is included; `.gitignore` doesn't exclude runtime; tests/docs/package files needn't be served. `vendor/tailwind.css`, `vendor/chart.umd.js`, `src/app.css`, `src/app.js`, `src/core.js`, `src/legal-rates.js`, and `index.html` are packaged (`src/` is copied recursively). Generated Tailwind CSS is checked in; no runtime CDN or build is needed. Additional CSS/images/fonts, if later added, must be added to `scripts/prepare-pages.js`. No runtime file is uploaded only in repo root but omitted from `_site`. No `dist`-only mismatch. `_site` itself is ignored by git.

## Structure

```text
index.html                    safe static app + accessible output
src/core.js                   pure strict validation + expressions + DaproWeb-compatible + kapitalisatie + wettelijke calculation
                              dates/numbers/rounding + share payload + CSV
src/legal-rates.js            pure default Belgian civil statutory rate table + B.S. references/source + lookups
src/app.js                    safe DOM + date inputs + legal editor + chart + loading + share + CSV + reset + shared URL
src/app.css                   local app styling
vendor/chart.umd.js           checked-in Chart.js 4.4.9 runtime
vendor/tailwind.css           checked-in generated Tailwind 4.3.5 CSS
styles/tailwind-input.css     Tailwind source + explicit scan sources (`npm run build:css`)
scripts/serve.js              local static server (`npm start`)
scripts/prepare-pages.js      `_site` artifact preparation (`npm run prepare:pages`)
tests/unit/core.test.js       pure unit + verified external + regression tests
tests/unit/pages.test.js      packaging + safe-rendering + risk contract checks
tests/e2e/app.spec.js         real Chromium integration tests
playwright.config.js          Playwright + webServer configuration
package.json                  real commands + pinned test/Chart/Tailwind dependencies
package-lock.json             npm lockfile
.github/workflows/deploy.yml  GitHub Pages `_site` deployment
README.md                     this contract
AGENTS.md                     concise repository instructions
```

No private `.npmrc`, `.env`, keys, credentials, real shared URLs, payment data, generated `node_modules`, test output, or `_site` output should be committed.

## Contributing

1. Keep changes scoped; don't redesign valid-schedule output without comparing verified DaproWeb fixtures.
2. **Match DaproWeb for verified matching valid schedules. If outputs differ, verify DaproWeb output + shipped logic; DaproWeb is correct per task.** Tests capture verified outputs; don't merely alter tests to match changed code.
3. Run:

```sh
npm install
npm run test:e2e:install   # if Chromium isn't installed
npm run build:css          # only after Tailwind classes/source HTML changes
npm test
npm run prepare:pages
```

Only document commands that exist. `npm run build:css` is a **development stylesheet generation command**, not required for runtime; app itself has no build step. No claimed lint/build/test commands beyond `package.json`.
4. Add a regression test for every verified bug before/with fixing it. Re-run original reproduction. Include chart canvas reuse, no duplicate `Totaal`, verified kapitalisatie double count + boundary, chronology/same-day, `31/02`, invalid numeric/expression, `NaN`, injection, share `k=1`, `k`,`e`,`d`,`r`,`s`,`w`,`wr`, CSV, reset, loading, date inputs, focus/prefill/Enter, wettelijke boundaries/leap/rates.
5. **Calculation changes** require matching DaproWeb checks for valid separate-day schedules + boundary test. Preserve per-period rounding + raw `saldo` + no retroactive recalculation unless authoritative requirement says otherwise. Don't claim DaproWeb parity for same-day multi-action schedules.
6. **Kapitalisatie changes** require legal/financial confirmation, source, exact boundary/frequency/payment order, verified worked examples. Current corrected model is not independently legal confirmation. Don't silently invent legal rules. **Wettelijke rate table changes** require recorded source/B.S. reference, last-checked date, and explicit legal/financial caveats; yearly maintenance is required.
7. **Share URLs** preserve `k`, `k=1`, `e`, `d`, `r`, `s`, `w`, `wr`; `k=1`→`22/05/2018`; `e=date,debt,payment,rate|...`; non-decreasing dates including same-day; negative payment; blank rate; canonicalization of numbers/expressions; effective needed-year `wr`; `w=1` without `wr` defaults in UI; strict `wr` invalid/missing-year behavior. Test both reading legacy + generated output.
8. **Safe rendering** forbids `innerHTML`; use `textContent`, `.value`, `createElement`, `replaceChildren`. Test query injection including `w`/`wr` and raw invalid dates. Errors never echo query payload.
9. **Invalid input** clears stale output + hides loading + no `NaN`, rollover, silently zeroed invalid number. `calculate` always `hideLoading`.
10. **CSV** change tests include raw result + escape + BOM + `;` + comma-decimal + `"` + CR/LF + Unicode + no `Totaal` + consistent locale; headers unchanged with legal boundary rows included.
11. **Reset** test every output field + chart + query (`k`,`e`,`d`,`r`,`s`,`w`,`wr`) + error + pending + spinner + wettelijke state/editor/rate disabled state.
12. Update README + AGENTS when commands/behavior changes. Keep docs claims limited to checks actually run; list unrun checks + remaining risks in implementation report.
13. **Privacy:** fictional test data only. Never commit real personal/financial schedules, query URLs, secrets, `.npmrc`, output, customer data. Real share URLs contain complete schedules. Private repo data must not enter AGENTS/README/tests/fixtures.
14. No query-derived value reaches `innerHTML`. No silent legal conclusion. Report checks run vs not run.

### Source verification notes

Verified without changing repo, using scratch outside repo + fictional data:

- original repo contained only `index.html`, `.github/workflows/deploy.yml`, `.github/workflows`; no package/test/README/AGENTS at baseline;
- original `parseFloat(...) || 0`, `innerHTML`, `Totaal`, kapitalisatie, canvas, reset, share/loading defects reproduced;
- original `31/02/2016` rolled to `02/03/2016`;
- original `totaal` reproduction `saldo=3060`, `totaal=3120`;
- original verified chart error `Canvas is already in use. Chart with ID '0' must be destroyed before the canvas with ID 'resultChart' can be reused.`;
- original kapitalisatie verified reproduction `saldo=3120`, `saldo=3242.4`, no internal consistency;
- real Chromium + Chart.js original chart test; Playwright `1.65.2`; Node `v26.14.0`.
- DaproWeb verified URL; no private data; outputs matching schedules listed above.
- DaproWeb shipped source verified formulas + validation + no kapitalisatie in this tool + no `Totaal`.
- DaproWeb verified **leap-year custom rate** + **legal-rate `366`** conditions separately; custom-rate parity stays verified on `365`, while wettelijke mode implements the documented legal-year `366`/`365` condition as a repo interpretation without a new DaproWeb parity claim.
- DaproWeb verified boundary **first-event `afbetaling`** in source/public calculator; this repo separately verifies payment-on-`initialDate` processing.
- DaproWeb verified payment-event `hoofdsom` / `toerekening` rendering differs from original normalization; `saldo` matches; DaproWeb chosen.

Implementation-extension verification notes (checked-in tests only; fictional data):

- Same-day extension verified by unit + browser tests: two rows on one date render two result rows without duplicate-date error; second action `days=0`; row order yields deterministic, different intermediate rows (`Schuld 120` then `Afbetaling -60` vs reverse) while respecting no silent reordering. This is explicitly **not** DaproWeb parity.
- Safe expression parser verified by unit + browser tests: accepted sums/precedence/parentheses/unary/exponents/comma decimals; invalid/div-by-zero/depth/length rejected; no `eval`/`Function`; inline preview via `textContent`; share canonicalizes expressions. No external parser dependency.
- Native date inputs verified by browser tests: ISO DOM values, `dd/mm/yyyy` in results/share/CSV, raw invalid shared dates remain visible validation errors via `data-rawDate`, manual edit clears passthrough; default/reset ISO values verified.
- Focus/prefill/Enter verified by browser tests: new row blank date + focused date input; rate prefilled from last visible rate/initial rate; legal mode disables rates/no prefill; Enter only on last enabled field of last row adds row; delete buttons remain focusable; no auto-negating positive payments.
- Wettelijke mode verified against its own documented contract/unit fixtures: 2016–2026 table + references/source metadata, overrides, boundaries only on rate/leap-length change, old-rate/old-denominator accrual vs new-rate display, leap 366 denominator only in legal mode, kapitalisatie composition, missing/invalid/negative rates, range 1900–2100, `kind`, CSV headers/boundary rows, strict `wr`, `w=1` without/with `wr`, round trip, reset. **Not** verified as legal advice or against official B.S. publications/control numbers; DaproWeb legal-rate parity is not newly claimed. The recorded source link is a secondary explanatory page (`elfri.be`), last checked 2026-12-26; the official FOD Financiën commercial late-payment page was not used as the civil annual rate source.
- Verified commands during this implementation: `npm run test:unit`, `npm run test:e2e`, `npm run build:css`, `npm run prepare:pages` (run locally; see final report for results).

## Disposition of remaining risks

1. **Kapitalisatie legal/financial semantics:** **retained explicitly unverified**, not silently claimed correct. Code tests verify internal consistency, not legal permission or authoritative matching. Closing requires official art. 5.207 BW + related law/case law; contractual or judicial trigger; effective date; accumulation vs periodic capitalization vs payment; periodicity; accumulated-interest eligibility; payment order; boundaries; rounding; independently authoritative worked examples; qualified Belgian legal/financial review. Update `calculateKapitalisatie`, `insertKapitalisatieBoundary`, rounding/payment logic + independently sourced tests only after that evidence. If it cannot be obtained, hide/disable or remove kapitalisatie, or retain a clearly experimental opt-in; don't invent rules. Current UI marks it experimental/unverified.
2. **Original kapitalisatie defects + no DaproWeb kapitalisatie:** original double counting + boundary defects are fixed internally with regression tests; current-period interest isn't added to `hoofdsom`, `Totaal` isn't used, period start is used, mid-period boundary insertion + no duplicate + `Saldo` identity are tested. External matching **remains pending**; tested DaproWeb has no kapitalisatie. Closing requires independently authoritative kapitalisatie output + source + boundary/payment/rounding conditions + golden vectors. No test compares current output to itself or pretends DaproWeb verified it.
3. **DaproWeb scope + stricter invalid input:** **closed as explicitly scoped intentional behavior**, not a valid-schedule mismatch. Verified matching applies to valid schedules with kapitalisatie off. Checked-in DaproWeb fixtures + verified shipped calculation are retained. Invalid rollover dates, malformed/non-finite numbers, positive payments, invalid kapitalisatie, chronology, incomplete nonblank rows, etc. are intentionally rejected per acceptance checklist; DaproWeb invalid-input discrepancies aren't reproduced. No validation is loosened.
4. **Removed `Totaal` + signed `Hoofdsom`/`Toerekening` + preserved `Saldo`:** **consumer migration + contract tests added**, no `Totaal`/`totaal`. Total outstanding is `Saldo = Hoofdsom + Toerekening`. Original `Totaal=Saldo+Interest` was known double counting; neither `Totaal=Saldo` alias nor `Totaal=Saldo+Interest` is emitted. Signed component output follows verified DaproWeb rather than original normalization; tested `Saldo` remains preserved. Consumers wanting only total read `Saldo`; consumers wanting period interest read `Interest`. Breaking consumers need migration tests; no unrequested alias.
5. **Payment on `initialDate` / same-day events vs standalone DaproWeb first event:** **intentional original-repo extension + verified separate DaproWeb boundary + regression tests**. Payment on start, extra `schuld` on start, payment + extra `schuld`, multiple events on start, and same-day later events are accepted in row order; payments can't precede start; dates cannot decrease. Same-day second actions have `days=0`, and row order is significant. Payment is applied before extra `schuld` according to the verified formula. Original payment-on-start/same-day schedules are extensions, not DaproWeb parity; standalone DaproWeb first-event `afbetaling` differs. No conversion recipe or optional DaproWeb compatibility mode is invented. Closing standalone matching requires verified output + conversion/compatibility requirement.
6. **Sensitive complete schedules in share URLs:** **accept + harden; residual privacy risk explicitly retained**. Safe rendering stops injection only. `referrer=no-referrer`, restrictive CSP, local runtime assets, no query echo/logging, explicit copy, reset clears query/history + share. But `d`,`r`,`s`,`e`,`k`,`w`,`wr` contain the complete sensitive schedule/rates; current `history.replaceState`, generated URL, address bar/history, clipboard, chat/server/referrer/analytics/screenshot logs can expose it. Stronger closure requires choosing explicit-only sharing, fragment-only, encrypted/private backend share, or disabling share URLs; backwards-compatible share keys mean safe rendering can't make shared data private.
7. **External Tailwind:** **fixed for offline runtime**. External `https://cdn.tailwindcss.com` removed. Pinned Tailwind `4.3.5` generated CSS is checked in at `vendor/tailwind.css`; app CSS + Chart.js + modules (`core.js`,`app.js`,`legal-rates.js`) are local. `npm run build:css` regenerates CSS; `npm run prepare:pages` copies `vendor/tailwind.css`, `src/app.css`, `src/legal-rates.js`, and other runtime assets to `_site`. Tests verify no cross-origin runtime requests, offline styling/calculation/share/CSV, generated asset packaging, no external `@import`/CSS `url`, no query-derived HTML. No external fonts are added. External documentation links don't affect offline app use.
8. **Wettelijke rate table/legal interpretation:** **retained explicitly unverified as legal/financial advice**. Default 2016–2026 rates, B.S. references, and source link are recorded as a documented interpretation from a secondary source checked 2026-12-26; full official B.S. control numbers and civil-rate applicability require independent verification, and future/unknown years must be entered explicitly. Yearly maintenance is required. Calculation uses documented rate-plan/boundary/leap-denominator rules with tests, not an automated legal determination; users must verify current law/rates.

## Limitations

- **Kapitalisatie legal/financial correctness is not independently confirmed.** The corrected model implements documented assumptions; source + conditions + exact periodicity + payment + rounding + legal boundary confirmation remains. Belgian anatocisme restrictions remain in force; checkbox doesn't imply legality.
- **No full calculation-ledger rework** beyond verified fixes; separate kapitalisatie branch isn't DaproWeb-verified; no hidden retroactive corrections.
- **Valid-schedule matching** with kapitalisatie off; kapitalisatie has no verified matching DaproWeb output in tested interface.
- **Wettelijke interesten** are a documented interpretation with an editable default table for 2016–2026 (civil annual rate from 1 January), recorded secondary source/B.S. references, and explicit unknown/missing-year errors; **not** independently legally/financially verified, no guarantee of official B.S. control numbers/current law, no automatic update, no fallback/carry-forward; not the semi-annual commercial late-payment rate or tax collection rate. Users must verify current rates/law and override per year. Taxes, costs, inflation, foreign currencies, payment categories, fees, attorney costs, penalties, VAT, and schedules with interest-on-interest nuances beyond the implemented model are out of scope.
- **Rate convention** custom percent per annum; `365`-day custom-rate year; actual `366` leap-day; per-period cent rounding; no change to rounding without authoritative vectors. Legal-rate `366` denominator mode is implemented only in wettelijke mode (period-start leap year), not custom-rate schedules.
- **Chronology** non-decreasing after `initialDate`; same-day events later are accepted in row order (original-repo extension; second action `days=0`, order matters) and events on `initialDate` are accepted; descending/out-of-order dates are rejected; no silent reordering. DaproWeb parity remains scoped to verified separate-day schedules; original shared URLs containing descending dates are rejected.
- **Blank rate** inherit; explicit `0`; blank `debt`,`payment`→`0`; blank complete rows skipped; invalid non-blank rejected; no silent `0`. Negative `schuld` rejected; positive `afbetaling` rejected; overpayment/credit behavior follows verified `saldo`, but legal overpayment treatment isn't separately confirmed.
- **Amount/rate precision** accepts finite numeric values; no comma+period mixed decimal; output `saldo`,`hoofdsom`,`toerekening`,`interest` rounded cents; CSV output two-decimal comma formatting; raw `lastResults` available in browser session.
- **Payment rendering** matching verified DaproWeb signed `toerekening` / `hoofdsom`; original verified clamping differs but `saldo` matches tested schedules. No silent alternative normalization.
- **Browser only**; no backend validation/server; no saved payments/accounts; no persistence except current form, rendered output, URL query, browser history, share URL, and downloaded CSV; no backup. Runtime app, Chart.js, Tailwind-generated CSS, and app CSS are local; no Google Fonts.
- **Shared URL data exposure**; no query-derived HTML injection protection doesn't equal data privacy; privacy hardening does not encrypt/anonymize full-schedule share URLs; no real personal/financial data in tests/docs.
- **Dates** strict `dd/mm/yyyy` in data/share/CSV/results, year `1000..9999` (wettelijke mode 1900–2100), actual calendar days; UI `type="date"` uses ISO DOM values with browser-dependent presentation/calendar picker; raw invalid shared dates persist via `data-rawDate`; no rolled-over dates; no time-of-day; no timezone interest convention; calendar-day arithmetic timezone-safe.
- **Number fields** strict finite numbers or safe simple sums with length/depth limits; no `eval`/`Function`; expressions canonicalized to values in share URLs; not an arbitrary formula/parser language; no comma+period mixed decimal.
- **Rendering** output generated safely; invalid output cleared; no `NaN`; no query-derived `innerHTML`; no claims of legal sanitization beyond rendering safety; legal boundary rows/legend and inline expression preview via safe DOM/text only.
- **Tests** no external test claims beyond checks actually run. No kapitalisatie legal test; no official B.S./legal-rate external verification test; no DaproWeb parity claim for same-day multi-action or wettelijke mode; no full GitHub Pages live deployment in local verification unless separately reported. No lint/typecheck command; no required app build (only optional stylesheet generation).
- **DaproWeb** external verification uses matching schedules + shipped source at verification time; checked-in fixtures protect regression. External site changes don't alter app until re-verified. No network call by app to DaproWeb at runtime.
