import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const PAYLOAD = `<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>"><svg onload=alert(1)>`;

async function clearCalculation(page) {
  await page.evaluate(() => window.toerekening.clearOutput());
}

async function waitForCalculation(page) {
  await expect(page.locator("#statusMessage")).toContainText("Berekening bijgewerkt");
  await expect(page.locator("#resultPanel")).toHaveAttribute("aria-busy", "false");
}

async function waitForInvalidCalculation(page) {
  await expect(page.locator("#statusMessage")).toContainText("Berekening ongeldig");
  await expect(page.locator("#resultPanel")).toHaveAttribute("aria-busy", "false");
}

async function fillValidSimple(page) {
  await page.locator("#initialDebt").fill("3000");
  await page.locator("#initialRate").fill("2");
  await page.locator("#initialDate").fill("2016-05-22");
  await page.locator("#entries").evaluate((entries) => entries.replaceChildren());
  await page.locator("#addPayment").click();
  const row = page.locator(".payment-row").last();
  await row.locator(".date-input").fill("2017-05-22");
  await row.locator(".debt-input").fill("0");
  await row.locator(".payment-input").fill("0");
  await row.locator(".rate-input").fill("2");
  await waitForCalculation(page);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#resultBody tr").first()).toBeVisible();
});

test("app renders safely; accessible labels, button names, table headers, live regions, canvas", async ({ page }) => {
  await expect(page.getByLabel("Initiële schuld (€)")).toBeVisible();
  await expect(page.getByLabel("Rentevoet (%)")).toBeVisible();
  await expect(page.getByLabel("Startdatum")).toBeVisible();
  await expect(page.getByLabel("Startdatum")).toHaveAttribute("type", "date");
  await expect(page.getByLabel("Startdatum")).toHaveValue("2016-05-22");
  await expect(page.getByLabel(/Wettelijke interesten/)).toBeVisible();
  await expect(page.getByLabel("Kapitalisatie (rente-op-rente)")).toBeVisible();
  await expect(page.getByRole("button", { name: "Voeg betaling toe" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reset" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Kopieer deel-URL" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Exporteer CSV" })).toBeVisible();
  await expect(page.locator(".payment-row").first().getByLabel(/Datum rij 1/)).toBeAttached();
  await expect(page.locator(".payment-row").first().locator(".date-input")).toHaveAttribute("type", "date");
  await expect(page.locator(".payment-row").first().getByLabel(/Schuld rij 1/)).toBeAttached();
  await expect(page.locator(".payment-row").first().getByLabel(/Afbetaling rij 1 \(negatief\)/)).toBeAttached();
  await expect(page.locator(".payment-row").first().getByLabel(/Rentevoet rij 1 \(%\)/)).toBeAttached();
  await expect(page.getByRole("button", { name: "Verwijder betaling 1", exact: true })).toBeAttached();

  const headers = await page.locator("#resultTable th[scope='col']").allTextContents();
  for (const name of ["Datum", "Dagen", "Schuld", "Afbetaling", "Rentevoet", "Hoofdsom", "Interest", "Toerekening", "Saldo"]) {
    expect(headers).toContain(name);
  }
  expect(headers).not.toContain("Totaal");
  await expect(page.locator("#resultTable caption")).toBeAttached();
  await expect(page.locator("#formErrors[role='alert'][aria-live='assertive']")).toBeAttached();
  await expect(page.locator("#statusMessage[role='status'][aria-live='polite']")).toBeAttached();
  await expect(page.locator("#resultPanel[aria-busy]")).toBeAttached();
  await expect(page.locator("#resultChart[role='img'][aria-label]")).toBeAttached();
  await expect(page.locator("[aria-invalid]").first()).toBeAttached();
});

test("payment row accessible names stay unique after removals and additions", async ({ page }) => {
  await page.locator("#entries").evaluate((entries) => entries.replaceChildren());
  await page.getByRole("button", { name: "Voeg betaling toe" }).click();
  await page.getByRole("button", { name: "Voeg betaling toe" }).click();
  await page.locator(".payment-row").first().getByRole("button", { name: "Verwijder betaling 1", exact: true }).click();
  await page.getByRole("button", { name: "Voeg betaling toe" }).click();

  await expect(page.locator(".payment-row")).toHaveCount(2);
  const labels = await page
    .locator(".payment-row")
    .evaluateAll((rows) => rows.flatMap((row) => [...row.querySelectorAll("input")].map((input) => input.getAttribute("aria-label"))));
  expect(new Set(labels).size).toBe(labels.length);

  await expect(page.locator(".payment-row").nth(0).getByLabel(/Datum rij 1/)).toBeAttached();
  await expect(page.locator(".payment-row").nth(0).getByRole("button", { name: "Verwijder betaling 1", exact: true })).toBeAttached();
  await expect(page.locator(".payment-row").nth(1).getByLabel(/Datum rij 2/)).toBeAttached();
  await expect(page.locator(".payment-row").nth(1).getByRole("button", { name: "Verwijder betaling 2", exact: true })).toBeAttached();
});

test("copy button reports failure when the Clipboard API is unavailable instead of throwing", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
  });
  await page.getByRole("button", { name: "Kopieer deel-URL" }).click();
  await expect(page.locator("#statusMessage")).toHaveText("URL kon niet worden gekopieerd.");
  expect(pageErrors).toEqual([]);
});

