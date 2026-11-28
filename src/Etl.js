/**
 * ETL: sheet "Raw" -> baris bersih -> sheet "Data".
 * Fungsi bertanda tanpa akses SpreadsheetApp (cleanRows, toIsoDate_, dst.)
 * adalah fungsi murni sehingga bisa diuji di Node (lihat folder test/).
 */

// Urutan kolom sheet "Data". type: date | text | (default)
const DATA_COLUMNS = [
  { key: 'id',           header: 'Shipment ID' },
  { key: 'orderDate',    header: 'Order Date', type: 'date' },
  { key: 'supplier',     header: 'Supplier Name' },
  { key: 'category',     header: 'Product Category' },
  { key: 'qty',          header: 'Quantity', fmt: '#,##0' },
  { key: 'cost',         header: 'Total Cost', fmt: '#,##0.00' },
  { key: 'shipDate',     header: 'Ship Date', type: 'date' },
  { key: 'deliveryDate', header: 'Delivery Date', type: 'date' },
  { key: 'carrier',      header: 'Shipping Carrier' },
  { key: 'mode',         header: 'Shipping Mode' },
  { key: 'onTime',       header: 'On-Time Delivery', type: 'bool' },
  { key: 'year',         header: 'Order Year', fmt: '0' },
  { key: 'month',        header: 'Order Month', type: 'text' },   // teks 'yyyy-MM'
  { key: 'processDays',  header: 'Processing Days', fmt: '0' },   // order -> ship
  { key: 'transitDays',  header: 'Transit Days', fmt: '0' },      // ship -> delivery
  { key: 'leadDays',     header: 'Lead Time Days', fmt: '0' },    // order -> delivery
  { key: 'unitCost',     header: 'Unit Cost', fmt: '#,##0.00' },
];

function normalizeKey_(s) {
  return String(s === null || s === undefined ? '' : s).trim().toLowerCase();
}

function pad2_(n) { return n < 10 ? '0' + n : String(n); }

function isoFromParts_(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return y + '-' + pad2_(m) + '-' + pad2_(d);
}

/** 'yyyy-mm-dd' -> nomor seri Sheets (hari sejak 1899-12-30). */
function isoToSerial_(iso) {
  const p = iso.split('-').map(Number);
  return Date.UTC(p[0], p[1] - 1, p[2]) / 86400000 + 25569;
}

function dayDiff_(fromIso, toIso) {
  return Math.round(isoToSerial_(toIso) - isoToSerial_(fromIso));
}

/**
 * Terima Date | nomor seri | string 'yyyy-mm-dd'. Kembalikan 'yyyy-mm-dd' atau null.
 * formatDate(Date) -> 'yyyy-mm-dd' dalam zona waktu spreadsheet (diinjeksi agar
 * tanggal tidak bergeser sehari bila zona script berbeda dari zona spreadsheet).
 */
function toIsoDate_(v, formatDate) {
  if (v === null || v === undefined || v === '') return null;
  if (Object.prototype.toString.call(v) === '[object Date]') {
    return isNaN(v.getTime()) ? null : formatDate(v);
  }
  if (typeof v === 'number') {
    if (!isFinite(v) || v <= 0) return null;
    return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  }
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(v).trim());
  return m ? isoFromParts_(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

function toNumber_(v) {
  if (typeof v === 'number') return v;
  if (v === null || v === undefined) return NaN;
  const s = String(v).trim().replace(/[\s,$]/g, '');
  return s === '' ? NaN : Number(s);
}

function parseOnTime_(v) {
  if (v === true) return true;
  if (v === false) return false;
  const s = normalizeKey_(v);
  if (['yes', 'y', 'true', '1', 'on-time', 'on time'].indexOf(s) >= 0) return true;
  if (['no', 'n', 'false', '0', 'late'].indexOf(s) >= 0) return false;
  return null;
}

/**
 * Bersihkan hasil getValues() dari sheet Raw.
 * Baris yang tidak valid dibuang dan dihitung di `issues` (tidak diam-diam hilang).
 * @return {{rows: Object[], issues: Object, missingHeaders: string[]}}
 */
function cleanRows(values, formatDate) {
  const issues = {
    total: 0, kept: 0, duplicates: 0, missingText: 0,
    invalidDate: 0, invalidNumber: 0, invalidStatus: 0, negativeDuration: 0,
  };
  const required = CONFIG.REQUIRED_HEADERS;
  if (!values || values.length === 0) return { rows: [], issues: issues, missingHeaders: required.slice() };

  const idx = Object.create(null);
  values[0].forEach(function (h, i) {
    const k = normalizeKey_(h);
    if (k && !(k in idx)) idx[k] = i;
  });
  const missingHeaders = required.filter(function (h) { return !(normalizeKey_(h) in idx); });
  if (missingHeaders.length) return { rows: [], issues: issues, missingHeaders: missingHeaders };

  const at = function (r, h) { return r[idx[normalizeKey_(h)]]; };
  const str = function (v) { return v === null || v === undefined ? '' : String(v).trim(); };
  const seen = new Set();
  const rows = [];

  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    if (r.every(function (c) { return c === '' || c === null || c === undefined; })) continue;
    issues.total++;

    const id = str(at(r, 'Shipment ID'));
    const supplier = str(at(r, 'Supplier Name'));
    const category = str(at(r, 'Product Category'));
    const carrier = str(at(r, 'Shipping Carrier'));
    const mode = str(at(r, 'Shipping Mode'));
    if (!id || !supplier || !category || !carrier || !mode) { issues.missingText++; continue; }
    if (seen.has(id)) { issues.duplicates++; continue; }

    const orderDate = toIsoDate_(at(r, 'Order Date'), formatDate);
    const shipDate = toIsoDate_(at(r, 'Ship Date'), formatDate);
    const deliveryDate = toIsoDate_(at(r, 'Delivery Date'), formatDate);
    if (!orderDate || !shipDate || !deliveryDate) { issues.invalidDate++; continue; }

    const qty = toNumber_(at(r, 'Quantity'));
    const cost = toNumber_(at(r, 'Total Cost'));
    if (!isFinite(qty) || !isFinite(cost) || qty < 0 || cost < 0) { issues.invalidNumber++; continue; }

    const onTime = parseOnTime_(at(r, 'On-Time Delivery'));
    if (onTime === null) { issues.invalidStatus++; continue; }

    const processDays = dayDiff_(orderDate, shipDate);
    const transitDays = dayDiff_(shipDate, deliveryDate);
    if (processDays < 0 || transitDays < 0) { issues.negativeDuration++; continue; }

    seen.add(id);
    rows.push({
      id: id, orderDate: orderDate, supplier: supplier, category: category,
      qty: qty, cost: cost, shipDate: shipDate, deliveryDate: deliveryDate,
      carrier: carrier, mode: mode, onTime: onTime,
      year: Number(orderDate.slice(0, 4)), month: orderDate.slice(0, 7),
      processDays: processDays, transitDays: transitDays, leadDays: processDays + transitDays,
      unitCost: qty > 0 ? cost / qty : null,
    });
  }
  issues.kept = rows.length;
  return { rows: rows, issues: issues, missingHeaders: [] };
}

