import {
  CSV_HEADERS,
  SHARE_QUERY_KEYS,
  buildShareUrl,
  calculateSchedule,
  evaluateNumericExpression,
  formatCsvNumber,
  formatDateComponents,
  formatEuro,
  kapitalisatieDateFromQuery,
  parseDateDdMmYyyy,
  parseDateIso,
  parseLegalRatesParam,
  parseShareEntries,
  resultsToCsv,
  round2,
  toIsoDate,
} from "./core.js";
import { LEGAL_RATE_SOURCE, legalRateForYear } from "./legal-rates.js";

let debounceTimer = null;
let isCalculating = false;
let chartInstance = null;
let lastResults = [];
let calculationVersion = 0;
let legalRateOverrides = new Map();
let legalRatesExactFromUrl = false;
let legalRatesParamInvalid = false;
let renderedLegalYearsKey = null;

const PLAIN_NUMBER_DOT_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const PLAIN_NUMBER_COMMA_RE = /^[+-]?(?:\d+(?:,\d*)?|,\d+)$/;

function byId(id) {
  return document.getElementById(id);
}

function safeString(value) {
  return value === null || value === undefined ? "" : String(value);
}

function setDateInput(input, ddmmjjjj) {
  if (!input) return;
  const raw = safeString(ddmmjjjj);
  const parsed = parseDateDdMmYyyy(raw);
  if (parsed) {
    input.value = toIsoDate(parsed);
    input.dataset.rawDate = "";
  } else {
    input.value = "";
    input.dataset.rawDate = raw;
  }
}

function readDateInput(input) {
  if (!input) return "";
  const iso = parseDateIso(input.value);
  if (iso) return formatDateComponents(iso);
  return input.dataset.rawDate ?? "";
}

function clearRawDateOnManualEdit(input) {
  if (input) input.dataset.rawDate = "";
}

function createPreviewElement() {
  const preview = document.createElement("span");
  preview.className = "number-preview text-xs text-gray-500 hidden";
  preview.setAttribute("aria-live", "off");
  return preview;
}

function updateNumberPreview(input) {
  if (!input) return;
  const preview = input.nextElementSibling;
  if (!preview || !preview.classList?.contains("number-preview")) return;
  const raw = safeString(input.value).trim();
  if (raw === "" || PLAIN_NUMBER_DOT_RE.test(raw) || PLAIN_NUMBER_COMMA_RE.test(raw)) {
    preview.textContent = "";
    preview.classList.add("hidden");
    return;
  }
  const value = evaluateNumericExpression(raw);
  if (value === null) {
    preview.textContent = "";
    preview.classList.add("hidden");
    return;
  }
  preview.textContent = `= ${formatCsvNumber(value)}`;
  preview.classList.remove("hidden");
}

function isLegalModeOn() {
  return Boolean(byId("legalInterest")?.checked);
}

function toggleRateDisabledVisual(input, disabled) {
  if (!input) return;
  input.disabled = disabled;
  input.classList.toggle("bg-gray-100", disabled);
  input.classList.toggle("opacity-50", disabled);
  input.classList.toggle("cursor-not-allowed", disabled);
}

function applySingleRateInputState(input) {
  if (!input) return;
  toggleRateDisabledVisual(input, isLegalModeOn());
}

function syncRateInputStates() {
  const disabled = isLegalModeOn();
  toggleRateDisabledVisual(byId("initialRate"), disabled);
  document.querySelectorAll(".rate-input").forEach((input) => toggleRateDisabledVisual(input, disabled));
}

function getNeededLegalYears() {
  const startComponents = parseDateDdMmYyyy(readDateInput(byId("initialDate")));
  if (!startComponents || startComponents.year < 1900 || startComponents.year > 2100) return [];
  const startYear = startComponents.year;
  let endYear = startYear;
  const rows = document.querySelectorAll("#entries .payment-row");
  rows.forEach((row) => {
    const components = parseDateDdMmYyyy(readDateInput(row.querySelector(".date-input")));
    if (components && components.year >= 1900 && components.year <= 2100) {
      endYear = Math.max(endYear, components.year);
    }
  });
  const years = [];
  for (let year = startYear; year <= endYear; year += 1) years.push(year);
  return years;
}