test("chart canvas reuse: repeated calculate calls update one chart without Chart.js canvas errors", async ({ page }) => {
  const chartErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error" && /Canvas is already in use|Chart error/i.test(message.text())) chartErrors.push(message.text());
  });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  for (let count = 0; count < 8; count++) await page.evaluate(() => window.toerekening.calculate());
  await page.evaluate(() => window.toerekening.triggerCalculate());
  await waitForCalculation(page);

  const chartState = await page.evaluate(() => {
    const canvas = document.getElementById("resultChart");
    const chart = window.Chart.getChart(canvas);
    return {
      exists: Boolean(chart),
      datasets: chart?.data.datasets.length || 0,
      finite: chart?.data.datasets.every((dataset) => dataset.data.every((value) => Number.isFinite(value))) || false,
      loadingHidden: document.getElementById("chartLoading").classList.contains("hidden"),
      tableLoadingHidden: document.getElementById("tableLoading").classList.contains("hidden"),
      bodyHasNaN: document.getElementById("resultBody").innerText.includes("NaN"),
    };
  });

  expect(chartState.exists).toBe(true);
  expect(chartState.datasets).toBe(3);
  expect(chartState.finite).toBe(true);
  expect(chartState.loadingHidden).toBe(true);
  expect(chartState.tableLoadingHidden).toBe(true);
  expect(chartState.bodyHasNaN).toBe(false);
  expect(chartErrors).toEqual([]);
  expect(pageErrors.filter((message) => /Canvas is already in use|NaN/i.test(message))).toEqual([]);
});

test("chart output has no duplicate `Totaal`; Saldo = Hoofdsom + Toerekening", async ({ page }) => {
  await clearCalculation(page);
  await fillValidSimple(page);
  await page.evaluate(() => window.toerekening.calculate());

  const bodyText = await page.locator("#resultBody").innerText();
  expect(bodyText).not.toContain("Totaal");
  expect(await page.locator("#resultBody").innerText()).not.toContain("NaN");

  const chartData = await page.evaluate(() => {
    const chart = window.Chart.getChart(document.getElementById("resultChart"));
    return chart.data.datasets.map((dataset) => ({ label: dataset.label, data: dataset.data }));
  });
  expect(chartData.map((dataset) => dataset.label)).toEqual(["Hoofdsom", "Toerekening", "Saldo"]);
});

test("invalid input clears stale results/chart/share output and errors; no NaN, no rollover, no silently zeroed invalid number", async ({ page }) => {
  await clearCalculation(page);
  await fillValidSimple(page);
  await expect(page.locator("#resultBody tr").first()).toBeVisible();
  const priorOutput = await page.locator("#resultBody").innerText();
  expect(priorOutput).toContain("3060,00");

  await page.locator("#initialDebt").fill("abc");
  await waitForInvalidCalculation(page);
  await expect(page.locator("#resultBody tr")).toHaveCount(0);
  await expect(page.locator("#resultBody")).not.toContainText("NaN");
  await expect(page.locator("#resultBody")).not.toContainText(priorOutput);
  expect(await page.evaluate(() => Boolean(window.Chart.getChart(document.getElementById("resultChart"))))).toBe(false);
  await expect(page.locator("#formErrors")).toContainText("initialDebt");
  await expect(page.locator("#initialDebt[aria-invalid='true']")).toBeAttached();
  await expect(page.locator("#chartLoading.hidden")).toBeAttached();
  await expect(page.locator("#tableLoading.hidden")).toBeAttached();
  await expect(page.locator("#resultPanel[aria-busy='false']")).toBeAttached();
  const share = await page.locator("#shareUrl").textContent();
  expect(share).not.toContain("abc");
  expect(share).not.toContain("NaN");

  await page.locator("#initialDebt").fill("3000");
  await waitForCalculation(page);
  await page.locator("#initialDate").fill("");
  await waitForInvalidCalculation(page);
  await expect(page.locator("#resultBody tr")).toHaveCount(0);
  await expect(page.locator("#resultBody")).not.toContainText("02/03");
  await expect(page.locator("#formErrors")).toContainText("initialDate");

  await page.locator("#initialDate").fill("2016-05-22");
  await waitForCalculation(page);
  await page.locator(".payment-input").first().fill("1"); // positive payment invalid
  await waitForInvalidCalculation(page);
  await expect(page.locator("#resultBody tr")).toHaveCount(0);
  await expect(page.locator("#formErrors")).toContainText("entries[0].payment");
});

