# Runbook Cutover Stock Ledger (Sprint 6)

Dokumen operasional untuk mengaktifkan `VITE_USE_STOCK_LEDGER=true` setelah Sprint 1–5.
**Sumber kebenaran** tetap movement di payload transaksi domain; indeks `movements/{YYYYMM}` adalah turunan yang dapat dibangun ulang.

## Status aman saat ini
- `VITE_USE_STOCK_LEDGER=false` di `.env.example` (default produksi).
- Adapter on-hand kembali ke derivasi lama jika flag mati, atau jika proyeksi ledger gagal (fail-safe).
- Rollback satu deploy: set `VITE_USE_STOCK_LEDGER=false` di environment Vercel.

## 1. Pra-cutover (staging/preview)

1. Pastikan PR Sprint 1–5 sudah di-merge ke `main` dan CI hijau.
2. Ambil snapshot data workspace target sebelum perubahan (backup Firestore/export yang dipakai tim ops).
3. Jalankan backfill murni terhadap state workspace target:
   - fungsi: `backfillLedgerFromState(state)` dari `src/utils/stockLedgerBackfill.ts`
   - entry point admin indeks: `persistLedgerBackfill(workspaceId, state)` dari `src/services/stockMovementService.ts`
4. Verifikasi exit criteria:
   - `deltaKg = 0` untuk semua baris rekonsiliasi.
   - Tidak ada duplikasi receipt untuk `requestId` yang sama.
   - Movement `REJECT` historis tidak dibuat (Q2).
5. Set env Vercel **Preview/Staging**: `VITE_USE_STOCK_LEDGER=true` (`.env.staging.example`).
6. Deploy preview dan verifikasi manual:
   - panel Rekonsiliasi Admin: mismatch = 0 / selisih dapat dijelaskan.
   - alur `request → receive → usage → on-hand`.
   - E2E CI hijau (`Asia/Jakarta` + `UTC`).

## 2. Cutover produksi (hanya setelah konfirmasi eksplisit)

1. Konfirmasi tertulis: snapshot ada, staging hijau, delta 0.
2. Set env Vercel **Production**: `VITE_USE_STOCK_LEDGER=true`.
3. Deploy produksi dari `main`.
4. Pantau 15–30 menit pertama:
   - Vercel Analytics/Web Vitals (PR analytics).
   - error browser/console dari operator gudang.
   - kuota/paused write Firestore (`firebaseQuotaGuard`).
   - panel Rekonsiliasi: mismatch baru.

## 3. Rollback (satu deploy)

Gunakan bila mismatch tak terjelaskan, error meningkat, atau kuota Firestore terganggu.

1. Set Vercel Production: `VITE_USE_STOCK_LEDGER=false`.
2. Redeploy.
3. Konfirmasi UI kembali ke derivasi lama; transaksi domain tetap utuh karena movement tetap ditulis di payload transaksi.
4. Jangan hapus indeks `movements/{YYYYMM}`; turunan bisa dibangun ulang.

## 4. Monitoring pasca-cutover

- **Rekonsiliasi**: `deltaKg` harus 0; selisih baru = insiden.
- **Receipt idempotensi**: retry tidak menambah saldo / tidak membuat dokumen baru.
- **OEE**: tidak ada regresi perhitungan.
- **Performa**: loading Admin Portal dan on-hand tidak naik signifikan.
- **Kuota**: pantau pause quota guard dan kegagalan indeks bulanan (tidak memblokir transaksi, tapi perlu backfill ulang indeks).

## 5. Hardening backlog (post Sprint 6)

- E2E UI penuh dengan Firebase emulator (auth + bootstrap + rules).
- Migrasi indeks movement ke job terjadwal bila volume besar.
- Hapus derivasi lama setelah 2 sprint parity tanpa insiden (sesuai RPD 4.6/6).