function getLegalRateInputValue(year) {
  const key = String(year);
  if (legalRateOverrides.has(key)) return legalRateOverrides.get(key);
  if (legalRatesExactFromUrl) return "";
  const defaultRate = legalRateForYear(year);
  return defaultRate === null ? "" : String(defaultRate);
}

function renderLegalRatesEditor(force = false) {
  const rowsContainer = byId("legalRatesRows");
  const emptyMessage = byId("legalRatesEmpty");
  if (!rowsContainer) return;
  const years = isLegalModeOn() ? getNeededLegalYears() : [];
  const key = years.join(",");
  if (!force && key === renderedLegalYearsKey) return;
  renderedLegalYearsKey = key;
  rowsContainer.replaceChildren();

  if (years.length === 0) {
    if (emptyMessage) {
      emptyMessage.textContent = isLegalModeOn()
        ? "Vul een geldige startdatum in (jaar 1900–2100) om de wettelijke rentevoeten per jaar te tonen."
        : "";
      emptyMessage.classList.toggle("hidden", !isLegalModeOn());
    }
    return;
  }
  if (emptyMessage) {
    emptyMessage.textContent = "";
    emptyMessage.classList.add("hidden");
  }

  for (const year of years) {
    const field = document.createElement("div");
    field.className = "flex flex-col gap-1";

    const label = document.createElement("label");
    label.className = "text-xs font-medium text-gray-600";
    label.textContent = String(year);
    label.htmlFor = `legalRate-${year}`;

    const input = document.createElement("input");
    input.type = "text";
    input.id = `legalRate-${year}`;
    input.className =
      "legal-rate-input w-full px-2 py-1 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500";
    input.inputMode = "decimal";
    input.autocomplete = "off";
    input.value = getLegalRateInputValue(year);
    input.dataset.year = String(year);
    input.setAttribute("aria-label", `Wettelijke rentevoet ${year} (%)`);
    input.setAttribute("aria-invalid", "false");
    input.setAttribute("aria-describedby", "formErrors");

    input.addEventListener("input", () => {
      legalRateOverrides.set(String(year), input.value);
      legalRatesParamInvalid = false;
      updateNumberPreview(input);
      triggerCalculate();
    });

    const preview = createPreviewElement();
    field.append(label, input, preview);
    rowsContainer.append(field);
    updateNumberPreview(input);
  }
}

function resetLegalState(clearEditor = true) {
  const checkbox = byId("legalInterest");
  if (checkbox) checkbox.checked = false;
  legalRateOverrides = new Map();
  legalRatesExactFromUrl = false;
  legalRatesParamInvalid = false;
  renderedLegalYearsKey = null;
  if (clearEditor) {
    byId("legalRatesRows")?.replaceChildren();
    const emptyMessage = byId("legalRatesEmpty");
    if (emptyMessage) {
      emptyMessage.textContent = "";
      emptyMessage.classList.add("hidden");
    }
  }
}

function syncLegalInterestUi() {
  const on = isLegalModeOn();
  syncRateInputStates();
  const container = byId("legalRatesContainer");
  if (container) container.classList.toggle("hidden", !on);
  const legend = byId("legalBoundaryLegend");
  if (legend) legend.classList.toggle("hidden", !on);
  const sourceLink = byId("legalRateSourceLink");
  if (sourceLink) {
    sourceLink.href = LEGAL_RATE_SOURCE.url;
    sourceLink.textContent = LEGAL_RATE_SOURCE.label;
  }
  const lastChecked = byId("legalRateLastChecked");
  if (lastChecked) {
    const [year, month, day] = LEGAL_RATE_SOURCE.lastChecked.split("-");
    lastChecked.textContent = `${day}/${month}/${year}`;
  }
  if (on) renderLegalRatesEditor(false);
}

function syncLegalRatesEditor(force = false) {
  if (isLegalModeOn()) renderLegalRatesEditor(force);
}

function readLegalRatesTable() {
  const rates = {};
  if (!isLegalModeOn()) return rates;
  document.querySelectorAll("#legalRatesRows .legal-rate-input").forEach((input) => {
    const year = input.dataset.year;
    if (year) rates[year] = input.value;
  });
  return rates;
}

function clearPendingCalculate() {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
}

function showLoading() {
  byId("chartLoading")?.classList.remove("hidden");
  byId("tableLoading")?.classList.remove("hidden");
  byId("resultPanel")?.setAttribute("aria-busy", "true");
}

