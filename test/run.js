const assert = require('assert');
const path = require('path');
const { createEnv, loadProject, csvToSheetValues } = require('./mock');
const expected = require('./expected.json');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { console.error('  FAIL ' + name + '\n       ' + e.message); process.exitCode = 1; }
}
const near = (a, b, tol = 0.01, label = '') => assert.ok(Math.abs(a - b) <= tol, `${label} ${a} != ${b}`);

const raw = csvToSheetValues(path.join(__dirname, '..', 'data', 'supply_chain.csv'));
const env = createEnv(raw);
const ctx = loadProject(env.globals);
const CONFIG = require('vm').runInContext('CONFIG', ctx);
const L = CONFIG.LAYOUT;

console.log('Pipeline penuh (refreshAll)');
ctx.refreshAll();
const dash = env.sheets.get('Dashboard');
const calc = env.sheets.get('Calc');
const data = env.sheets.get('Data');

const kpiAt = (i) => dash.cell(L.KPI_ROW + 1, 1 + i * 2);

test('tidak ada alert error', () => assert.strictEqual(env.log.alerts.length, 0));
test('Data: 1000 baris + header, 17 kolom', () => {
  assert.strictEqual(data.getLastRow(), 1001);
  assert.strictEqual(data.getLastColumn(), 17);
});
test('Data: tanggal tersimpan sebagai nomor seri (2024-07-06 = 45479)', () => assert.strictEqual(data.cell(2, 2), 45479));
test('Data: bulan tetap teks "yyyy-MM"', () => assert.strictEqual(data.cell(2, 13), '2024-07'));
test('KPI: shipments/spend/units cocok pandas', () => {
  assert.strictEqual(kpiAt(0), expected.overall.shipments);
  near(kpiAt(1), expected.overall.spend, 0.01, 'spend');
  assert.strictEqual(kpiAt(2), expected.overall.qty);
});
test('KPI: on-time, lead time, transit cocok pandas', () => {
  near(kpiAt(3), expected.overall.onTimeRate, 1e-9, 'ontime');
  near(kpiAt(4), expected.overall.avgLead, 1e-9, 'lead');
  near(kpiAt(5), expected.overall.avgTransit, 1e-9, 'transit');
});
test('Scorecard: 15 supplier, urut spend, nilai cocok pandas', () => {
  assert.strictEqual(expected.suppliers.length, 15);
  expected.suppliers.forEach((s, i) => {
    const r = L.TABLE_HEADER_ROW + 1 + i;
    assert.strictEqual(dash.cell(r, 1), s.name, 'urutan baris ' + i);
    assert.strictEqual(dash.cell(r, 4), s.shipments);
    near(dash.cell(r, 6), s.spend, 0.01, s.name + ' spend');
    near(dash.cell(r, 7), s.onTimeRate, 1e-9, s.name + ' ontime');
    near(dash.cell(r, 8), s.avgLead, 1e-9, s.name + ' lead');
  });
});
test('Calc: 24 bulan kontinu, jumlah spend bulanan = total', () => {
  assert.strictEqual(calc.cell(1, 1), 'Month');
  assert.strictEqual(calc.cell(2, 1), expected.months.first);
  assert.strictEqual(calc.cell(1 + expected.months.count, 1), expected.months.last);
  near(calc.cell(2, 2), expected.months.firstSpend, 0.01, 'spend bulan pertama');
  let s = 0; for (let r = 2; r <= 1 + expected.months.count; r++) s += calc.cell(r, 2);
  near(s, expected.overall.spend, 0.05, 'total bulanan');
});
test('Calc: status On-Time + Late = 1000', () => {
  assert.strictEqual(calc.cell(2, 13), 'On-Time');
  assert.strictEqual(calc.cell(2, 14) + calc.cell(3, 14), 1000);
  assert.strictEqual(calc.cell(2, 14), Math.round(expected.overall.onTimeRate * 1000));
});
test('6 grafik terpasang, rentang & posisi benar', () => {
  assert.strictEqual(dash.charts.length, 6);
  dash.charts.forEach((c, i) => {
    assert.strictEqual(c.ranges.length, 1);
    assert.strictEqual(c.ranges[0].sheet, 'Calc');
    assert.strictEqual(c.ranges[0].nc, 2);
    assert.strictEqual(c.headers, 1);
    assert.strictEqual(c.position[0], L.CHART_ROWS[Math.floor(i / 2)]);
    assert.strictEqual(c.position[1], i % 2 === 0 ? 1 : 7);
  });
  assert.strictEqual(dash.charts[0].ranges[0].nr, 1 + 24);   // monthly spend
  assert.strictEqual(dash.charts[2].ranges[0].nr, 1 + 15);   // supplier
  assert.strictEqual(dash.charts[3].ranges[0].nr, 1 + 10);   // category
  assert.strictEqual(dash.charts[4].ranges[0].nr, 1 + 2);    // status
  assert.strictEqual(dash.charts[5].ranges[0].nr, 1 + 4);    // shipping mode
});
test('Dropdown filter: 5 filter, opsi "All" + nilai unik', () => {
  assert.strictEqual(dash.validations.length, 5);
  const byCol = Object.fromEntries(dash.validations.map(v => [v.c, v.rule.list]));
  assert.deepStrictEqual(Array.from(byCol[1]), ['All', '2024', '2025']);
  assert.strictEqual(byCol[3].length, 16);
  assert.strictEqual(byCol[5].length, 11);
});
test('Calc disembunyikan, Dashboard aktif', () => {
  assert.strictEqual(calc.hidden, true);
  assert.strictEqual(env.log.active, 'Dashboard');
});