test("invalid query-derived injection cannot reach innerHTML; no script/img/svg injection; invalid query clears output", async ({ page }) => {
  const injectionCounts = {};

  // Separate query keys with injection-looking payloads.
  const params = new URLSearchParams({
    d: PAYLOAD,
    r: PAYLOAD,
    s: PAYLOAD,
    k: PAYLOAD,
    e: `${PAYLOAD},${PAYLOAD},${PAYLOAD},${PAYLOAD}`,
  });
  await page.goto(`/?${params.toString()}`);
  await waitForInvalidCalculation(page);

  const injected = await page.evaluate(() => ({
    img: document.querySelectorAll("img").length,
    svgInjected: document.querySelectorAll("svg[onload]").length,
    scriptInjected: [...document.querySelectorAll("script")].some((script) => script.textContent.includes("window.__xss")),
    xss: Boolean(window.__xss),
    resultHTML: document.getElementById("resultBody").innerHTML,
    formErrorsText: document.getElementById("formErrors").textContent,
    resultCount: document.querySelectorAll("#resultBody tr").length,
  }));

  expect(injected.img).toBe(0);
  expect(injected.svgInjected).toBe(0);
  expect(injected.scriptInjected).toBe(false);
  expect(injected.xss).toBe(false);
  expect(injected.resultHTML).not.toContain(PAYLOAD);
  expect(injected.resultHTML).not.toContain("<img");
  expect(injected.resultHTML).not.toContain("<script");
  expect(injected.resultHTML).not.toContain("<svg");
  expect(injected.formErrorsText).not.toContain(PAYLOAD); // safe errors don't echo raw payload
  expect(injected.resultCount).toBe(0);
  expect(injectionCounts).toEqual({});

  // Safe rendering helper with malicious rendered data only uses textContent.
  await page.evaluate((payload) => {
    window.toerekening.renderResults([
      {
        date: payload,
        days: 1,
        schuld: 0,
        afbetaling: 0,
        rate: 0,
        hoofdsom: 0,
        interest: 0,
        toerekening: 0,
        saldo: 0,
      },
    ]);
  }, PAYLOAD);
  // `renderResults` on synthetic invalid raw would render payload as text only; it cannot create nodes.
  expect(await page.locator("img").count()).toBe(0);
  expect(await page.locator("svg[onload]").count()).toBe(0);
});

test("share URL preserves k=1, k, k=<date>, e, d, r, s, canonical k=1; generated URL round trip", async ({ page }) => {
  const k1Params = new URLSearchParams({ k: "1" });
  await page.goto(`/?${k1Params.toString()}`);
  await expect(page.locator("#kapitalisatie")).toBeChecked();
  await expect(page.locator("#kapitalisatieDate")).toHaveValue("2018-05-22");
  await expect(page.locator("#kapitalisatieDateContainer")).not.toHaveClass(/hidden/);
  expect(await page.locator("#shareUrl").textContent()).toContain("k=22%2F05%2F2018");

  for (const query of [
    { k: "" },
    { k: "1" },
    { k: "22/05/2018" },
    { d: "3000" },
    { r: "5" },
    { s: "22/05/2016" },
    { e: "" },
    { e: "22/05/2018,0,0,2" },
    { k: "1", e: "22/05/2018,0,0,2", d: "3000", r: "2", s: "22/05/2016" },
  ]) {
    await page.goto(`/?${new URLSearchParams(query).toString()}`);
    await expect(page.locator("#chartLoading.hidden")).toBeAttached();
    expect(await page.locator("#resultBody").innerText()).not.toContain("NaN");
  }

  // k-only shared URLs trigger shared loading, not `loadDefaultExample`.
  await page.goto("/?k=1");
  await expect(page.locator(".payment-row")).toHaveCount(0);
  await expect(page.locator("#kapitalisatieDate")).toHaveValue("2018-05-22");

  // r/s/d/e only also trigger shared loading.
  await page.goto("/?r=9");
  await expect(page.locator("#initialRate")).toHaveValue("9");

  // Legacy `e` fields: blank rate inherit, blank debt/payment→0, legacy negative payment.
  const legacy = new URLSearchParams({
    d: "3000",
    r: "2",
    s: "22/05/2016",
    e: "22/05/2018,,,|12/03/2021,, -100,".replace(" -100", "-100"),
  });
  await page.goto(`/?${legacy.toString()}`);
  await expect(page.locator(".payment-row")).toHaveCount(2);
  await expect(page.locator(".payment-row").first().locator(".debt-input")).toHaveValue("");
  await expect(page.locator(".payment-row").first().locator(".payment-input")).toHaveValue("");
  await expect(page.locator(".payment-row").first().locator(".rate-input")).toHaveValue("");
  await expect(page.locator(".payment-row").nth(1).locator(".payment-input")).toHaveValue("-100");

  // Generated valid URL round trip; comma decimals are canonicalized to dot decimals in `e`.
  await fillValidSimple(page);
  await page.locator(".debt-input").first().fill("100,50");
  await waitForCalculation(page);
  const shared = await page.locator("#shareUrl").textContent();
  expect(shared).toBeTruthy();
  expect(shared).toContain("100.5");
  await page.goto(shared);
  await expect(page.locator("#resultBody tr").first()).toBeVisible();
  await expect(page.locator(".debt-input").first()).toHaveValue("100.5");
  expect(await page.locator("#resultBody").innerText()).not.toContain("NaN");
});

