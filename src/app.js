import {
  CSV_HEADERS,
  SHARE_QUERY_KEYS,
  calculateSchedule,
  formatCsvNumber,
  formatEuro,
  kapitalisatieDateFromQuery,
  parseShareEntries,
  resultsToCsv,
  round2,
} from "./core.js";

let debounceTimer = null;
let isCalculating = false;
let chartInstance = null;
let lastResults = [];
let calculationVersion = 0;

function byId(id) {
  return document.getElementById(id);
}

function safeString(value) {
  return value === null || value === undefined ? "" : String(value);
}

function trim(value) {
  return safeString(value).trim();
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
  };
  if (simpleFields[field]) return byId(simpleFields[field]);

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
    row.className = "hover:bg-gray-50 transition table-row-animate";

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
                return `${context.dataset.label}: €${Number(context.parsed.y).toFixed(2)}`;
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
  input.className = `${className} col-span-1 px-2 py-1 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500`;
  input.placeholder = placeholder;
  input.value = safeString(value);
  input.setAttribute("aria-label", label);
  input.setAttribute("aria-invalid", "false");
  input.setAttribute("aria-describedby", "formErrors");
  input.autocomplete = "off";
  if (type === "text" && className.includes("number")) input.inputMode = "decimal";
  return input;
}

function addEntry(date = "", debt = "", payment = "", rate = "") {
  const entries = byId("entries");
  if (!entries) return null;

  const row = document.createElement("div");
  row.className = "payment-row grid grid-cols-5 gap-2 items-center";

  const rowNumber = entries.querySelectorAll(".payment-row").length + 1;
  const dateInput = makeEntryInput("date-input", "text", `Datum rij ${rowNumber}`, "dd/mm/yyyy", date);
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

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.className = "px-2 py-1 bg-red-100 text-red-600 rounded hover:bg-red-200 transition text-sm";
  removeButton.textContent = "×";
  removeButton.setAttribute("aria-label", `Verwijder betaling ${rowNumber}`);
  removeButton.title = `Verwijder betaling ${rowNumber}`;

  row.append(dateInput, debtInput, paymentInput, rateInput, removeButton);

  const setOriginalIndex = () => {
    const rows = [...entries.querySelectorAll(".payment-row")];
    const currentIndex = rows.indexOf(row);
    row.dataset.originalIndex = String(currentIndex >= 0 ? currentIndex : rowNumber - 1);
  };
  setOriginalIndex();

  for (const input of [dateInput, debtInput, paymentInput, rateInput]) {
    input.addEventListener("input", triggerCalculate);
  }
  removeButton.addEventListener("click", () => {
    row.remove();
    triggerCalculate();
  });

  entries.append(row);
  setOriginalIndex();
  return row;
}

function getEntries() {
  const rows = document.querySelectorAll("#entries .payment-row");
  const result = [];
  rows.forEach((row, index) => {
    row.dataset.originalIndex = String(index);
    result.push({
      date: row.querySelector(".date-input")?.value || "",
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
  return {
    initialDebt: byId("initialDebt")?.value || "",
    initialRate: byId("initialRate")?.value || "",
    initialDate: byId("initialDate")?.value || "",
    kapitalisatie,
    kapitalisatieDate: kapitalisatie ? byId("kapitalisatieDate")?.value || "" : "",
    entries: getEntries(),
  };
}

function calculate() {
  clearPendingCalculate();
  const version = ++calculationVersion;
  showLoading();

  try {
    clearErrors();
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
    if (chartRendered) setStatus(`Berekening bijgewerkt. ${lastResults.length} regels.`);
    else setStatus(`Berekening bijgewerkt in tabel. Grafiek niet weergegeven. ${lastResults.length} regels.`);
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

function shareNumber(value) {
  return trim(value);
}

function shareEntriesForUrl(entries) {
  return (entries || [])
    .map((entry) => ({
      date: trim(entry.date),
      debt: shareNumber(entry.debt),
      payment: shareNumber(entry.payment),
      rate: shareNumber(entry.rate),
    }))
    .filter((entry) => entry.date || entry.debt || entry.payment || entry.rate)
    .map((entry) => `${entry.date},${entry.debt},${entry.payment},${entry.rate}`)
    .join("|");
}

function updateShareUrl() {
  const raw = readForm();
  const params = new URLSearchParams();
  params.set("d", shareNumber(raw.initialDebt));
  params.set("r", shareNumber(raw.initialRate));
  params.set("s", trim(raw.initialDate));

  if (raw.kapitalisatie) params.set("k", trim(byId("kapitalisatieDate")?.value || ""));
  const entriesStr = shareEntriesForUrl(raw.entries);
  if (entriesStr) params.set("e", entriesStr);

  const base = baseShareUrl();
  const shareUrl = new URL(base);
  shareUrl.search = params.toString();
  shareUrl.hash = "";

  const renderedUrl = shareUrl.toString();
  renderShareUrl(renderedUrl);
  replaceHistoryUrl(renderedUrl);
  return renderedUrl;
}

function loadFromUrl(params = new URLSearchParams(window.location.search)) {
  if (params.has("d")) byId("initialDebt").value = params.get("d") || "";
  if (params.has("r")) byId("initialRate").value = params.get("r") || "";
  if (params.has("s")) byId("initialDate").value = params.get("s") || "";

  if (params.has("k")) {
    let kValue = params.get("k") || "";
    kValue = kapitalisatieDateFromQuery(kValue);
    byId("kapitalisatie").checked = true;
    byId("kapitalisatieDate").value = kValue;
    byId("kapitalisatieDateContainer").classList.remove("hidden");
  }

  if (params.has("e")) {
    const entries = byId("entries");
    entries.replaceChildren();
    const entriesStr = params.get("e") || "";
    if (entriesStr.trim() !== "") {
      for (const piece of entriesStr.split("|")) {
        if (piece.trim() === "") continue;
        const [date, debt, payment, rate] = piece.split(",");
        addEntry(date || "", debt || "", payment || "", rate || "");
      }
    }
  }

  calculate();
}

function copyUrl() {
  const url = byId("shareUrl")?.textContent || baseShareUrl();
  return navigator.clipboard
    .writeText(url)
    .then(() => setStatus("URL gekopieerd naar klembord!"))
    .catch(() => setStatus("URL kon niet worden gekopieerd."));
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

  byId("initialDebt").value = "3000";
  byId("initialRate").value = "2";
  byId("initialDate").value = "22/05/2016";
  byId("kapitalisatie").checked = false;
  byId("kapitalisatieDate").value = "";
  byId("kapitalisatieDateContainer").classList.add("hidden");
  byId("entries").replaceChildren();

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
  byId("initialDebt").value = "3000";
  byId("initialRate").value = "2";
  byId("initialDate").value = "22/05/2016";
  byId("entries").replaceChildren();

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

  byId("addPayment")?.addEventListener("click", () => {
    addEntry();
    triggerCalculate();
  });
  byId("resetForm")?.addEventListener("click", resetForm);
  byId("copyUrl")?.addEventListener("click", () => void copyUrl());
  byId("exportCsv")?.addEventListener("click", exportCsv);
  byId("kapitalisatie")?.addEventListener("change", toggleKapitalisatieDate);
  byId("kapitalisatieDate")?.addEventListener("change", triggerCalculate);
  byId("kapitalisatieDate")?.addEventListener("input", triggerCalculate);
  byId("initialDebt")?.addEventListener("input", triggerCalculate);
  byId("initialRate")?.addEventListener("input", triggerCalculate);
  byId("initialDate")?.addEventListener("input", triggerCalculate);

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
