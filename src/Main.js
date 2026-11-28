/**
 * Titik masuk: menu, refresh penuh, dan trigger filter.
 */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Supply Chain')
    .addItem('Refresh data & dashboard', 'refreshAll')
    .addItem('Reset filters', 'resetFilters')
    .addToUi();
}

function alert_(msg) {
  SpreadsheetApp.getUi().alert(msg);
}

function formatterFor_(ss) {
  const tz = ss.getSpreadsheetTimeZone();
  return function (d) { return Utilities.formatDate(d, tz, 'yyyy-MM-dd'); };
}

function defaultFilters_() {
  const f = {};
  CONFIG.FILTERS.forEach(function (x) { f[x.key] = CONFIG.ALL; });
  return f;
}

function readFilters_(dash) {
  const f = {};
  CONFIG.FILTERS.forEach(function (x) {
    f[x.key] = dash.getRange(CONFIG.LAYOUT.FILTER_ROW, x.col).getValue();
  });
  return f;
}

function resetFilterCells_(dash) {
  const L = CONFIG.LAYOUT;
  CONFIG.FILTERS.forEach(function (x) { dash.getRange(L.FILTER_ROW, x.col).setValue(CONFIG.ALL); });
  dash.getRange(L.FILTER_ROW, L.RESET_COL).setValue(false);
}

/**
 * Refresh penuh: Raw -> bersihkan -> Data -> hitung -> Calc + Dashboard (+ grafik).
 * Jalankan dari menu setiap kali isi sheet Raw berubah.
 */
function refreshAll() {
  const ss = SpreadsheetApp.getActive();
  const raw = ss.getSheetByName(CONFIG.SHEETS.RAW);
  if (!raw) {
    alert_('Sheet "' + CONFIG.SHEETS.RAW + '" tidak ditemukan.\nImport data/supply_chain.csv ke sheet baru bernama "' +
      CONFIG.SHEETS.RAW + '" (File > Import > Insert new sheet), lalu jalankan lagi.');
    return;
  }

  ss.toast('Membersihkan data...', 'Supply Chain', 5);
  const formatDate = formatterFor_(ss);
  const result = cleanRows(raw.getDataRange().getValues(), formatDate);
  if (result.missingHeaders.length) {
    alert_('Header berikut tidak ada di sheet Raw:\n- ' + result.missingHeaders.join('\n- '));
    return;
  }
  if (!result.rows.length) {
    alert_('Tidak ada baris valid di sheet Raw. ' + describeIssues_(result.issues));
    return;
  }

  ss.toast('Membangun dashboard...', 'Supply Chain', 10);
  writeDataSheet_(ss, result.rows);
  const dims = getDimensions(result.rows);
  const res = computeDashboard(result.rows, defaultFilters_(), dims);

  const calc = ensureSheet_(ss, CONFIG.SHEETS.CALC);
  calc.clear();
  const blocks = writeCalc_(calc, res, true);

  const dash = ensureSheet_(ss, CONFIG.SHEETS.DASHBOARD);
  const refreshedAt = Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm');
  buildDashboard_(ss, dash, res, dims, result.rows.length, refreshedAt);
  insertCharts_(dash, calc, blocks);

  ss.setActiveSheet(dash);
  ss.moveActiveSheet(1);
  calc.hideSheet();

  ss.toast(result.issues.kept + ' baris dimuat. ' + describeIssues_(result.issues), 'Supply Chain', 8);
}

/** Dipanggil saat filter berubah: hitung ulang angka tanpa membangun ulang layout. */
function updateDashboard_() {
  const ss = SpreadsheetApp.getActive();
  const dash = ss.getSheetByName(CONFIG.SHEETS.DASHBOARD);
  const calc = ss.getSheetByName(CONFIG.SHEETS.CALC);
  if (!dash || !calc) return;
  const rows = readDataRows_(ss, formatterFor_(ss));
  if (!rows.length) return;
  const dims = getDimensions(rows);
  const res = computeDashboard(rows, readFilters_(dash), dims);
  writeCalc_(calc, res, false);
  renderDashboard_(dash, res, dims, rows.length);
}

/** Menu: kembalikan semua filter ke "All". */
function resetFilters() {
  const dash = SpreadsheetApp.getActive().getSheetByName(CONFIG.SHEETS.DASHBOARD);
  if (!dash) { alert_('Dashboard belum dibuat. Jalankan "Refresh data & dashboard" dulu.'); return; }
  resetFilterCells_(dash);
  updateDashboard_();
}

/**
 * Simple trigger: jalan otomatis saat sel diedit. Hanya bereaksi pada dropdown
 * filter dan checkbox reset di baris filter Dashboard.
 */
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    const sh = e.range.getSheet();
    if (sh.getName() !== CONFIG.SHEETS.DASHBOARD) return;
    const L = CONFIG.LAYOUT;
    if (e.range.getRow() !== L.FILTER_ROW) return;
    const col = e.range.getColumn();
    if (col === L.RESET_COL) {
      if (e.range.getValue() !== true) return;
      resetFilterCells_(sh);
    } else if (!CONFIG.FILTERS.some(function (f) { return f.col === col; })) {
      return;
    }
    updateDashboard_();
  } catch (err) {
    SpreadsheetApp.getActive().toast('Update gagal: ' + err.message, 'Supply Chain', 8);
  }
}