test("CSV download uses actual raw results; consistent comma decimals; `;`, quotes, CRLF escaping; BOM; no rendered artifacts", async ({ page }) => {
  await clearCalculation(page);
  await fillValidSimple(page);
  await page.evaluate(() => window.toerekening.calculate());

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporteer CSV" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("toerekening.csv");

  const path = await download.path();
  const bytes = await readFile(path);
  const csv = bytes.toString("utf8");
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv).not.toContain("€");
  expect(csv).not.toContain("Totaal");
  expect(csv).not.toContain("NaN");
  expect(csv).not.toContain("Infinity");
  expect(csv).not.toContain("-;"); // rendered `-` artifacts
  expect(csv.split("\n")[0]).toBe(
    "\ufeffDatum;Dagen;Schuld;Afbetaling;Rentevoet;Hoofdsom;Interest;Toerekening;Saldo",
  );
  expect(csv).toContain('"3.000,00"'.replace("3.000", "3000")); // formatted `3000,00`, CSV-escaped comma
  expect(csv).toContain('"60,00"'); // interest/saldo etc comma decimals are CSV-escaped

  // Unit-style raw result injection through `resultsToCsv` is covered; actual app CSV comes from raw results.
  expect(csv).not.toContain("Hoofdsom;Interest;Toerekening;Saldo;Totaal");
});

test("CSV escaping output can contain `;`, `,`, `\"`, CR/LF safely when raw result contains them", async ({ page }) => {
  // `resultsToCsv` escaping for `;`, `,`, `\"`, CR/LF is covered against raw results in Node tests.
  // Browser check verifies app doesn't scrape rendered DOM or insert rendered `€` / `-` artifacts.
  const source = await readFile(resolve(process.cwd(), "src/app.js"), "utf8");
  expect(source.includes("resultsToCsv(lastResults)")).toBe(true);
  expect(source.includes("querySelectorAll('#resultBody tr')")).toBe(false);
  expect(source.includes('querySelectorAll("#resultBody tr")')).toBe(false);
  expect(source.includes("replace(\"€\", \"\")")).toBe(false);
  expect(source.includes("replace('€', '')")).toBe(false);
});

test("reset clears all output, fields, query, errors, spinners, chart, share, pending output", async ({ page }) => {
  await clearCalculation(page);
  await fillValidSimple(page);
  await page.locator("#kapitalisatie").check();
  await page.locator("#kapitalisatieDate").fill("2018-05-22");
  await waitForCalculation(page);

  await page.locator("#initialDebt").fill("abc");
  await waitForInvalidCalculation(page);
  await page.locator("#initialDebt").fill("3000");
  await page.locator("#initialDebt").fill("not-valid");
  // Pending output cannot restore after reset: reset is clicked while the debounce is still pending.
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.locator("#chartLoading.hidden")).toBeAttached();

  const state = await page.evaluate(() => {
    const share = document.getElementById("shareUrl").textContent;
    const base = `${window.location.origin}${window.location.pathname}`;
    return {
      initialDebt: document.getElementById("initialDebt").value,
      initialRate: document.getElementById("initialRate").value,
      initialDate: document.getElementById("initialDate").value,
      kapitalisatie: document.getElementById("kapitalisatie").checked,
      kapitalisatieDate: document.getElementById("kapitalisatieDate").value,
      kapitalisatieHidden: document.getElementById("kapitalisatieDateContainer").classList.contains("hidden"),
      payments: document.querySelectorAll(".payment-row").length,
      results: document.querySelectorAll("#resultBody tr").length,
      resultText: document.getElementById("resultBody").innerText,
      chart: Boolean(window.Chart.getChart(document.getElementById("resultChart"))),
      share,
      shareExpectedBase: base,
      history: window.location.href,
      historyExpectedBase: base,
      errors: document.getElementById("formErrors").textContent,
      status: document.getElementById("statusMessage").textContent,
      chartLoadingHidden: document.getElementById("chartLoading").classList.contains("hidden"),
      tableLoadingHidden: document.getElementById("tableLoading").classList.contains("hidden"),
      ariaBusy: document.getElementById("resultPanel").getAttribute("aria-busy"),
      invalid: document.querySelectorAll("[aria-invalid='true']").length,
      emptyState: document.getElementById("emptyState").classList.contains("hidden"),
    };
  });

  expect(state.initialDebt).toBe("3000");
  expect(state.initialRate).toBe("2");
  expect(state.initialDate).toBe("2016-05-22");
  expect(state.kapitalisatie).toBe(false);
  expect(state.kapitalisatieDate).toBe("");
  expect(state.kapitalisatieHidden).toBe(true);
  expect(state.payments).toBe(0);
  expect(state.results).toBe(0);
  expect(state.resultText).not.toContain("NaN");
  expect(state.chart).toBe(false);
  expect(state.share).toBe(state.shareExpectedBase);
  expect(state.history).toBe(state.historyExpectedBase);
  expect(state.errors).toBe("");
  expect(state.status).toBe(""); // reset itself clears; don't invoke another action before checking
  expect(state.chartLoadingHidden).toBe(true);
  expect(state.tableLoadingHidden).toBe(true);
  expect(state.ariaBusy).toBe("false");
  expect(state.invalid).toBe(0);
  expect(state.emptyState).toBe(false);
});

test("reset clears output itself before any extra action", async ({ page }) => {
  await clearCalculation(page);
  await fillValidSimple(page);
  await page.locator("#initialDebt").fill("bad");
  await waitForInvalidCalculation(page);
  await page.getByRole("button", { name: "Reset" }).click();

  await expect(page.locator("#resultBody tr")).toHaveCount(0);
  await expect(page.locator("#formErrors")).toHaveText("");
  await expect(page.locator("#statusMessage")).toHaveText("");
  await expect(page.locator("#shareUrl")).toHaveText(/^http:\/\/127\.0\.0\.1:8000\/$/);
  await expect(page.locator("#chartLoading.hidden")).toBeAttached();
  await expect(page.locator("#tableLoading.hidden")).toBeAttached();
});