function hideLoading() {
  byId("chartLoading")?.classList.add("hidden");
  byId("tableLoading")?.classList.add("hidden");
  byId("resultPanel")?.setAttribute("aria-busy", "false");
}

function setStatus(message) {
  const status = byId("statusMessage");
  if (status) status.textContent = message || "";
}

function clearFieldErrors() {
  document.querySelectorAll("[aria-invalid]").forEach((element) => {
    element.setAttribute("aria-invalid", "false");
    element.setAttribute("aria-describedby", "formErrors");
  });
}

function clearErrors() {
  clearFieldErrors();
  const errorRegion = byId("formErrors");
  if (errorRegion) errorRegion.replaceChildren();
}

function fieldElementFor(error) {
  const field = error.field || "";
  const simpleFields = {
    initialDebt: "initialDebt",
    initialRate: "initialRate",
    initialDate: "initialDate",
    kapitalisatieDate: "kapitalisatieDate",
    kapitalisatie: "kapitalisatie",
    legalInterest: "legalInterest",
  };
  if (simpleFields[field]) return byId(simpleFields[field]);
  if (field === "wr" || field === "legalRates") return byId("legalRatesContainer");

  const legalRateMatch = /^legalRates\[(\d{4})\]$/.exec(field);
  if (legalRateMatch) {
    const input = byId("legalRatesRows")?.querySelector(`.legal-rate-input[data-year="${legalRateMatch[1]}"]`);
    return input || byId("legalRatesContainer");
  }

  const match = /^entries\[(\d+)\]\.(\w+)$/.exec(field);
  if (!match) return null;
  const row = document.querySelector(`.payment-row[data-original-index="${match[1]}"]`);
  if (!row) return null;
  const classForPart = {
    date: ".date-input",
    debt: ".debt-input",
    payment: ".payment-input",
    rate: ".rate-input",
  };
  const selector = classForPart[match[2]];
  return selector ? row.querySelector(selector) : null;
}

function renderErrors(errors) {
  clearFieldErrors();
  const errorRegion = byId("formErrors");
  if (!errorRegion) return;
  errorRegion.replaceChildren();

  const list = document.createElement("ul");
  list.className = "list-disc pl-5 space-y-1";

  for (const error of errors || []) {
    const item = document.createElement("li");
    const fieldName = error.field ? `${error.field}: ` : "";
    item.textContent = `${fieldName}${error.message || "Ongeldige invoer."}`;
    list.append(item);

    const field = fieldElementFor(error);
    if (field) {
      field.setAttribute("aria-invalid", "true");
      const ids = new Set((field.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean));
      ids.add("formErrors");
      field.setAttribute("aria-describedby", [...ids].join(" "));
    }
  }

  if (list.childNodes.length > 0) errorRegion.append(list);
}

function destroyChart() {
  const canvas = byId("resultChart");
  const chartApi = globalThis.Chart;

  try {
    if (chartInstance) {
      chartInstance.destroy();
      chartInstance = null;
    }
  } catch {
    chartInstance = null;
  }

  if (canvas && chartApi) {
    try {
      const existingByCanvas = chartApi.getChart?.(canvas);
      existingByCanvas?.destroy();
    } catch {
      // Continue clearing canvas even if Chart.js has already removed its instance.
    }
    try {
      const existingById = canvas.id ? chartApi.getChart?.(canvas.id) : null;
      existingById?.destroy();
    } catch {
      // Continue clearing canvas even if Chart.js has already removed its instance.
    }
  }

  if (canvas) {
    try {
      const context = canvas.getContext("2d");
      context?.clearRect(0, 0, canvas.width, canvas.height);
    } catch {
      // Canvas clearing is best-effort after chart destruction.
    }
  }
}

function clearOutput() {
  lastResults = [];
  renderResults([]);
  destroyChart();
  const emptyState = byId("emptyState");
  if (emptyState) {
    emptyState.classList.remove("hidden");
    emptyState.textContent = "Controleer de invoer of voeg geldige betalingen toe.";
  }
}

function appendTextCell(row, value, className = "", tagName = "td") {
  const cell = document.createElement(tagName);
  cell.textContent = value === null || value === undefined ? "" : String(value);
  if (className) cell.className = className;
  if (tagName === "th") cell.scope = "row";
  row.append(cell);
  return cell;
}

