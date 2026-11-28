/**
 * Lapisan Google Sheets: sheet Calc (sumber grafik), layout Dashboard, grafik, tabel.
 * Dibagi dua tahap agar dropdown filter cepat:
 *   buildDashboard_  -> membangun layout + grafik (dipanggil saat refresh penuh)
 *   renderDashboard_ -> hanya menulis angka (dipanggil tiap filter berubah)
 */

function fmtNum_(n, decimals) {
  const parts = Number(n).toFixed(decimals || 0).split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
}

/* ---------------------------- sheet Calc ---------------------------- */

/** Definisi blok data grafik. Tiap blok = 2 kolom (label, nilai) dengan header di baris 1. */
function calcBlocks_(res) {
  const cur = CONFIG.CURRENCY + '#,##0';
  const rate = function (v) { return v === null ? '' : v; };
  return [
    { id: 'monthlySpend',  col: 1,  headers: ['Month', 'Spend'],        fmts: ['@', cur],
      rows: res.monthly.map(function (m) { return [m.month, round2_(m.spend)]; }) },
    { id: 'monthlyOnTime', col: 4,  headers: ['Month', 'On-Time Rate'], fmts: ['@', '0.0%'],
      rows: res.monthly.map(function (m) { return [m.month, rate(m.onTimeRate)]; }) },
    { id: 'supplierSpend', col: 7,  headers: ['Supplier', 'Spend'],     fmts: ['@', cur],
      rows: res.suppliers.map(function (s) { return [s.name, round2_(s.spend)]; }) },
    { id: 'categoryUnits', col: 10, headers: ['Category', 'Units'],     fmts: ['@', '#,##0'],
      rows: res.categories.map(function (c) { return [c.name, c.qty]; }) },
    { id: 'status',        col: 13, headers: ['Status', 'Shipments'],   fmts: ['@', '#,##0'],
      rows: res.status.map(function (s) { return [s.label, s.value]; }) },
    { id: 'modeOnTime',    col: 16, headers: ['Shipping Mode', 'On-Time Rate'], fmts: ['@', '0.0%'],
      rows: res.modes.map(function (m) { return [m.name, rate(m.onTimeRate)]; }) },
  ];
}

/** applyFormats=true hanya saat refresh penuh; saat filter berubah format sudah ada. */
function writeCalc_(calc, res, applyFormats) {
  const blocks = calcBlocks_(res);
  blocks.forEach(function (b) {
    const n = b.rows.length;
    if (applyFormats) {
      b.fmts.forEach(function (f, j) { calc.getRange(1, b.col + j, n + 1, 1).setNumberFormat(f); });
    }
    calc.getRange(1, b.col, 1, 2).setValues([b.headers]);
    if (n) calc.getRange(2, b.col, n, 2).setValues(b.rows);
  });
  return blocks;
}

/* ------------------------------ KPI ------------------------------ */

function kpiCards_(res) {
  const C = CONFIG.COLORS, cur = CONFIG.CURRENCY, k = res.kpi;
  const target = CONFIG.ON_TIME_TARGET;
  const active = res.suppliers.filter(function (s) { return s.shipments > 0; }).length;
  const hasData = k.shipments > 0;
  const diff = hasData ? (k.onTimeRate - target) * 100 : 0;
  return [
    { label: 'TOTAL SHIPMENTS', value: hasData ? k.shipments : null, fmt: '#,##0',
      note: active + ' active suppliers' },
    { label: 'TOTAL SPEND', value: hasData ? k.spend : null, fmt: cur + '#,##0',
      note: hasData ? 'Avg ' + cur + fmtNum_(k.spend / k.shipments) + ' / shipment' : '' },
    { label: 'UNITS SHIPPED', value: hasData ? k.qty : null, fmt: '#,##0',
      note: hasData && k.qty > 0 ? cur + fmtNum_(k.spend / k.qty, 2) + ' per unit' : '' },
    { label: 'ON-TIME RATE', value: hasData ? k.onTimeRate : null, fmt: '0.0%',
      color: hasData ? (k.onTimeRate >= target ? C.good : C.bad) : null,
      note: hasData ? (diff >= 0 ? '+' : '') + diff.toFixed(1) + ' pts vs ' + Math.round(target * 100) + '% target' : '' },
    { label: 'AVG LEAD TIME', value: hasData ? k.avgLead : null, fmt: '0.0" days"', note: 'Order to delivery' },
    { label: 'AVG TRANSIT TIME', value: hasData ? k.avgTransit : null, fmt: '0.0" days"', note: 'Ship to delivery' },
  ];
}