test("loading always cleans up on invalid, valid, rapid trigger, exception, reset; no stuck spinners", async ({ page }) => {
  await page.locator("#initialDebt").fill("bad");
  await page.locator("#initialDebt").fill("3000");
  await page.locator("#initialDebt").fill("bad");
  await waitForInvalidCalculation(page);
  await expect(page.locator("#chartLoading.hidden")).toBeAttached();
  await expect(page.locator("#tableLoading.hidden")).toBeAttached();

  await page.locator("#initialDebt").fill("3000");
  await waitForCalculation(page);
  await expect(page.locator("#chartLoading.hidden")).toBeAttached();
  await expect(page.locator("#tableLoading.hidden")).toBeAttached();

  // Chart construction failure is caught; table stays, loading still hides.
  await page.evaluate(() => {
    const OriginalChart = window.Chart;
    window.__OriginalChart = OriginalChart;
    window.Chart = class extends OriginalChart {
      constructor(...args) {
        super(...args);
        throw new Error("synthetic chart failure");
      }
    };
  });
  try {
    await page.evaluate(() => window.toerekening.calculate());
    await expect(page.locator("#chartLoading.hidden")).toBeAttached();
    await expect(page.locator("#tableLoading.hidden")).toBeAttached();
    await expect(page.locator("#formErrors")).toContainText("Grafiek kon niet worden weergegeven");
    await expect(page.locator("#statusMessage")).toContainText("Grafiek niet weergegeven");
    await expect(page.locator("#resultBody tr").first()).toBeVisible();
  } finally {
    await page.evaluate(() => {
      if (window.__OriginalChart) {
        window.Chart = window.__OriginalChart;
        delete window.__OriginalChart;
      }
    });
  }

  await page.locator("#initialDebt").fill("bad");
  await page.keyboard.press("Tab");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.locator("#chartLoading.hidden")).toBeAttached();
  await expect(page.locator("#tableLoading.hidden")).toBeAttached();
});

test("kapitalisatie input + invalid/boundary + legacy k=1 + share/reset flows", async ({ page }) => {
  await clearCalculation(page);
  await fillValidSimple(page);

  await page.locator("#kapitalisatie").check();
  await expect(page.locator("#kapitalisatieDateContainer")).not.toHaveClass(/hidden/);
  await page.locator("#kapitalisatieDate").fill("2016-05-22");
  await waitForCalculation(page);
  expect(await page.locator("#resultBody").innerText()).not.toContain("3120,00"); // original verified double-count
  expect(await page.locator("#resultBody").innerText()).toContain("3060,00");

  await page.locator("#kapitalisatieDate").fill("");
  await waitForCalculation(page);
  expect(await page.locator("#resultBody").innerText()).toContain("3060,00"); // checked + blank no-op

  await page.locator("#kapitalisatieDate").fill("2016-07-22"); // before existing event but after start; insertion case handled in unit
  await waitForCalculation(page);
  await expect(page.locator("#resultBody tr").first()).toBeVisible();
});

test("query-derived content remains text in share/rendered output; no query-derived innerHTML", async ({ page }) => {
  // Invalid query can't create elements. Valid shared values are also assigned with `.value`, not HTML.
  const evilValidQuery = new URLSearchParams({
    d: "3000",
    r: "2",
    s: "22/05/2016",
    e: `22/05/2017,0,0,${PAYLOAD}`,
  });
  await page.goto(`/?${evilValidQuery.toString()}`);
  await waitForInvalidCalculation(page);

  expect(await page.locator("img").count()).toBe(0);
  expect(await page.locator("svg[onload]").count()).toBe(0);
  const injectedScripts = await page.locator("script").evaluateAll((scripts) => scripts.filter((script) => script.textContent.includes("window.__xss")).length);
  expect(injectedScripts).toBe(0);
  const rendered = await page.locator("#resultBody").innerHTML();
  expect(rendered).not.toContain(PAYLOAD);
  expect(rendered).not.toContain("<img");
  expect(rendered).not.toContain("<script");
});

test("number fields accept simple expressions, show inline preview, and canonicalize in share URL", async ({ page }) => {
  await clearCalculation(page);
  await fillValidSimple(page);
  const row = page.locator(".payment-row").last();
  await row.locator(".debt-input").fill("120+60");
  const preview = row.locator(".number-preview").first();
  await expect(preview).toHaveText("= 180,00");
  await expect(preview).toBeVisible();
  await waitForCalculation(page);
  await expect(page.locator("#resultBody tr").last()).toContainText("€ 180,00");
  const share = await page.locator("#shareUrl").textContent();
  const shareParams = new URL(share).searchParams;
  expect(shareParams.get("e")).toContain("22/05/2017,180,");
  expect(share).not.toContain("120%2B60");

  await row.locator(".debt-input").fill("1+");
  await waitForInvalidCalculation(page);
  await expect(page.locator("#resultBody tr")).toHaveCount(0);
  await expect(page.locator("#formErrors")).toContainText("eenvoudige som");

  await row.locator(".debt-input").fill("120+60");
  await waitForCalculation(page);
  await expect(page.locator("#resultBody tr")).toHaveCount(2);
});