function renderResults(results) {
  const tbody = byId("resultBody");
  if (!tbody) return;
  tbody.replaceChildren();

  for (const result of results || []) {
    const row = document.createElement("tr");
    const isLegalBoundary = result.kind === "legal-boundary";
    row.className = isLegalBoundary
      ? "hover:bg-amber-100 transition table-row-animate bg-amber-50 legal-boundary-row"
      : "hover:bg-gray-50 transition table-row-animate";
    if (isLegalBoundary) row.title = `Wettelijke rentevoet vanaf ${result.date}`;

    appendTextCell(row, result.date, "px-2 py-2 text-xs text-gray-900", "th");
    appendTextCell(row, result.days, "px-2 py-2 text-xs text-gray-600 text-right");
    appendTextCell(row, formatEuro(result.schuld ?? result.debt ?? 0), "px-2 py-2 text-xs text-gray-600 text-right");
    appendTextCell(row, formatEuro(result.afbetaling ?? result.payment ?? 0), "px-2 py-2 text-xs text-red-600 text-right");
    appendTextCell(row, `${formatCsvNumber(result.rate ?? 0)}%`, "px-2 py-2 text-xs text-gray-600 text-right");
    appendTextCell(row, formatEuro(result.hoofdsom ?? result.principal ?? 0), "px-2 py-2 text-xs text-gray-900 text-right font-medium");
    appendTextCell(row, formatEuro(result.interest ?? 0), "px-2 py-2 text-xs text-blue-600 text-right");
    appendTextCell(row, formatEuro(result.toerekening ?? 0), "px-2 py-2 text-xs text-purple-600 text-right");
    appendTextCell(row, formatEuro(result.saldo ?? 0), "px-2 py-2 text-xs text-gray-700 text-right font-bold");

    tbody.append(row);
  }

  const emptyState = byId("emptyState");
  if (emptyState) emptyState.classList.toggle("hidden", Boolean(results && results.length > 0));
}

function renderChart(results) {
  const canvas = byId("resultChart");
  if (!canvas) return false;

  destroyChart();
  if (!results || results.length === 0) return true;
  if (!globalThis.Chart) {
    renderErrors([{ field: "chart", message: "Grafiek kon niet worden weergegeven; tabelresultaat blijft beschikbaar." }]);
    return false;
  }

  const labels = results.map((result) => result.date);
  const hoofdsomData = results.map((result) => result.hoofdsom ?? result.principal ?? 0);
  const toerekeningData = results.map((result) => result.toerekening ?? 0);
  const saldoData = results.map((result) => result.saldo ?? 0);

  try {
    chartInstance = new globalThis.Chart(canvas, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: "Hoofdsom",
            data: hoofdsomData,
            borderColor: "#374151",
            backgroundColor: "rgba(55, 65, 81, 0.1)",
            fill: true,
            tension: 0.3,
          },
          {
            label: "Toerekening",
            data: toerekeningData,
            borderColor: "#9333ea",
            backgroundColor: "rgba(147, 51, 234, 0.1)",
            fill: true,
            tension: 0.3,
          },
          {
            label: "Saldo",
            data: saldoData,
            borderColor: "#2563eb",
            backgroundColor: "rgba(37, 99, 235, 0.1)",
            fill: false,
            tension: 0.3,
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { position: "bottom" },
          tooltip: {
            callbacks: {
              label(context) {
                return `${context.dataset.label}: ${formatEuro(context.parsed.y)}`;
              },
            },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { callback: (value) => `€${value}` },
          },
        },
      },
    });
  } catch (error) {
    chartInstance = null;
    renderErrors([{ field: "chart", message: "Grafiek kon niet worden weergegeven; tabelresultaat blijft beschikbaar." }]);
    console.error("Chart error:", error instanceof Error ? error.name : "UnknownError");
    return false;
  }
  return true;
}

function baseShareUrl() {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  return url.toString();
}

function renderShareUrl(url) {
  const shareUrl = byId("shareUrl");
  if (shareUrl) shareUrl.textContent = url || "";
}

function replaceHistoryUrl(url) {
  try {
    window.history.replaceState({}, "", url);
  } catch {
    // The rendered share URL remains available even if history replacement is blocked (e.g. file://).
  }
}

function clearShareUrlToBase() {
  const base = baseShareUrl();
  renderShareUrl(base);
  replaceHistoryUrl(base);
}

