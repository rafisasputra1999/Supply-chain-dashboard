# Supply Chain Dashboard (Google Sheets + Apps Script)

Dashboard analitik pengiriman supplier yang dibangun penuh dari kode: data mentah (CSV) dibersihkan oleh script,
diagregasi, lalu ditampilkan sebagai dashboard interaktif di Google Sheets (KPI, 6 grafik, filter dropdown, scorecard supplier).

```
Raw (CSV import) --cleanRows--> Data --computeDashboard--> Calc (sumber grafik) --> Dashboard
                                                  ^
                              dropdown filter di Dashboard memicu onEdit
```

## Struktur repo

```
src/
  appsscript.json   manifest (runtime V8, timezone)
  Config.js         semua pengaturan: nama sheet, target on-time, mata uang, layout, warna
  Etl.js            pembersihan data Raw -> Data (validasi, duplikat, tanggal, durasi)
  Analytics.js      agregasi KPI/grafik (fungsi murni, tanpa Sheets API)
  Dashboard.js      sheet Calc, layout Dashboard, grafik, tabel scorecard
  Main.js           menu, refreshAll, trigger onEdit untuk filter
data/supply_chain.csv   1.000 baris pengiriman (tanggal format ISO)
test/                   tes Node + mock Sheets + angka acuan dari pandas
```

## Setup (sekali saja)

1. Install tools: `npm i -g @google/clasp` lalu `npm install` (untuk autocomplete di VS Code).
2. Aktifkan Apps Script API di https://script.google.com/home/usersettings
3. `clasp login`
4. Buat Google Sheet kosong, lalu **Extensions > Apps Script**. Buka **Project Settings** dan salin **Script ID**.
5. Salin `.clasp.json.example` menjadi `.clasp.json`, isi `scriptId` (file ini di-gitignore).
6. `npm run push` (atau `clasp push -f`) untuk mengirim isi `src/` ke project Apps Script.
7. Di Google Sheet: **File > Import > Upload** `data/supply_chain.csv`, pilih **Insert new sheet(s)**,
   lalu ganti nama sheet hasil import menjadi **`Raw`**.
8. Reload sheet, buka menu **Supply Chain > Refresh data & dashboard**, izinkan otorisasi saat diminta.

Sheet `Dashboard`, `Data`, dan `Calc` (tersembunyi) dibuat otomatis.

## Cara pakai

- **Filter**: ubah dropdown (Order Year, Supplier, Category, Carrier, Ship Mode) di baris atas Dashboard. KPI, grafik, dan tabel
  ikut berubah. Centang kotak **RESET** untuk kembali ke All.
- **Data baru**: tempel/ganti isi sheet `Raw` (header harus sama, urutan kolom bebas), lalu jalankan **Refresh data & dashboard**.
  Refresh penuh juga mereset filter ke All.
- **Pengaturan**: ubah `src/Config.js` (target on-time `ON_TIME_TARGET`, `CURRENCY`, warna, nama sheet).

## Alur kerja Git

```
git init && git add . && git commit -m "Supply chain dashboard"
git remote add origin <url-repo> && git push -u origin main
```

Setelah mengubah kode: `npm test` lalu `npm run push`.

## Nilai acuan (untuk memeriksa dashboard tanpa filter)

| KPI | Nilai |
|---|---|
| Total shipments | 1,000 |
| Total spend | 8,275,966.82 |
| Units shipped | 2,398,051 |
| On-time rate | 79.7% |
| Avg lead time (order → delivery) | 11.6 hari |
| Avg transit (ship → delivery) | 9.5 hari |

Jika angka di sheet berbeda, kemungkinan ada baris yang dibuang saat pembersihan. Pesan ringkasannya muncul sebagai notifikasi setelah refresh.

## Asumsi dan keterbatasan

- Data tidak punya kolom tanggal janji kirim, jadi **status On-Time diambil apa adanya dari kolom `On-Time Delivery`**; keterlambatan tidak bisa dihitung dalam hari.
- Mata uang tidak disebutkan di data; default `$`. Ganti di `Config.js`.
- Target on-time 90% adalah asumsi, bukan dari data.
- Tanggal harus format ISO (`yyyy-mm-dd`) atau tanggal asli Sheets. Format ambigu seperti `01/02/2024` tidak diterima (dihitung sebagai tanggal tidak valid).
- Baris tidak valid (duplikat ID, tanggal rusak, status tidak dikenal, tanggal tidak berurutan) dibuang dan dihitung, tidak dibuang diam-diam.

## Temuan awal dari data

- Tidak ada supplier yang mencapai target 90% (tertinggi Pacific Supply Co 87.1%, terendah Atlas Manufacturing 66.1%).
- **Mode pengiriman** adalah pendorong utama: Air 100% tepat waktu, Road 80.8%, Rail 69.6%, Sea 61.4%. Perbedaan antar-carrier jauh lebih kecil (77%-81%).

## Pengujian

`npm test` menjalankan seluruh kode `src/` di Node dengan mock Google Sheets, lalu membandingkan KPI, tabel supplier, agregasi bulanan,
dan hasil filter dengan angka dari pandas (`test/make_expected.py`). Yang tidak bisa diuji di sini adalah validitas pemanggilan API Apps Script asli;
lihat bagian Troubleshooting bila ada error saat pertama dijalankan.

## Troubleshooting

- **`clasp push` ditolak**: pastikan Apps Script API aktif dan `rootDir` di `.clasp.json` bernilai `src`.
- **Menu "Supply Chain" tidak muncul**: reload sheet; trigger `onOpen` berjalan saat sheet dibuka.
- **Dropdown tidak mengubah angka**: pastikan sudah menjalankan Refresh sekali (membuat sheet Data dan Calc), dan edit dilakukan manual (trigger sederhana tidak aktif untuk edit lewat script).
- **Grafik tidak muncul / opsi grafik error**: buka Extensions > Apps Script > Executions untuk melihat pesan error dan nama opsi yang ditolak.