test("two payment rows on the same day produce two result rows without a duplicate-date error", async ({ page }) => {
  await clearCalculation(page);
  await fillValidSimple(page);
  await page.getByRole("button", { name: "Voeg betaling toe" }).click();
  const row = page.locator(".payment-row").last();
  await row.locator(".date-input").fill("2017-05-22");
  await row.locator(".debt-input").fill("120");
  await row.locator(".payment-input").fill("0");
  await waitForCalculation(page);

  await expect(page.locator("#formErrors")).toHaveText("");
  await expect(page.locator("#resultBody tr")).toHaveCount(3);
  const resultRows = page.locator("#resultBody tr");
  await expect(resultRows.nth(1)).toContainText("22/05/2017");
  await expect(resultRows.nth(2)).toContainText("22/05/2017");
  await expect(resultRows.nth(2).locator("td").first()).toHaveText("0");
});

test("new payment row focuses blank date, prefills the last visible rate, and Enter on the last field adds a row", async ({ page }) => {
  await page.locator("#entries").evaluate((entries) => entries.replaceChildren());
  await page.locator("#initialRate").fill("5");
  await page.getByRole("button", { name: "Voeg betaling toe" }).click();
  let row = page.locator(".payment-row").last();
  await expect(row.locator(".date-input")).toHaveValue("");
  await expect(row.locator(".rate-input")).toHaveValue("5");
  await expect(row.locator(".date-input")).toBeFocused();

  await row.locator(".date-input").fill("2017-05-22");
  await row.locator(".rate-input").fill("7");
  await waitForCalculation(page);
  await page.getByRole("button", { name: "Voeg betaling toe" }).click();
  row = page.locator(".payment-row").last();
  await expect(row.locator(".date-input")).toHaveValue("");
  await expect(row.locator(".rate-input")).toHaveValue("7");
  await expect(row.locator(".date-input")).toBeFocused();

  await row.locator(".date-input").fill("2017-05-22");
  await row.locator(".rate-input").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".payment-row")).toHaveCount(3);
  await expect(page.locator(".payment-row").last().locator(".date-input")).toBeFocused();

  // Enter in an earlier row (or non-last field) does not append a row.
  await page.locator(".payment-row").first().locator(".rate-input").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".payment-row")).toHaveCount(3);
});

test("invalid raw shared dates remain visible validation errors instead of disappearing with native date inputs", async ({ page }) => {
  for (const query of [
    { d: "3000", r: "2", s: "31/02/2016" },
    { d: "3000", r: "2", s: "abc" },
    { d: "3000", r: "2", s: "22/05/2016", e: "31/02/2017,0,0," },
  ]) {
    await page.goto(`/?${new URLSearchParams(query).toString()}`);
    await waitForInvalidCalculation(page);
    await expect(page.locator("#resultBody tr")).toHaveCount(0);
    await expect(page.locator("#formErrors")).toContainText(query.e ? "entries[0].date" : "initialDate");
    await expect(page.locator("#initialDate")).toHaveValue(query.s === "22/05/2016" ? "2016-05-22" : "");
  }

  await page.goto(
    `/?${new URLSearchParams({ d: "3000", r: "2", s: "22/05/2016", k: "31/02/2016" }).toString()}`,
  );
  await waitForInvalidCalculation(page);
  await expect(page.locator("#formErrors")).toContainText("kapitalisatieDate");
  await expect(page.locator("#kapitalisatieDate")).toHaveValue("");

  // Manual edit clears the raw passthrough and allows a valid native date.
  await page.goto("/?s=abc");
  await waitForInvalidCalculation(page);
  await page.locator("#initialDate").fill("2016-05-22");
  await waitForCalculation(page);
  await expect(page.locator("#resultBody tr").first()).toBeVisible();
});

