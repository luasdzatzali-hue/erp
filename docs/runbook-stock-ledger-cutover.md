# Runbook Saldo Stok dari Indeks Movement

Dokumen operasional untuk saldo stok yang dihitung dari **indeks movement lengkap**, bukan dari jendela 500 transaksi terakhir di state lokal.
**Sumber kebenaran** tetap movement di payload transaksi domain; indeks `stock_movements/{YYYYMM}_{movementId}` adalah turunan yang dapat dibangun ulang kapan saja.

## 1. Model saldo (berlaku tanpa flag)

`calculateStockBalances(state)` kini memilih sumber secara otomatis:

1. **Indeks movement lengkap** (`stock_movements`) bila sudah dimuat →
   `saldo(area) = initialStock(area) + SUM(kontribusi movement)`.
   Movement `OPENING` dan `ADJUST` diabaikan karena keduanya sudah tercermin pada `master.materials.initialStock*`.
2. **Derivasi jendela lokal** (`calculateStockBalancesFromWindow`) bila indeks belum ada:
   offline, workspace baru, atau sebelum backfill selesai.

Konsekuensi:
- `VITE_USE_STOCK_LEDGER` tidak lagi menentukan kebenaran saldo; flag hanya menandai badge FIFO di header.
- Saldo tidak lagi melenceng setelah workspace melewati 500 transaksi, karena movement lama dibaca dari indeks, bukan dari state.
- Transaksi lokal yang belum terindeks ditambahkan sebagai overlay (idempoten per `idempotencyKey`), jadi saldo tetap langsung berubah setelah operator menyimpan transaksi.

## 2. Struktur Firestore

| Path | Isi | Aturan |
| --- | --- | --- |
| `workspaces/{ws}/stock_movements/{YYYYMM}_{movementId}` | `{ movement, monthKey, writtenAt }` | create oleh admin/operator pemilik `actorEmail`; update hanya `writtenAt`; delete ditolak |
| `workspaces/{ws}/stock_movements_meta/index` | `{ backfilledAt, updatedAt, transactionCount, movementCount }` | create/update hanya admin; delete ditolak |

Koleksi sengaja **datar**. Path bertingkat `movements/{YYYYMM}/{id}` menghasilkan 5 segmen dan bukan referensi dokumen Firestore yang valid, sehingga penulisan indeks lama gagal tanpa suara.

## 3. Pemuatan otomatis (runtime)

Saat workspace siap dan user login:

1. `loadStockBalanceIndex(workspaceId)` membaca `stock_movements_meta/index`.
2. Meta ada → seluruh halaman `stock_movements` dimuat (400 dokumen/halaman) dan indeks di memori didaftarkan. UI otomatis menghitung ulang saldo.
3. Meta tidak ada → saldo memakai jendela lokal, lalu:
   - **admin**: backfill otomatis dari **seluruh** riwayat `transactions`, menulis indeks + meta, dan menampilkan toast hasilnya;
   - **operator**: toast peringatan agar admin membangun indeks.

Backfill hanya berjalan sekali per workspace (meta doc jadi penanda). Gagal jaringan/kutipan tidak menghapus saldo: aplikasi tetap memakai jendela lokal.

## 4. Backfill manual (bila perlu)

1. Login sebagai admin workspace target.
2. Jalankan `backfillStockMovementIndex(workspaceId, state.master)` dari `src/services/stockBalanceService.ts` (dipanggil otomatis oleh runtime; bisa juga dari console/dev tooling).
3. Verifikasi hasil:
   - `movementCount` pada meta > 0 dan konsisten dengan jumlah carrier transaksi.
   - Saldo beberapa material kunci sama dengan hitungan manual sebelum/sesudah.
   - `deltaKg = 0` pada panel rekonsiliasi admin.

## 5. Rollback

1. Tidak ada flag yang perlu dimatikan: hapus/ubah tidak diperlukan.
2. Untuk kembali sementara ke derivasi jendela, kosongkan indeks di memori (reload halaman) atau hapus `stock_movements_meta/index` — saldo langsung memakai jendela lokal.
3. **Jangan** menghapus koleksi `stock_movements` secara manual kecuali akan backfill ulang; koleksi ini turunan dan aman dibangun ulang.

## 6. Monitoring pasca-rilis

- **Rekonsiliasi**: `deltaKg` harus 0; selisih baru = insiden.
- **Idempotensi**: retry transaksi tidak menambah saldo (kunci `idempotencyKey`).
- **Kuota**: indeks ditulis per batch 400; kegagalan indeks tidak memblokir transaksi, tetapi perlu backfill ulang.
- **Performa**: pemuatan indeks = 1 dokumen meta + N halaman; pantau bila movement melewati puluhan ribu (pertimbangkan job terjadwal).

## 7. Backlog

- Pindahkan backfill ke Cloud Function terjadwal bila volume movement besar.
- Hapus `calculateStockBalancesFromWindow` setelah 2 sprint parity tanpa insiden.
- Tambahkan E2E Firebase emulator untuk auth + bootstrap + rules indeks.
