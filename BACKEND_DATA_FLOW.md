# Backend Google Sheet EWS

## Pengumpulan RSS V2

Tambahkan `Code.gs`, `Relevance.gs`, dan `Ingestion.gs` ke proyek Apps Script yang sama. Atur `SHEET_ID`, lalu jalankan `collectNews` pada Sheet uji. Periksa tab Berita dan log Executions sebelum menjalankan `installNewsScheduler` dengan akun pemilik trigger dan membuat versi deployment web app baru.

- `NEWS_INTERVAL_HOURS` default 1. Pilihan 1, 2, 4, 6, 8, atau 12 jam. Jalankan ulang installer setelah mengubah interval.
- `NEWS_FEEDS` opsional, berupa JSON array maksimal 10 objek `{"name":"Nama media","url":"https://media.example/feed/"}`. Gunakan URL akhir RSS/Atom publik yang diizinkan penerbit. Bila kosong, konfigurasi default menggunakan Google News RSS.
- Setiap eksekusi memeriksa ulang 48 jam terakhir dan menulis maksimal 100 artikel. Entri tanpa tanggal tetap dapat ditinjau dengan kolom tanggal terbit kosong. Tautan agregator disimpan sebagaimana diberikan feed.
- Deduplikasi memakai URL tanpa parameter pelacakan dan judul ternormalisasi per penerbit. Log Executions memuat keputusan penolakan dan kegagalan per sumber.
- `API_KEY` wajib untuk POST lama, dikirim melalui body oleh pemanggil tepercaya. Endpoint GET publik hanya untuk artikel publik. Catatan kerja dan riwayat dari UI saat ini berada di browser petugas.
- `UrlFetchApp` mengendalikan timeout per request. Kolektor membatasi anggaran antar-request dan mencoba ulang sekali untuk kegagalan jaringan atau HTTP 5xx.

Aplikasi membaca satu tab utama bernama `Berita`. Workbook Excel lama boleh tetap dipakai sebagai arsip per tahun, tetapi backend aplikasi lebih stabil jika data digabung dan dinormalisasi ke satu tabel.

Kolom minimum tab `Berita`:

`id`, `no`, `tanggal`, `tanggal_iso`, `tahun`, `bulan`, `sumber`, `kategori`, `media`, `wartawan`, `isi`, `tone`, `link_pdf`, `link`, `rekomendasi`, `status`, `source_upload`, `sender`, `created_at`, `updated_at`.

Aturan backend:

- `tanggal_iso` memakai format `yyyy-mm-dd` agar sort dan filter tanggal akurat.
- Data selalu dikirim dari yang terbaru berdasarkan `tanggal_terbit`, lalu `updated_at`.
- Endpoint mendukung filter `year`/`tahun`, `month`/`bulan`, `date`, `dateFrom`, dan `dateTo`.
- Import tulis lewat `POST` sebaiknya memakai Script Properties `API_KEY`; jangan simpan token rahasia di frontend GitHub Pages.
- Berita dari scraping atau chat wartawan ditolak jika tidak menyebut konteks Bea Cukai Pangkalpinang/Bangka Belitung atau isu kepabeanan/cukai yang berhubungan dengan wilayah kerja.

File `apps-script/Code.gs` adalah referensi backend untuk ditempel ke Google Apps Script yang terhubung ke spreadsheet. Set Script Properties berikut sebelum deploy production:

- `SHEET_ID`: ID spreadsheet Google Sheet.
- `SHEET_NAME`: `Berita` jika memakai nama default.
- `API_KEY`: token rahasia untuk operasi `POST`/import.


## Perbaikan tanggal published

Jika data lama terlanjur memakai tanggal scraping sebagai tanggal terbit, jalankan fungsi
epairPublishedDates(50) dari Apps Script editor. Fungsi ini mencari baris yang tanggalnya mencurigakan, mengambil metadata datePublished/tanggal artikel dari URL berita, lalu memperbarui 	anggal, 	anggal_iso, 	ahun, dan ulan. 	anggal_scraping tetap dipertahankan sebagai tanggal import/scraping.
