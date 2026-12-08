# Arsip Media EWS

## Setup staging

1. Buat spreadsheet dan proyek Apps Script baru. Tambahkan `Code.gs`, `Backfill.gs`, `Ingestion.gs`, dan `Relevance.gs`.
2. Atur Script Properties `ARCHIVE_ONLY=true`, `ARCHIVE_SHEET_ID` ke spreadsheet baru, dan `ARCHIVE_API_KEY` ke token acak. Jangan arahkan properti arsip ke Sheet produksi. Pengaturan `SHEET_ID` tidak diperlukan pada deployment khusus arsip.
3. Deploy web app Apps Script. Gunakan URL `/exec` dan token pada menu **Arsip Media**. Token berada dalam memori tab. Jangan memasukkannya ke variabel Vite.
4. Jalankan `installHistoricalBackfillScheduler` dan `installArchiveIncrementalScheduler` dari editor staging. Worker mengambil satu tugas per eksekusi dengan interval lima menit. Antrean inkremental diperiksa setiap jam setelah antrean historis mencapai status terminal, dengan jendela 48 jam. Status gagal dan sebagian tetap tercatat.
5. Antrekan satu bulan dahulu, lalu gunakan **Antrekan sejak Jan 2026** untuk seluruh periode. Periksa status dan ekspor workbook dari dashboard. Antrekan ulang kegagalan setelah kondisi sumber membaik.

`ARCHIVE_SOURCES` opsional menerima JSON array berisi objek `{ "name": "...", "kind": "rss|sitemap|archive|api", "url": "https://..." }`. Untuk sitemap artikel atau indeks HTML gunakan `allowPageFetch: true` setelah memeriksa izin, ketentuan, dan robots.txt penerbit. `articlePattern` memilih path artikel. API JSON menyediakan array `articles` dengan `judul`, `isi`, `link`, `published`, `media`, dan `wartawan`; `eventDate` opsional. Gunakan endpoint yang memang diperuntukkan bagi akses tersebut. URL pengalihan, sitemap index, halaman berproteksi, dan hasil Google tanpa URL penerbit perlu penanganan sumber tersendiri. Indeks dapat dibatasi atau berubah selama pengambilan.

Impor .xlsx membaca tab Artikel atau tab pertama. Kolom minimal Judul dan URL, dengan metadata tambahan sesuai ekspor. Entri dimasukkan ke arsip append-only dan diberi status kandidat. Catatan monitoring lama tetap berada di sumber asalnya. Analisis ditandai menunggu pada kandidat yang lolos; pemanggilan model belum diaktifkan.

## Cakupan uji 2026

| Bulan | Sumber | URL dan metadata yang diperiksa | Hasil |
| --- | --- | --- | --- |
| Januari | detikSumbagsel | [Pemberitaan pasir timah](https://www.detik.com/sumbagsel/hukum-dan-kriminal/d-8307957/satgas-halilintar-bea-cukai-gagalkan-penyelundupan-25-ton-pasir-timah), 15 Januari 06.40 WIB, Deni Wahyono | Relevan; tanggal kejadian tidak diisi karena tahun di artikel tidak konsisten |
| Februari | RRI Sungailiat | [Penindakan 8.100 batang](https://rri.co.id/sungailiat/regional/2156147/bea-cukai-pangkalpinang-amankan-8-100-batang-rokok-ilegal), 3 Februari 14.07 WIB, Deby Nirwandi | Relevan; media publik |
| Juli | Bea Cukai Pangkalpinang | [Koordinasi dengan Pemkab Bangka Tengah](https://pangkalpinang.beacukai.go.id/berita/bea-cukai-pangkalpinang-dan-pemkab-bangka-tengah-perkuat-pemberantasan-rokok-ilegal), 6 Juli 11.15.57 WIB | Relevan; publikasi pemerintah; pengujian membedakan tanggal kegiatan 1 Juli |
| Maret–Juni, Agustus–Desember | Seluruh sumber | Belum dijalankan sebagai batch staging | Cakupan belum terukur |

Metadata sampel diperiksa pada halaman publik. Tes menjalankan normalisasi dan keputusan pada data sampel. Pengujian ini belum mencakup eksekusi antrean di deployment staging atau inventaris lengkap setiap bulan. Tab Cakupan Bulanan, Sumber, dan Log menunjukkan pekerjaan yang dijalankan saat staging aktif. Status indeks diperiksa merujuk pada hasil yang dikembalikan kanal.