console.log('Filter interaktif (onEdit)');
const f = expected.filtered;
dash.getRange(L.FILTER_ROW, 1).setValue(f.filters.year);
dash.getRange(L.FILTER_ROW, 3).setValue(f.filters.supplier);
ctx.onEdit({ range: dash.getRange(L.FILTER_ROW, 3) });
test('KPI terfilter (2025 + Summit Electronics) cocok pandas', () => {
  assert.strictEqual(kpiAt(0), f.kpi.shipments);
  near(kpiAt(1), f.kpi.spend, 0.01, 'spend');
  assert.strictEqual(kpiAt(2), f.kpi.qty);
  near(kpiAt(3), f.kpi.onTimeRate, 1e-9, 'ontime');
  near(kpiAt(4), f.kpi.avgLead, 1e-9, 'lead');
  near(kpiAt(5), f.kpi.avgTransit, 1e-9, 'transit');
});
test('Subtitle menampilkan "28 of 1,000"', () => assert.ok(dash.cell(L.SUBTITLE_ROW, 1).includes('28 of 1,000')));
test('Supplier lain jadi 0 shipments, bukan hilang', () => {
  let zero = 0;
  for (let i = 0; i < 15; i++) if (dash.cell(L.TABLE_HEADER_ROW + 1 + i, 4) === 0) zero++;
  assert.strictEqual(zero, 14);
});
test('Edit di sel lain / sheet lain diabaikan', () => {
  const before = kpiAt(0);
  ctx.onEdit({ range: dash.getRange(20, 3) });
  ctx.onEdit({ range: env.sheets.get('Data').getRange(2, 1) });
  assert.strictEqual(kpiAt(0), before);
});
test('Checkbox reset mengembalikan semua filter ke All', () => {
  dash.getRange(L.FILTER_ROW, L.RESET_COL).setValue(true);
  ctx.onEdit({ range: dash.getRange(L.FILTER_ROW, L.RESET_COL) });
  assert.strictEqual(dash.cell(L.FILTER_ROW, 3), 'All');
  assert.strictEqual(dash.cell(L.FILTER_ROW, L.RESET_COL), false);
  assert.strictEqual(kpiAt(0), expected.overall.shipments);
});
test('Kombinasi filter tanpa data -> KPI "-", tidak error', () => {
  dash.getRange(L.FILTER_ROW, 1).setValue('2024');
  dash.getRange(L.FILTER_ROW, 3).setValue('Summit Electronics');
  dash.getRange(L.FILTER_ROW, 5).setValue('Packaging');
  dash.getRange(L.FILTER_ROW, 7).setValue('Local');
  dash.getRange(L.FILTER_ROW, 9).setValue('Sea');
  ctx.onEdit({ range: dash.getRange(L.FILTER_ROW, 9) });
  assert.ok(kpiAt(0) === '-' || kpiAt(0) >= 0);
});

console.log('Ketahanan data (ETL)');
const bad = raw.map(r => r.slice());
bad.push(bad[1].slice());                                     // duplikat ID
const b2 = bad[1].slice(); b2[0] = 'X1'; b2[1] = 'bukan tanggal'; bad.push(b2);   // tanggal rusak
const b3 = bad[1].slice(); b3[0] = 'X2'; b3[6] = new Date('2020-01-01T00:00:00Z'); bad.push(b3); // ship < order
const b4 = bad[1].slice(); b4[0] = 'X3'; b4[10] = 'maybe'; bad.push(b4);           // status aneh
bad.push(new Array(11).fill(''));                             // baris kosong (diabaikan)
test('cleanRows membuang & menghitung baris rusak', () => {
  const r = ctx.cleanRows(bad, d => d.toISOString().slice(0, 10));
  assert.strictEqual(r.rows.length, 1000);
  assert.strictEqual(r.issues.duplicates, 1);
  assert.strictEqual(r.issues.invalidDate, 1);
  assert.strictEqual(r.issues.negativeDuration, 1);
  assert.strictEqual(r.issues.invalidStatus, 1);
  assert.strictEqual(r.issues.total, 1004);
});
test('Header hilang dilaporkan jelas', () => {
  const r = ctx.cleanRows([['Shipment ID', 'Order Date']], d => '');
  assert.ok(r.missingHeaders.includes('Total Cost'));
});
test('Urutan kolom Raw bebas (header dicocokkan lewat nama)', () => {
  const perm = raw.map(r => r.slice().reverse());
  const r = ctx.cleanRows(perm, d => d.toISOString().slice(0, 10));
  assert.strictEqual(r.rows.length, 1000);
});
test('Tanggal berupa teks ISO & nomor seri juga diterima', () => {
  const fmt = d => d.toISOString().slice(0, 10);
  assert.strictEqual(ctx.toIsoDate_('2024-07-06', fmt), '2024-07-06');
  assert.strictEqual(ctx.toIsoDate_(45479, fmt), '2024-07-06');
  assert.strictEqual(ctx.toIsoDate_('2024-02-31', fmt), null);
});

console.log(`\n${passed} tes lulus` + (process.exitCode ? ', ADA YANG GAGAL' : ''));
