# AGENTS.md — Manufacturing & Inventory ERP (`luasdzatzali-hue/erp`)

Panduan arsitektur, ergonomi antarmuka, dan aturan rekayasa perangkat lunak wajib bagi agen AI (OpenCode) saat membaca, mengaudit, atau memodifikasi kode di repositori ini.

## 1. Gambaran Sistem & Stack Teknologi
- **Domain:** Sistem Manajemen Produksi & Inventori Real-Time (Central Kitchen & Wineroto).
- **Frontend:** React + TypeScript (Vite), Tailwind CSS.
- **Backend & Database:** Firebase Authentication (Google Sign-In), Cloud Firestore, Firebase Cloud Functions (TypeScript).
- **Deployment & CI/CD:** GitHub (`luasdzatzali-hue/erp`) terhubung otomatis ke Vercel (Preview & Production).

## 2. Standar Ergonomi & Desain UI/UX (Wajib Dipatuhi)
1. **Operator Lantai Produksi (Smartphone & Tablet < 14 inci):**
   - Wajib menerapkan pola **Hub-and-Spoke** berbasis modal *popup* yang bersih dan minim *scrolling* vertikal.
   - Ukuran tombol sentuh (*touch target*) minimal `44px × 44px` dengan kontras tinggi.
   - Pisahkan navigasi utama (Header) dan kontrol panel tangki WIP (ikon ⚙️) ke dalam modal/drawer ringkas agar layar utama tetap fokus pada input produksi aktif.
2. **Supervisor & Administrator (Monitor Desktop ≥ 14 inci):**
   - Wajib menggunakan tata letak **Multi-Panel** (dashboard analitik paralel, tabel rekonsiliasi varians, dan panel audit tanpa perlu buka-tutup banyak modal).

## 3. Logika Bisnis & Integritas Data Manufaktur
- **Multi-Level BOM & Konversi Reject:** Jaga hierarki perhitungan **SKU Finished Goods → WIP Level 1 (Mesin Lini) → WIP Level 2 (Resep Central Kitchen)**. Konversi *reject* WIP ke ekuivalen *Finished Goods* (upward conversion) dan pengurangan stok otomatis (*backflushing*) saat *shift* disubmit harus akurat dan deterministik.
- **Inventori & Serah Terima Shift:** Terapkan pelacakan **FIFO** pada modul *Inbound Warehouse* dan pemisahan navigasi antara saldo stok gudang dengan pemakaian lini. Dukung pencatatan level tangki manual (*holding tank*, seperti tangki *coating* cokelat) beserta audit serah terima antar-*shift* dan pencatatan *reject* per 2 jam / akhir *shift*.
- **Analitik OEE (Six Big Losses):** Pastikan kalkulasi OEE membedakan secara tegas antara *Minor Stops* (berhenti singkat) dan *Breakdown* (kerusakan mesin) pada mesin *pace-setter*.

## 4. Keamanan & Aturan Firebase
- **Kunci Rahasia (Secrets):** DILARANG KERAS menulis API Key rahasia atau kredensial admin di dalam kode frontend React. Gunakan `VITE_*` hanya untuk konfigurasi publik Firebase Client SDK.
- **Penguncian Data Shift (`APPROVED`):** Jangan pernah melemahkan aturan di `firestore.rules`. Dokumen laporan *shift* dan *stock opname* yang sudah berstatus `APPROVED` bersifat *immutable* (terkunci) dan tidak boleh diubah dari sisi klien.
- **Komputasi Berat:** Logika ledakan BOM (*BOM explosion*), agregasi OEE lintas-shift, dan *stock backflushing* harus ditempatkan di Cloud Functions atau fungsi utilitas TypeScript murni yang teruji, bukan di dalam komponen UI.

## 5. Aturan Modularitas Kode & Alur Kerja Git
- **Batas Ukuran Komponen:** Hindari file monolitik. Jika sebuah komponen melebihi **300 baris**, pecah menjadi sub-komponen terpisah di dalam folder `src/components/` dan pisahkan logika state ke custom hooks (`src/hooks/`).
- **Validasi Sebelum Commit:** Sebelum melakukan `git commit`, agen WAJIB menjalankan `npm run build` dan memastikan tidak ada error TypeScript, `console.log` debugging, maupun *unused imports*.
- **Strategi Branching:** DILARANG *push* langsung ke `main`. Selalu gunakan branch `feat/*`, `fix/*`, atau `refactor/*` lalu buat Pull Request untuk Vercel Preview.