function makeEntryInput(className, type, label, placeholder, value) {
  const input = document.createElement("input");
  input.type = type;
  input.className = `${className} col-span-1 w-full min-w-0 px-2 py-1 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500`;
  if (type !== "date") input.placeholder = placeholder;
  if (type === "date") setDateInput(input, value);
  else input.value = safeString(value);
  input.setAttribute("aria-label", label);
  input.setAttribute("aria-invalid", "false");
  input.setAttribute("aria-describedby", "formErrors");
  input.autocomplete = "off";
  if (type === "text" && className.includes("number")) input.inputMode = "decimal";
  return input;
}

function renumberEntryRows() {
  const rows = [...(byId("entries")?.querySelectorAll(".payment-row") || [])];
  rows.forEach((row, index) => {
    const rowNumber = index + 1;
    row.dataset.originalIndex = String(index);
    row.querySelector(".date-input")?.setAttribute("aria-label", `Datum rij ${rowNumber}`);
    row.querySelector(".debt-input")?.setAttribute("aria-label", `Schuld rij ${rowNumber}`);
    row.querySelector(".payment-input")?.setAttribute("aria-label", `Afbetaling rij ${rowNumber} (negatief)`);
    row.querySelector(".rate-input")?.setAttribute("aria-label", `Rentevoet rij ${rowNumber} (%)`);
    const removeButton = row.querySelector("button");
    if (removeButton) {
      removeButton.setAttribute("aria-label", `Verwijder betaling ${rowNumber}`);
      removeButton.title = `Verwijder betaling ${rowNumber}`;
    }
  });
}

function addEntry(date = "", debt = "", payment = "", rate = "") {
  const entries = byId("entries");
  if (!entries) return null;

  const row = document.createElement("div");
  row.className = "payment-row grid grid-cols-5 gap-2 items-start";

  const rowNumber = entries.querySelectorAll(".payment-row").length + 1;
  const dateInput = makeEntryInput("date-input", "date", `Datum rij ${rowNumber}`, "", date);
  const debtInput = makeEntryInput("debt-input number-input", "text", `Schuld rij ${rowNumber}`, "Schuld", debt);
  const paymentInput = makeEntryInput(
    "payment-input number-input",
    "text",
    `Afbetaling rij ${rowNumber} (negatief)`,
    "Betaling (negatief)",
    payment,
  );
  const rateInput = makeEntryInput("rate-input number-input", "text", `Rentevoet rij ${rowNumber} (%)`, "%", rate);
  rateInput.placeholder = "% leeg = vorige";

  const debtWrapper = document.createElement("div");
  debtWrapper.className = "number-field flex flex-col gap-1 min-w-0";
  const debtPreview = createPreviewElement();
  debtWrapper.append(debtInput, debtPreview);

  const paymentWrapper = document.createElement("div");
  paymentWrapper.className = "number-field flex flex-col gap-1 min-w-0";
  const paymentPreview = createPreviewElement();
  paymentWrapper.append(paymentInput, paymentPreview);

  const rateWrapper = document.createElement("div");
  rateWrapper.className = "number-field flex flex-col gap-1 min-w-0";
  const ratePreview = createPreviewElement();
  rateWrapper.append(rateInput, ratePreview);

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.className = "px-2 py-1 bg-red-100 text-red-600 rounded hover:bg-red-200 transition text-sm";
  removeButton.textContent = "×";
  removeButton.setAttribute("aria-label", `Verwijder betaling ${rowNumber}`);
  removeButton.title = `Verwijder betaling ${rowNumber}`;

  row.append(dateInput, debtWrapper, paymentWrapper, rateWrapper, removeButton);

  for (const input of [dateInput, debtInput, paymentInput, rateInput]) {
    input.addEventListener("input", () => {
      if (input === dateInput) clearRawDateOnManualEdit(input);
      updateNumberPreview(input);
      triggerCalculate();
    });
    input.addEventListener("change", () => {
      if (input === dateInput) clearRawDateOnManualEdit(input);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.isComposing) return;
      const rows = [...document.querySelectorAll("#entries .payment-row")];
      if (rows[rows.length - 1] !== row) return;
      const enabledInputs = [...row.querySelectorAll("input")].filter((element) => !element.disabled);
      if (enabledInputs[enabledInputs.length - 1] !== input) return;
      event.preventDefault();
      addPaymentRow();
    });
  }
  removeButton.addEventListener("click", () => {
    row.remove();
    renumberEntryRows();
    triggerCalculate();
  });

  entries.append(row);
  renumberEntryRows();
  applySingleRateInputState(rateInput);
  updateNumberPreview(debtInput);
  updateNumberPreview(paymentInput);
  updateNumberPreview(rateInput);
  return row;
}