/** Ringkasan masalah data dalam bahasa Indonesia (untuk dialog). */
function describeIssues_(issues) {
  const parts = [];
  if (issues.duplicates) parts.push(issues.duplicates + ' duplikat Shipment ID');
  if (issues.missingText) parts.push(issues.missingText + ' baris teks kosong');
  if (issues.invalidDate) parts.push(issues.invalidDate + ' tanggal tidak valid');
  if (issues.invalidNumber) parts.push(issues.invalidNumber + ' angka tidak valid');
  if (issues.invalidStatus) parts.push(issues.invalidStatus + ' status On-Time tidak dikenali');
  if (issues.negativeDuration) parts.push(issues.negativeDuration + ' tanggal tidak berurutan');
  return parts.length ? 'Dibuang: ' + parts.join(', ') + '.' : 'Semua baris valid.';
}

/** Objek baris -> array nilai untuk sheet Data (tanggal jadi nomor seri). */
function rowToValues_(r) {
  return DATA_COLUMNS.map(function (c) {
    const v = r[c.key];
    if (c.type === 'date') return isoToSerial_(v);
    if (c.type === 'bool') return v ? 'Yes' : 'No';
    return v === null || v === undefined ? '' : v;
  });
}

/** Array nilai sheet Data -> objek baris (kebalikan rowToValues_). */
function valuesToRow_(vals, formatDate) {
  const r = {};
  DATA_COLUMNS.forEach(function (c, i) {
    const v = vals[i];
    if (c.type === 'date') r[c.key] = toIsoDate_(v, formatDate);
    else if (c.type === 'bool') r[c.key] = String(v) === 'Yes';
    else if (c.type === 'text') {
      r[c.key] = Object.prototype.toString.call(v) === '[object Date]' ? formatDate(v).slice(0, 7) : String(v);
    } else if (c.key === 'unitCost') r[c.key] = v === '' ? null : Number(v);
    else if (['qty', 'cost', 'year', 'processDays', 'transitDays', 'leadDays'].indexOf(c.key) >= 0) r[c.key] = Number(v);
    else r[c.key] = String(v);
  });
  return r;
}

function readDataRows_(ss, formatDate) {
  const sh = ss.getSheetByName(CONFIG.SHEETS.DATA);
  if (!sh || sh.getLastRow() < 2) return [];
  const vals = sh.getRange(2, 1, sh.getLastRow() - 1, DATA_COLUMNS.length).getValues();
  return vals.map(function (v) { return valuesToRow_(v, formatDate); });
}

function ensureSheet_(ss, name) {
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

/** Tulis sheet "Data". Format kolom diatur SEBELUM nilai ditulis supaya '2024-07' tetap teks. */
function writeDataSheet_(ss, rows) {
  const sh = ensureSheet_(ss, CONFIG.SHEETS.DATA);
  sh.clear();
  const n = rows.length;
  const header = sh.getRange(1, 1, 1, DATA_COLUMNS.length);
  header.setValues([DATA_COLUMNS.map(function (c) { return c.header; })])
    .setFontWeight('bold').setBackground(CONFIG.COLORS.ink).setFontColor('#ffffff');
  if (n) {
    DATA_COLUMNS.forEach(function (c, i) {
      const fmt = c.type === 'date' ? 'yyyy-mm-dd' : c.type === 'text' ? '@' : c.fmt;
      if (fmt) sh.getRange(2, i + 1, n, 1).setNumberFormat(fmt);
    });
    sh.getRange(2, 1, n, DATA_COLUMNS.length).setValues(rows.map(rowToValues_));
  }
  sh.setFrozenRows(1);
  sh.autoResizeColumns(1, DATA_COLUMNS.length);
  return sh;
}
