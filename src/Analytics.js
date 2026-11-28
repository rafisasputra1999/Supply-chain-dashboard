/**
 * Agregasi untuk dashboard. Semua fungsi di sini MURNI (tanpa SpreadsheetApp)
 * sehingga bisa diuji di Node dan dibandingkan dengan hitungan pandas.
 */

function sum_(arr) { return arr.reduce(function (a, b) { return a + b; }, 0); }
function mean_(arr) { return arr.length ? sum_(arr) / arr.length : null; }
function round2_(n) { return Math.round(n * 100) / 100; }

function monthRange_(minMonth, maxMonth) {
  const out = [];
  let y = Number(minMonth.slice(0, 4));
  let m = Number(minMonth.slice(5, 7));
  const endY = Number(maxMonth.slice(0, 4));
  const endM = Number(maxMonth.slice(5, 7));
  while (y < endY || (y === endY && m <= endM)) {
    out.push(y + '-' + pad2_(m));
    m++;
    if (m > 12) { m = 1; y++; }
  }
  return out;
}

/** Daftar nilai unik (dari data PENUH, bukan data terfilter) untuk dropdown & ukuran tabel. */
function getDimensions(rows) {
  const uniq = function (fn) { return Array.from(new Set(rows.map(fn))); };
  const months = rows.map(function (r) { return r.month; }).sort();
  const dates = rows.map(function (r) { return r.orderDate; }).sort();
  return {
    years: uniq(function (r) { return r.year; }).sort(function (a, b) { return a - b; }),
    months: rows.length ? monthRange_(months[0], months[months.length - 1]) : [],
    suppliers: uniq(function (r) { return r.supplier; }).sort(),
    categories: uniq(function (r) { return r.category; }).sort(),
    carriers: uniq(function (r) { return r.carrier; }).sort(),
    modes: uniq(function (r) { return r.mode; }).sort(),
    minDate: rows.length ? dates[0] : '',
    maxDate: rows.length ? dates[dates.length - 1] : '',
  };
}

function applyFilters_(rows, filters) {
  return rows.filter(function (r) {
    return CONFIG.FILTERS.every(function (f) {
      const v = filters[f.key];
      if (v === undefined || v === null || v === '' || String(v) === CONFIG.ALL) return true;
      return String(r[f.key]) === String(v);
    });
  });
}

function summarize_(rs) {
  const n = rs.length;
  const onTime = rs.filter(function (r) { return r.onTime; }).length;
  return {
    shipments: n,
    spend: sum_(rs.map(function (r) { return r.cost; })),
    qty: sum_(rs.map(function (r) { return r.qty; })),
    onTimeCount: onTime,
    lateCount: n - onTime,
    onTimeRate: n ? onTime / n : null,
    avgLead: mean_(rs.map(function (r) { return r.leadDays; })),
    avgTransit: mean_(rs.map(function (r) { return r.transitDays; })),
  };
}

function groupBy_(rs, keyFn) {
  const m = new Map();
  rs.forEach(function (r) {
    const k = keyFn(r);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  });
  return m;
}

/**
 * Hitung semua angka dashboard untuk satu kombinasi filter.
 * Dimensi tanpa data tetap muncul dengan nilai 0/null supaya ukuran tabel stabil.
 */
function computeDashboard(rows, filters, dims) {
  const f = applyFilters_(rows, filters);
  const rowsFor = function (map, key) { return map.get(key) || []; };

  const byMonth = groupBy_(f, function (r) { return r.month; });
  const bySupplier = groupBy_(f, function (r) { return r.supplier; });
  const byCategory = groupBy_(f, function (r) { return r.category; });
  const byCarrier = groupBy_(f, function (r) { return r.carrier; });
  const byMode = groupBy_(f, function (r) { return r.mode; });

  const named = function (list, map) {
    return list.map(function (name) { return Object.assign({ name: name }, summarize_(rowsFor(map, name))); });
  };
  const kpi = summarize_(f);

  return {
    kpi: kpi,
    filteredCount: f.length,
    monthly: dims.months.map(function (m) { return Object.assign({ month: m }, summarize_(rowsFor(byMonth, m))); }),
    suppliers: named(dims.suppliers, bySupplier).sort(function (a, b) { return b.spend - a.spend || a.name.localeCompare(b.name); }),
    categories: named(dims.categories, byCategory).sort(function (a, b) { return b.qty - a.qty || a.name.localeCompare(b.name); }),
    carriers: named(dims.carriers, byCarrier),
    modes: named(dims.modes, byMode),
    status: [
      { label: 'On-Time', value: kpi.onTimeCount },
      { label: 'Late', value: kpi.lateCount },
    ],
  };
}