function nextDefaultRate() {
  if (isLegalModeOn()) return "";
  const rateInputs = [...document.querySelectorAll("#entries .rate-input")];
  for (let index = rateInputs.length - 1; index >= 0; index -= 1) {
    const value = safeString(rateInputs[index].value);
    if (value.trim() !== "") return value;
  }
  const initialRate = safeString(byId("initialRate")?.value);
  return initialRate.trim() === "" ? "" : initialRate;
}

function addPaymentRow() {
  const row = addEntry("", "", "", nextDefaultRate());
  row?.querySelector(".date-input")?.focus();
  row?.scrollIntoView?.({ block: "nearest" });
  triggerCalculate();
  return row;
}

function getEntries() {
  const rows = document.querySelectorAll("#entries .payment-row");
  const result = [];
  rows.forEach((row, index) => {
    row.dataset.originalIndex = String(index);
    result.push({
      date: readDateInput(row.querySelector(".date-input")),
      debt: row.querySelector(".debt-input")?.value || "",
      payment: row.querySelector(".payment-input")?.value || "",
      rate: row.querySelector(".rate-input")?.value || "",
      originalIndex: index,
    });
  });
  return result;
}

function readForm() {
  const kapitalisatie = Boolean(byId("kapitalisatie")?.checked);
  const legalInterest = Boolean(byId("legalInterest")?.checked);
  return {
    initialDebt: byId("initialDebt")?.value || "",
    initialRate: byId("initialRate")?.value || "",
    initialDate: readDateInput(byId("initialDate")),
    kapitalisatie,
    kapitalisatieDate: kapitalisatie ? readDateInput(byId("kapitalisatieDate")) : "",
    entries: getEntries(),
    legalInterest,
    legalRates: legalInterest ? readLegalRatesTable() : {},
    legalRatesInvalid: legalInterest && legalRatesParamInvalid,
  };
}

function calculate() {
  clearPendingCalculate();
  const version = ++calculationVersion;
  showLoading();

  try {
    clearErrors();
    syncLegalRatesEditor(false);
    const legalMode = isLegalModeOn();
    const outcome = calculateSchedule(readForm());

    if (version !== calculationVersion) return false;
    if (!outcome.ok) {
      clearOutput();
      clearShareUrlToBase();
      renderErrors(outcome.errors);
      setStatus("Berekening ongeldig. Controleer de gemarkeerde velden.");
      return false;
    }

    lastResults = outcome.results;
    renderResults(lastResults);
    const chartRendered = renderChart(lastResults);
    updateShareUrl();
    const legalSuffix = legalMode ? " (wettelijke rentevoet)" : "";
    if (chartRendered) {
      setStatus(`Berekening bijgewerkt${legalSuffix}. ${lastResults.length} regels.`);
    } else {
      setStatus(`Berekening bijgewerkt in tabel. Grafiek niet weergegeven${legalSuffix}. ${lastResults.length} regels.`);
    }
    return true;
  } catch (error) {
    if (version === calculationVersion) {
      clearOutput();
      clearShareUrlToBase();
      renderErrors([{ field: "calculation", message: "Berekening mislukt zonder ongeldige resultaten te tonen." }]);
      setStatus("Berekening mislukt. Resultaat en grafiek zijn gewist.");
      console.error("Calculation error:", error instanceof Error ? error.name : "UnknownError");
    }
    return false;
  } finally {
    if (version === calculationVersion) {
      hideLoading();
      isCalculating = false;
    }
  }
}

function triggerCalculate() {
  clearPendingCalculate();
  calculationVersion += 1;
  showLoading();
  clearOutput();
  clearErrors();
  syncLegalRatesEditor(false);
  setStatus("Berekening wordt bijgewerkt...");

  debounceTimer = setTimeout(() => {
    // Replaced/reset timers are cleared; `calculate()` captures a fresh version.
    debounceTimer = null;
    calculate();
  }, 300);
}

function toggleKapitalisatieDate() {
  const checkbox = byId("kapitalisatie");
  const dateContainer = byId("kapitalisatieDateContainer");
  if (checkbox && dateContainer) dateContainer.classList.toggle("hidden", !checkbox.checked);
  triggerCalculate();
}

