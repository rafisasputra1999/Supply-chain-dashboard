/**
 * Mock Google Sheets minimal untuk menjalankan kode src/ di Node.
 * - Nilai sel disimpan sungguhan (setValues/getValues) dan setValues memeriksa
 *   dimensi seperti API asli, jadi salah hitung baris/kolom akan ketahuan.
 * - Method format/tampilan (setBackground, merge, dll.) diterima tanpa efek.
 * Yang TIDAK bisa diuji di sini: apakah nama method/opsi valid di Apps Script asli.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// objek yang menerima method apa pun dan mengembalikan dirinya (chaining)
function fluent(target) {
  const p = new Proxy(target, {
    get(t, prop) {
      if (prop in t) return typeof t[prop] === 'function' ? t[prop].bind(p) : t[prop];
      if (typeof prop === 'symbol' || prop === 'then') return undefined;
      return () => p;
    },
  });
  return p;
}

class MockSheet {
  constructor(name) {
    this.name = name; this.cells = new Map(); this.charts = [];
    this.hidden = false; this.rules = []; this.validations = []; this.checkboxes = []; this.merges = [];
  }
  getName() { return this.name; }
  getMaxRows() { return 1000; }
  getMaxColumns() { return 26; }
  getLastRow() {
    let m = 0;
    for (const [k, v] of this.cells) if (v !== '' && v != null) m = Math.max(m, Number(k.split(',')[0]));
    return m;
  }
  getLastColumn() {
    let m = 0;
    for (const [k, v] of this.cells) if (v !== '' && v != null) m = Math.max(m, Number(k.split(',')[1]));
    return m;
  }
  getRange(r, c, nr = 1, nc = 1) { return makeRange(this, r, c, nr, nc); }
  getDataRange() { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  clear() { this.cells.clear(); return this; }
  getCharts() { return this.charts.slice(); }
  removeChart(c) { this.charts = this.charts.filter(x => x !== c); }
  insertChart(c) { this.charts.push(c); }
  newChart() { return chartBuilder(); }
  setConditionalFormatRules(r) { this.rules = r; }
  hideSheet() { this.hidden = true; }
  cell(r, c) { const v = this.cells.get(r + ',' + c); return v === undefined ? '' : v; }
}

function makeRange(sheet, r, c, nr, nc) {
  const each = (fn) => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) fn(r + i, c + j, i, j); };
  const t = {
    __desc: { sheet: sheet.name, r, c, nr, nc },
    getSheet: () => sheet, getRow: () => r, getColumn: () => c,
    getNumRows: () => nr, getNumColumns: () => nc,
    getValues() { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push(sheet.cell(r + i, c + j)); out.push(row); } return out; },
    getValue() { return sheet.cell(r, c); },
    setValues(vals) {
      if (vals.length !== nr || vals.some(row => row.length !== nc)) {
        throw new Error(`setValues dimensi salah di ${sheet.name} (${r},${c}): range ${nr}x${nc}, data ${vals.length}x${vals[0] && vals[0].length}`);
      }
      each((rr, cc, i, j) => sheet.cells.set(rr + ',' + cc, vals[i][j]));
      return p;
    },
    setValue(v) { each((rr, cc) => sheet.cells.set(rr + ',' + cc, v)); return p; },
    clear() { each((rr, cc) => sheet.cells.delete(rr + ',' + cc)); return p; },
    merge() { sheet.merges.push([r, c, nr, nc]); return p; },
    setDataValidation(rule) { sheet.validations.push({ r, c, rule }); return p; },
    insertCheckboxes() { sheet.checkboxes.push([r, c]); return p; },
  };
  const p = fluent(t);
  return p;
}

function chartBuilder() {
  const spec = { options: {}, ranges: [] };
  const t = {
    setChartType(x) { spec.type = x; return p; },
    addRange(rg) { spec.ranges.push(rg.__desc); return p; },
    setNumHeaders(n) { spec.headers = n; return p; },
    setPosition(...a) { spec.position = a; return p; },
    setOption(k, v) { spec.options[k] = v; return p; },
    build() { return spec; },
  };
  const p = fluent(t);
  return p;
}

function createEnv(rawValues) {
  const sheets = new Map();
  const log = { alerts: [], toasts: [], active: null };
  const ss = fluent({
    getSheetByName: (n) => sheets.get(n) || null,
    insertSheet: (n) => { const s = fluent(new MockSheet(n)); sheets.set(n, s); return s; },
    getSpreadsheetTimeZone: () => 'Asia/Makassar',
    toast: (m) => { log.toasts.push(m); },
    setActiveSheet: (s) => { log.active = s.name; },
  });
  const raw = fluent(new MockSheet('Raw')); sheets.set('Raw', raw);
  raw.getRange(1, 1, rawValues.length, rawValues[0].length).setValues(rawValues);

  const builder = (build) => { const spec = {}; const t = Object.assign({ build: () => spec }, build(spec)); const p = fluent(t); return p; };
  const globals = {
    console,
    SpreadsheetApp: {
      getActive: () => ss,
      getUi: () => fluent({ alert: (m) => { log.alerts.push(m); }, createMenu: () => fluent({}) }),
      newDataValidation: () => { const s = {}; const p = fluent({ requireValueInList(l) { s.list = l; return p; }, build: () => s }); return p; },
      newConditionalFormatRule: () => { const s = {}; const p = fluent({ whenNumberLessThan(n) { s.lt = n; return p; }, whenNumberGreaterThanOrEqualTo(n) { s.gte = n; return p; }, build: () => s }); return p; },
      BorderStyle: { SOLID: 'SOLID' },
    },
    Charts: { ChartType: new Proxy({}, { get: (_, k) => String(k) }) },
    Utilities: {
      formatDate(d, tz, pattern) {
        const iso = d.toISOString();
        if (pattern === 'yyyy-MM-dd') return iso.slice(0, 10);
        if (pattern === 'yyyy-MM-dd HH:mm') return iso.slice(0, 10) + ' ' + iso.slice(11, 16);
        throw new Error('pola tidak dikenal: ' + pattern);
      },
    },
  };
  return { sheets, log, globals };
}

/** Muat semua file src/ ke satu scope global, seperti Apps Script. */
function loadProject(globals) {
  const ctx = vm.createContext(globals);
  const files = ['Config.js', 'Etl.js', 'Analytics.js', 'Dashboard.js', 'Main.js'];
  const src = files.map(f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')).join('\n;\n');
  vm.runInContext(src, ctx, { filename: 'src/bundle.js' });
  return ctx;
}

/** CSV -> nilai seperti hasil getValues() setelah import (tanggal jadi Date, angka jadi number). */
function csvToSheetValues(file) {
  const lines = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
  const header = lines[0].split(',');
  const dateCols = ['Order Date', 'Ship Date', 'Delivery Date'].map(h => header.indexOf(h));
  const numCols = ['Quantity', 'Total Cost'].map(h => header.indexOf(h));
  const rows = lines.slice(1).map(l => l.split(',').map((v, i) =>
    dateCols.includes(i) ? new Date(v + 'T00:00:00Z') : numCols.includes(i) ? Number(v) : v));
  return [header, ...rows];
}

module.exports = { createEnv, loadProject, csvToSheetValues };
