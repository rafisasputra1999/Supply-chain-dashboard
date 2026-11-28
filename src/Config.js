/**
 * Konfigurasi terpusat. Ubah nama sheet, target, mata uang, dan layout di sini,
 * bukan di logika. (Apps Script: semua file berbagi satu scope global,
 * jadi tidak ada import/export.)
 */
const CONFIG = {
  SHEETS: { RAW: 'Raw', DATA: 'Data', CALC: 'Calc', DASHBOARD: 'Dashboard' },

  // Header wajib di sheet Raw. Urutan kolom bebas, nama harus sama (tidak peka huruf besar/kecil).
  REQUIRED_HEADERS: [
    'Shipment ID', 'Order Date', 'Supplier Name', 'Product Category', 'Quantity',
    'Total Cost', 'Ship Date', 'Delivery Date', 'Shipping Carrier', 'Shipping Mode',
    'On-Time Delivery',
  ],

  ALL: 'All',
  ON_TIME_TARGET: 0.9, // asumsi: 90%. Ubah sesuai SLA perusahaan.
  CURRENCY: '$',       // data tidak menyebut mata uang; ganti ke 'Rp ' bila perlu.
  FONT: 'Roboto',

  // key = nama field pada objek baris; dim = daftar opsi di getDimensions(); col = kolom dropdown
  FILTERS: [
    { key: 'year',     dim: 'years',      label: 'ORDER YEAR', col: 1 },
    { key: 'supplier', dim: 'suppliers',  label: 'SUPPLIER',   col: 3 },
    { key: 'category', dim: 'categories', label: 'CATEGORY',   col: 5 },
    { key: 'carrier',  dim: 'carriers',   label: 'CARRIER',    col: 7 },
    { key: 'mode',     dim: 'modes',      label: 'SHIP MODE',  col: 9 },
  ],

  LAYOUT: {
    COLS: 12,
    COL_WIDTH: 88,
    TITLE_ROW: 1,
    SUBTITLE_ROW: 2,
    FILTER_LABEL_ROW: 4,
    FILTER_ROW: 5,
    RESET_COL: 11,
    KPI_ROW: 7,                 // 7 = label, 8 = nilai, 9 = catatan
    CHART_ROWS: [11, 27, 43],   // baris awal tiap baris grafik (2 grafik per baris)
    CHART_ROWS_HEIGHT: 15,
    TABLE_TITLE_ROW: 59,
    TABLE_HEADER_ROW: 60,
  },

  COLORS: {
    ink: '#0f172a', muted: '#64748b', bg: '#f1f5f9', card: '#ffffff', line: '#e2e8f0',
    primary: '#2563eb', good: '#16a34a', bad: '#dc2626', goodBg: '#dcfce7', badBg: '#fee2e2',
  },
};