function updateShareUrl() {
  const renderedUrl = buildShareUrl(readForm(), baseShareUrl());
  renderShareUrl(renderedUrl);
  replaceHistoryUrl(renderedUrl);
  return renderedUrl;
}

function loadFromUrl(params = new URLSearchParams(window.location.search)) {
  resetLegalState(true);
  const legalOn = params.get("w") === "1";
  const legalCheckbox = byId("legalInterest");
  if (legalCheckbox) legalCheckbox.checked = legalOn;

  if (legalOn && params.has("wr")) {
    const parsed = parseLegalRatesParam(params.get("wr") || "");
    legalRatesExactFromUrl = true;
    if (parsed.ok) {
      legalRateOverrides = new Map(Object.entries(parsed.rates).map(([year, rate]) => [year, String(rate)]));
    } else {
      legalRatesParamInvalid = true;
    }
  }

  if (params.has("d")) byId("initialDebt").value = params.get("d") || "";
  if (params.has("r")) byId("initialRate").value = params.get("r") || "";
  if (params.has("s")) setDateInput(byId("initialDate"), params.get("s") || "");

  if (params.has("k")) {
    let kValue = params.get("k") || "";
    kValue = kapitalisatieDateFromQuery(kValue);
    byId("kapitalisatie").checked = true;
    setDateInput(byId("kapitalisatieDate"), kValue);
    byId("kapitalisatieDateContainer").classList.remove("hidden");
  }

  const entries = byId("entries");
  entries?.replaceChildren();
  if (params.has("e")) {
    for (const entry of parseShareEntries(params.get("e") || "")) {
      addEntry(entry.date, entry.debt, entry.payment, entry.rate);
    }
  }

  syncLegalInterestUi();
  updateNumberPreview(byId("initialDebt"));
  updateNumberPreview(byId("initialRate"));
  calculate();
}

async function copyUrl() {
  const url = byId("shareUrl")?.textContent || baseShareUrl();
  try {
    if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
    await navigator.clipboard.writeText(url);
    setStatus("URL gekopieerd naar klembord!");
    return true;
  } catch {
    setStatus("URL kon niet worden gekopieerd.");
    return false;
  }
}

function exportCsv() {
  if (!lastResults || lastResults.length === 0) {
    setStatus("Voer eerst een geldige berekening uit.");
    return false;
  }

  const csv = resultsToCsv(lastResults);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  const objectUrl = URL.createObjectURL(blob);
  link.href = objectUrl;
  link.download = "toerekening.csv";
  link.rel = "noopener noreferrer";
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
  setStatus("CSV geëxporteerd.");
  return csv;
}

function exportExcel() {
  return exportCsv();
}

function resetForm() {
  clearPendingCalculate();
  calculationVersion += 1;
  isCalculating = false;

  resetLegalState(true);
  byId("initialDebt").value = "3000";
  byId("initialRate").value = "2";
  setDateInput(byId("initialDate"), "22/05/2016");
  byId("kapitalisatie").checked = false;
  setDateInput(byId("kapitalisatieDate"), "");
  byId("kapitalisatieDateContainer").classList.add("hidden");
  byId("entries").replaceChildren();
  syncLegalInterestUi();
  updateNumberPreview(byId("initialDebt"));
  updateNumberPreview(byId("initialRate"));

  clearOutput();
  clearErrors();
  clearShareUrlToBase();
  renderShareUrl(baseShareUrl());
  setStatus("");

  const emptyState = byId("emptyState");
  if (emptyState) {
    emptyState.classList.remove("hidden");
    emptyState.textContent = "Voeg betalingen toe of controleer de invoer.";
  }

  hideLoading();
}