function statusText_(rate) {
  if (rate === null) return '';
  return rate >= CONFIG.ON_TIME_TARGET ? 'On target' : 'Below target';
}

/* ----------------------- render (hanya angka) ----------------------- */

function renderDashboard_(dash, res, dims, totalRows) {
  const L = CONFIG.LAYOUT, C = CONFIG.COLORS;

  dash.getRange(L.SUBTITLE_ROW, 1).setValue(
    '  Showing ' + fmtNum_(res.filteredCount) + ' of ' + fmtNum_(totalRows) + ' shipments  |  orders ' +
    dims.minDate + ' to ' + dims.maxDate);

  kpiCards_(res).forEach(function (card, i) {
    const c = 1 + i * 2;
    dash.getRange(L.KPI_ROW + 1, c)
      .setValue(card.value === null ? '-' : card.value)
      .setNumberFormat(card.fmt)
      .setFontColor(card.color || C.ink);
    dash.getRange(L.KPI_ROW + 2, c).setValue(card.note).setFontColor(card.color || C.muted);
  });

  const n = res.suppliers.length;
  const table = res.suppliers.map(function (s) {
    return [
      s.name, '', '',
      s.shipments, s.qty, round2_(s.spend),
      s.onTimeRate === null ? '' : s.onTimeRate,
      s.avgLead === null ? '' : s.avgLead,
      s.avgTransit === null ? '' : s.avgTransit,
      statusText_(s.onTimeRate), '', '',
    ];
  });
  if (n) dash.getRange(L.TABLE_HEADER_ROW + 1, 1, n, L.COLS).setValues(table);
}

/* --------------------------- build (layout) --------------------------- */