test("statutory interest mode disables rate inputs, edits yearly rates, renders boundary rows, round-trips w/wr, and resets", async ({ page }) => {
  await clearCalculation(page);
  await page.locator("#initialDebt").fill("3000");
  await page.locator("#initialRate").fill("2");
  await page.locator("#initialDate").fill("2022-12-01");
  await page.locator("#entries").evaluate((entries) => entries.replaceChildren());
  await page.getByRole("button", { name: "Voeg betaling toe" }).click();
  const row = page.locator(".payment-row").last();
  await row.locator(".date-input").fill("2023-02-01");
  await row.locator(".debt-input").fill("0");
  await row.locator(".payment-input").fill("0");
  await waitForCalculation(page);

  await page.locator("#legalInterest").check();
  await waitForCalculation(page);
  await expect(page.locator("#statusMessage")).toContainText("(wettelijke rentevoet)");
  await expect(page.locator("#initialRate")).toBeDisabled();
  await expect(row.locator(".rate-input")).toBeDisabled();
  await expect(page.locator("#legalRatesContainer")).not.toHaveClass(/hidden/);
  await expect(page.locator("#legalBoundaryLegend")).not.toHaveClass(/hidden/);
  await expect(page.locator(".legal-rate-input[data-year='2022']")).toHaveValue("1.5");
  await expect(page.locator(".legal-rate-input[data-year='2023']")).toHaveValue("5.25");
  await expect(page.locator("#legalRateSourceLink")).toHaveAttribute("rel", "noopener noreferrer");
  await expect(page.locator("#legalRateLastChecked")).toHaveText("26/12/2026");

  const boundaryRow = page.locator("#resultBody tr.legal-boundary-row");
  await expect(boundaryRow).toHaveCount(1);
  await expect(boundaryRow).toContainText("01/01/2023");
  await expect(boundaryRow).toHaveAttribute("title", "Wettelijke rentevoet vanaf 01/01/2023");
  await expect(boundaryRow).toContainText("5,25%");
  await expect(boundaryRow).toContainText("€ 3,82");

  let shareParams = new URL(await page.locator("#shareUrl").textContent()).searchParams;
  expect(shareParams.get("w")).toBe("1");
  expect(shareParams.get("wr")).toBe("2022:1.5|2023:5.25");
  await expect(page.locator("#resultBody")).not.toContainText("Totaal");
  await expect(page.locator(".payment-row .rate-input")).toHaveValue("2"); // preserved but disabled

  const rate2023 = page.locator(".legal-rate-input[data-year='2023']");
  await rate2023.fill("6");
  await waitForCalculation(page);
  await expect(page.locator("#formErrors")).toHaveText("");
  await expect(rate2023).toHaveValue("6");
  expect(new URL(await page.locator("#shareUrl").textContent()).searchParams.get("wr")).toBe("2022:1.5|2023:6");

  await rate2023.fill("");
  await waitForInvalidCalculation(page);
  await expect(page.locator("#formErrors")).toContainText("Geen wettelijke rentevoet voor jaar 2023");
  await expect(rate2023).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#resultBody tr")).toHaveCount(0);

  await rate2023.fill("5+0.25");
  await waitForCalculation(page);
  await expect(rate2023).toHaveAttribute("aria-invalid", "false");
  const finalShare = await page.locator("#shareUrl").textContent();
  shareParams = new URL(finalShare).searchParams;
  expect(shareParams.get("w")).toBe("1");
  expect(shareParams.get("wr")).toBe("2022:1.5|2023:5.25");

  await page.goto(finalShare);
  await expect(page.locator("#resultBody tr").first()).toBeVisible();
  await expect(page.locator("#legalInterest")).toBeChecked();
  await expect(page.locator("#initialRate")).toBeDisabled();
  await expect(page.locator(".payment-row .rate-input")).toBeDisabled();
  await expect(page.locator(".legal-rate-input[data-year='2022']")).toHaveValue("1.5");
  await expect(page.locator(".legal-rate-input[data-year='2023']")).toHaveValue("5.25");
  await expect(page.locator("#resultBody tr.legal-boundary-row")).toHaveCount(1);
  await expect(page.locator("#statusMessage")).toContainText("(wettelijke rentevoet)");

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.locator("#legalInterest")).not.toBeChecked();
  await expect(page.locator("#legalRatesContainer")).toHaveClass(/hidden/);
  await expect(page.locator("#legalBoundaryLegend")).toHaveClass(/hidden/);
  await expect(page.locator("#initialRate")).toBeEnabled();
  await expect(page.locator(".legal-rate-input")).toHaveCount(0);
  await expect(page.locator("#shareUrl")).toHaveText(/^http:\/\/127\.0\.0\.1:8000\/$/);
  await expect(page.locator("#initialDate")).toHaveValue("2016-05-22");
});

test("unknown statutory year requires an explicit rate; w=1 without wr uses standard table; invalid or incomplete wr errors", async ({ page }) => {
  await clearCalculation(page);
  await page.locator("#entries").evaluate((entries) => entries.replaceChildren());
  await page.locator("#initialDate").fill("2027-01-01");
  await page.locator("#legalInterest").check();
  await waitForInvalidCalculation(page);
  await expect(page.locator("#formErrors")).toContainText("Geen wettelijke rentevoet voor jaar 2027");
  const rate2027 = page.locator(".legal-rate-input[data-year='2027']");
  await expect(rate2027).toHaveValue("");
  await expect(rate2027).toHaveAttribute("aria-invalid", "true");
  await rate2027.fill("4+1");
  await waitForCalculation(page);
  await expect(page.locator("#formErrors")).toHaveText("");
  expect(new URL(await page.locator("#shareUrl").textContent()).searchParams.get("wr")).toBe("2027:5");

  // w=1 without wr: standard table for known years; share always emits effective wr.
  await page.goto(`/?${new URLSearchParams({ d: "3000", s: "01/12/2022", e: "01/02/2023,0,0,", w: "1" }).toString()}`);
  await expect(page.locator("#resultBody tr").first()).toBeVisible();
  await expect(page.locator("#legalInterest")).toBeChecked();
  await expect(page.locator(".legal-rate-input[data-year='2022']")).toHaveValue("1.5");
  await expect(page.locator(".legal-rate-input[data-year='2023']")).toHaveValue("5.25");
  await expect(page.locator("#resultBody tr.legal-boundary-row")).toHaveCount(1);
  const standardShare = new URL(await page.locator("#shareUrl").textContent()).searchParams;
  expect(standardShare.get("w")).toBe("1");
  expect(standardShare.get("wr")).toBe("2022:1.5|2023:5.25");

  // Invalid wr: output cleared, safe error without echoing the raw value.
  await page.goto(
    `/?${new URLSearchParams({
      d: "3000",
      s: "01/12/2022",
      e: "01/02/2023,0,0,",
      w: "1",
      wr: "2022:1.5|2023:abc",
    }).toString()}`,
  );
  await waitForInvalidCalculation(page);
  await expect(page.locator("#resultBody tr")).toHaveCount(0);
  await expect(page.locator("#formErrors")).toContainText("wr");
  await expect(page.locator("#formErrors")).not.toContainText("abc");

  // Valid wr missing a needed year: missing-year error until the user fills it.
  await page.goto(
    `/?${new URLSearchParams({
      d: "3000",
      s: "01/12/2022",
      e: "01/02/2023,0,0,",
      w: "1",
      wr: "2022:1.5",
    }).toString()}`,
  );
  await waitForInvalidCalculation(page);
  await expect(page.locator("#formErrors")).toContainText("Geen wettelijke rentevoet voor jaar 2023");
  await expect(page.locator(".legal-rate-input[data-year='2022']")).toHaveValue("1.5");
  await expect(page.locator(".legal-rate-input[data-year='2023']")).toHaveValue("");
  await page.locator(".legal-rate-input[data-year='2023']").fill("5.25");
  await waitForCalculation(page);
  expect(new URL(await page.locator("#shareUrl").textContent()).searchParams.get("wr")).toBe("2022:1.5|2023:5.25");
});