function loadDefaultExample() {
  resetLegalState(true);
  byId("initialDebt").value = "3000";
  byId("initialRate").value = "2";
  setDateInput(byId("initialDate"), "22/05/2016");
  byId("entries").replaceChildren();
  syncLegalInterestUi();
  updateNumberPreview(byId("initialDebt"));
  updateNumberPreview(byId("initialRate"));

  const exampleEntries = [
    ["22/05/2018", "0", "0", "2"],
    ["12/03/2021", "0", "-100", "10"],
    ["18/03/2021", "0", "-100", "10"],
    ["29/04/2021", "0", "-300", "10"],
    ["04/08/2021", "0", "-100", "10"],
    ["26/01/2022", "0", "-2.04", "10"],
    ["04/04/2022", "0", "-100", "10"],
    ["13/04/2022", "0", "-100", "10"],
    ["02/04/2024", "0", "-500", "10"],
    ["10/09/2024", "0", "-850", "10"],
    ["29/11/2024", "0", "-250", "10"],
    ["02/12/2024", "0", "-1010", "10"],
    ["17/12/2025", "0", "-800", "10"],
    ["24/02/2026", "0", "0", "10"],
  ];

  for (const entry of exampleEntries) addEntry(entry[0], entry[1], entry[2], entry[3]);
  calculate();
}

function sharedUrlPresent(params) {
  return SHARE_QUERY_KEYS.some((key) => params.has(key));
}

function formatCsvNumberForRendering(value) {
  return formatCsvNumber(value ?? 0);
}

function formatDateCompatibility(value) {
  return value || "";
}

document.addEventListener("DOMContentLoaded", () => {
  const params = new URLSearchParams(window.location.search);

  for (const id of ["initialDebt", "initialRate"]) {
    const input = byId(id);
    if (!input) continue;
    const preview = createPreviewElement();
    input.parentNode?.append(preview);
    input.addEventListener("input", () => {
      updateNumberPreview(input);
      triggerCalculate();
    });
    updateNumberPreview(input);
  }

  byId("addPayment")?.addEventListener("click", () => {
    addPaymentRow();
  });
  byId("resetForm")?.addEventListener("click", resetForm);
  byId("copyUrl")?.addEventListener("click", () => void copyUrl());
  byId("exportCsv")?.addEventListener("click", exportCsv);
  byId("kapitalisatie")?.addEventListener("change", toggleKapitalisatieDate);
  byId("kapitalisatieDate")?.addEventListener("change", () => {
    clearRawDateOnManualEdit(byId("kapitalisatieDate"));
    triggerCalculate();
  });
  byId("kapitalisatieDate")?.addEventListener("input", () => {
    clearRawDateOnManualEdit(byId("kapitalisatieDate"));
    triggerCalculate();
  });
  byId("initialDate")?.addEventListener("change", () => {
    clearRawDateOnManualEdit(byId("initialDate"));
  });
  byId("initialDate")?.addEventListener("input", () => {
    clearRawDateOnManualEdit(byId("initialDate"));
    triggerCalculate();
  });
  byId("legalInterest")?.addEventListener("change", () => {
    syncLegalInterestUi();
    syncLegalRatesEditor(false);
    triggerCalculate();
  });

  syncLegalInterestUi();
  if (sharedUrlPresent(params)) loadFromUrl(params);
  else loadDefaultExample();
});

const api = {
  addEntry,
  calculate,
  triggerCalculate,
  showLoading,
  hideLoading,
  toggleKapitalisatieDate,
  updateShareUrl,
  loadFromUrl,
  copyUrl,
  exportCsv,
  exportExcel,
  resetForm,
  loadDefaultExample,
  getEntries,
  renderResults,
  renderChart,
  clearOutput,
  formatCsvNumberForRendering,
  formatDateCompatibility,
  formatEuro,
  round2,
  CSV_HEADERS,
};

if (typeof window !== "undefined") {
  window.toerekening = api;
  // Compatibility for any external users of original global handler names.
  window.calculate = calculate;
  window.triggerCalculate = triggerCalculate;
  window.showLoading = showLoading;
  window.hideLoading = hideLoading;
  window.toggleKapitalisatieDate = toggleKapitalisatieDate;
  window.addEntry = addEntry;
  window.getEntries = getEntries;
  window.updateShareUrl = updateShareUrl;
  window.loadFromUrl = loadFromUrl;
  window.copyUrl = copyUrl;
  window.exportExcel = exportExcel;
  window.resetForm = resetForm;
  window.loadDefaultExample = loadDefaultExample;
}

export {
  addEntry,
  calculate,
  clearOutput,
  copyUrl,
  exportCsv,
  exportExcel,
  getEntries,
  hideLoading,
  loadDefaultExample,
  loadFromUrl,
  renderChart,
  renderResults,
  resetForm,
  showLoading,
  toggleKapitalisatieDate,
  triggerCalculate,
  updateShareUrl,
};

export function __getLastResultsForTests() {
  return lastResults;
}