function buildDashboard_(ss, dash, res, dims, totalRows, refreshedAt) {
  const L = CONFIG.LAYOUT, C = CONFIG.COLORS, cur = CONFIG.CURRENCY;
  const n = res.suppliers.length;
  const lastRow = L.TABLE_HEADER_ROW + n + 2;

  // reset total
  dash.getCharts().forEach(function (ch) { dash.removeChart(ch); });
  dash.clearConditionalFormatRules();
  const all = dash.getRange(1, 1, dash.getMaxRows(), dash.getMaxColumns());
  all.breakApart();
  all.clear();
  dash.showColumns(1, dash.getMaxColumns());

  // kanvas
  dash.setHiddenGridlines(true);
  dash.setTabColor(C.primary);
  dash.setColumnWidths(1, L.COLS, L.COL_WIDTH);
  dash.getRange(1, 1, lastRow, L.COLS)
    .setBackground(C.bg).setFontFamily(CONFIG.FONT).setFontColor(C.ink).setVerticalAlignment('middle');

  // judul
  dash.getRange(L.TITLE_ROW, 1, 1, L.COLS).merge()
    .setValue('  Supply Chain Dashboard')
    .setBackground(C.ink).setFontColor('#ffffff').setFontSize(20).setFontWeight('bold').setHorizontalAlignment('left');
  dash.setRowHeight(L.TITLE_ROW, 52);
  dash.getRange(L.SUBTITLE_ROW, 1, 1, 10).merge().setFontColor(C.muted).setFontSize(10).setHorizontalAlignment('left');
  dash.getRange(L.SUBTITLE_ROW, 11, 1, 2).merge()
    .setValue('Refreshed ' + refreshedAt).setFontColor(C.muted).setFontSize(9).setHorizontalAlignment('right');
  dash.setRowHeight(L.SUBTITLE_ROW, 26);
  [3, 6, 10].forEach(function (r) { dash.setRowHeight(r, 10); });

  // filter
  CONFIG.FILTERS.forEach(function (f) {
    dash.getRange(L.FILTER_LABEL_ROW, f.col, 1, 2).merge()
      .setValue(f.label).setFontSize(9).setFontWeight('bold').setFontColor(C.muted).setVerticalAlignment('bottom');
    const options = [CONFIG.ALL].concat(dims[f.dim].map(String));
    dash.getRange(L.FILTER_ROW, f.col, 1, 2).merge()
      .setValue(CONFIG.ALL)
      .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(options, true).setAllowInvalid(false).build())
      .setBackground(C.card).setFontWeight('bold').setHorizontalAlignment('left')
      .setBorder(true, true, true, true, false, false, C.line, SpreadsheetApp.BorderStyle.SOLID);
  });
  dash.getRange(L.FILTER_LABEL_ROW, L.RESET_COL, 1, 2).merge()
    .setValue('RESET').setFontSize(9).setFontWeight('bold').setFontColor(C.muted).setVerticalAlignment('bottom');
  dash.getRange(L.FILTER_ROW, L.RESET_COL).insertCheckboxes().setBackground(C.card).setHorizontalAlignment('center');
  dash.getRange(L.FILTER_ROW, L.RESET_COL + 1).setValue('tick to reset').setFontSize(9).setFontColor(C.muted);
  dash.setRowHeight(L.FILTER_LABEL_ROW, 24);
  dash.setRowHeight(L.FILTER_ROW, 30);

  // kartu KPI
  kpiCards_(res).forEach(function (card, i) {
    const c = 1 + i * 2;
    for (let r = 0; r < 3; r++) dash.getRange(L.KPI_ROW + r, c, 1, 2).merge();
    dash.getRange(L.KPI_ROW, c, 3, 2).setBackground(C.card).setHorizontalAlignment('center')
      .setBorder(true, true, true, true, false, false, C.line, SpreadsheetApp.BorderStyle.SOLID);
    dash.getRange(L.KPI_ROW, c).setValue(card.label).setFontSize(9).setFontWeight('bold').setFontColor(C.muted);
    dash.getRange(L.KPI_ROW + 1, c).setFontSize(22).setFontWeight('bold');
    dash.getRange(L.KPI_ROW + 2, c).setFontSize(9);
  });
  dash.setRowHeight(L.KPI_ROW, 26);
  dash.setRowHeight(L.KPI_ROW + 1, 46);
  dash.setRowHeight(L.KPI_ROW + 2, 24);

  // tinggi baris area grafik
  dash.setRowHeights(L.CHART_ROWS[0], L.TABLE_TITLE_ROW - L.CHART_ROWS[0], 21);

  // tabel scorecard
  dash.getRange(L.TABLE_TITLE_ROW, 1, 1, L.COLS).merge()
    .setValue('Supplier Scorecard').setFontSize(13).setFontWeight('bold');
  dash.getRange(L.TABLE_HEADER_ROW, 1, 1, L.COLS)
    .setValues([['Supplier', '', '', 'Shipments', 'Units', 'Spend', 'On-Time %', 'Avg Lead (days)', 'Avg Transit (days)', 'Status', '', '']])
    .setBackground(C.ink).setFontColor('#ffffff').setFontWeight('bold').setFontSize(9).setWrap(true);
  dash.setRowHeight(L.TABLE_HEADER_ROW, 34);
  if (n) {
    const body = dash.getRange(L.TABLE_HEADER_ROW + 1, 1, n, L.COLS);
    body.setBackground(C.card).setBorder(false, false, true, false, false, true, C.line, SpreadsheetApp.BorderStyle.SOLID);
    const col = function (c, fmt) { dash.getRange(L.TABLE_HEADER_ROW + 1, c, n, 1).setNumberFormat(fmt).setHorizontalAlignment('right'); };
    col(4, '#,##0'); col(5, '#,##0'); col(6, cur + '#,##0'); col(7, '0.0%'); col(8, '0.0'); col(9, '0.0');
    const otRange = dash.getRange(L.TABLE_HEADER_ROW + 1, 7, n, 1);
    const target = CONFIG.ON_TIME_TARGET;
    dash.setConditionalFormatRules([
      SpreadsheetApp.newConditionalFormatRule().whenNumberLessThan(target)
        .setBackground(C.badBg).setFontColor(C.bad).setRanges([otRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThanOrEqualTo(target)
        .setBackground(C.goodBg).setFontColor(C.good).setRanges([otRange]).build(),
    ]);
  }
  dash.getRange(lastRow, 1, 1, L.COLS).merge().setFontSize(9).setFontColor(C.muted).setWrap(true)
    .setValue('Notes: On-time status comes from the source data (no promised-date column). ' +
      'Lead time = order to delivery; transit = ship to delivery.');
  dash.setRowHeight(lastRow, 34);

  // kolom di luar dashboard disembunyikan
  if (dash.getMaxColumns() > L.COLS) dash.hideColumns(L.COLS + 1, dash.getMaxColumns() - L.COLS);

  renderDashboard_(dash, res, dims, totalRows);
}

/* ------------------------------ grafik ------------------------------ */

function insertCharts_(dash, calc, blocks) {
  const L = CONFIG.LAYOUT, C = CONFIG.COLORS;
  const byId = {};
  blocks.forEach(function (b) { byId[b.id] = b; });

  const specs = [
    { id: 'monthlySpend', type: Charts.ChartType.LINE, title: 'Monthly Spend', colors: [C.primary],
      extra: { curveType: 'function', pointSize: 4 } },
    { id: 'monthlyOnTime', type: Charts.ChartType.LINE, title: 'On-Time Rate by Month', colors: [C.good],
      extra: { curveType: 'function', pointSize: 4, 'vAxis.viewWindow.min': 0, 'vAxis.viewWindow.max': 1 } },
    { id: 'supplierSpend', type: Charts.ChartType.BAR, title: 'Spend by Supplier', colors: [C.primary] },
    { id: 'categoryUnits', type: Charts.ChartType.PIE, title: 'Units Shipped by Category', legend: 'right',
      colors: ['#2563eb', '#0ea5e9', '#06b6d4', '#14b8a6', '#22c55e', '#eab308', '#f97316', '#ef4444', '#a855f7', '#64748b'],
      extra: { pieHole: 0.45, pieSliceText: 'percentage' } },
    { id: 'status', type: Charts.ChartType.PIE, title: 'On-Time vs Late', legend: 'bottom',
      colors: [C.good, C.bad], extra: { pieHole: 0.55, pieSliceText: 'percentage' } },
    { id: 'modeOnTime', type: Charts.ChartType.COLUMN, title: 'On-Time Rate by Shipping Mode', colors: [C.primary],
      extra: { 'vAxis.viewWindow.min': 0, 'vAxis.viewWindow.max': 1 } },
  ];

  specs.forEach(function (s, i) {
    const b = byId[s.id];
    const range = calc.getRange(1, b.col, b.rows.length + 1, 2);
    let builder = dash.newChart()
      .setChartType(s.type)
      .addRange(range)
      .setNumHeaders(1)
      .setPosition(L.CHART_ROWS[Math.floor(i / 2)], i % 2 === 0 ? 1 : 7, 4, 4)
      .setOption('title', s.title)
      .setOption('titleTextStyle.fontSize', 14)
      .setOption('titleTextStyle.bold', true)
      .setOption('width', 520)
      .setOption('height', L.CHART_ROWS_HEIGHT * 21 - 10)
      .setOption('colors', s.colors)
      .setOption('legend.position', s.legend || 'none');
    Object.keys(s.extra || {}).forEach(function (k) { builder = builder.setOption(k, s.extra[k]); });
    dash.insertChart(builder.build());
  });
}