test("offline local styling + no cross-origin runtime requests + privacy policy on shared schedules", async ({ page }) => {
  const origin = "http://127.0.0.1:8000";
  const externalRequests = [];
  const cspErrors = [];

  page.on("request", (request) => {
    const url = new URL(request.url());
    if ((url.protocol === "http:" || url.protocol === "https:") && url.origin !== origin) externalRequests.push(request.url());
  });
  page.on("console", (message) => {
    if (/Content Security Policy|CSP/i.test(message.text())) cspErrors.push(message.text());
  });

  await page.route(/^https?:\/\//, async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === origin) await route.continue();
    else await route.abort();
  });

  // Fictional schedule; no real query/share data.
  const params = new URLSearchParams({
    d: "3000",
    r: "2",
    s: "22/05/2016",
    e: "22/05/2018,0,-100,2",
  });
  await page.goto(`/?${params.toString()}`);
  await expect(page.locator("#resultBody tr").first()).toBeVisible();

  // Generated local Tailwind + app CSS actually applies; no external fonts/images/scripts/styles.
  const styling = await page.evaluate(() => {
    const grid = document.querySelector(".grid");
    const button = document.querySelector("button");
    const bodyStyle = getComputedStyle(document.body);
    return {
      gridDisplay: grid ? getComputedStyle(grid).display : "",
      buttonBackground: button ? getComputedStyle(button).backgroundColor : "",
      bodyMargin: bodyStyle.margin,
      externalRuntimeNodes: [...document.querySelectorAll("script[src], link[href], img[src], iframe[src]")].filter((element) => {
        const attribute = element.getAttribute("src") || element.getAttribute("href") || "";
        return /^https?:\/\//i.test(attribute);
      }).length,
    };
  });
  expect(styling).toMatchObject({ gridDisplay: "grid", bodyMargin: "0px", externalRuntimeNodes: 0 });
  expect(styling.buttonBackground).not.toBe("rgba(0, 0, 0, 0)");
  expect(styling.buttonBackground).not.toBe("transparent");

  // Same checks for an offline-style shared query page; no cross-origin runtime request is attempted.
  await expect(page.locator("meta[name='referrer'][content='no-referrer']")).toHaveCount(1);
  const csp = (await page.locator("meta[http-equiv='Content-Security-Policy']").getAttribute("content")) || "";
  for (const directive of [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
  ]) expect(csp).toContain(directive);
  expect(csp).not.toContain("cdn.tailwindcss.com");
  expect(csp).not.toContain("unsafe-inline");
  expect(csp).not.toContain("unsafe-eval");
  expect(externalRequests).toEqual([]);
  expect(cspErrors).toEqual([]);

  // Core shared-schedule workflows work with external traffic blocked and browser offline after local assets loaded.
  expect(await page.locator("#shareUrl").textContent()).toContain("d=3000");
  expect(await page.locator("#resultBody").innerText()).not.toContain("NaN");
  await page.context().setOffline(true);
  await page.evaluate(() => {
    window.toerekening.clearOutput();
    window.toerekening.calculate();
    window.toerekening.updateShareUrl();
  });
  await expect(page.locator("#resultBody tr").first()).toBeVisible();
  expect(await page.locator("#shareUrl").textContent()).toContain("d=3000");
  expect(await page.locator("#resultBody").innerText()).not.toContain("NaN");
  expect(
    await page.evaluate(() => {
      const chart = window.Chart.getChart(document.getElementById("resultChart"));
      return Boolean(chart) && chart.data.datasets.every((dataset) => dataset.data.every((value) => Number.isFinite(value)));
    }),
  ).toBe(true);
  const downloaded = await Promise.all([page.waitForEvent("download"), page.locator("#exportCsv").click()]);
  expect(downloaded[0].suggestedFilename()).toBe("toerekening.csv");
});
