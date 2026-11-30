import { AppState, StorageLocation } from '../types';
import { USE_STOCK_LEDGER } from './featureFlags';
import { backfillLedgerFromState } from './stockLedgerBackfill';
import { reconcileStock } from './stockLedger';

const LEDGER_AREAS: StorageLocation[] = ['CK', 'WINEROTO', 'STORAGE_TANK'];

/**
 * Proyeksi saldo area dari ledger. Diekspor terpisah agar bisa diuji tanpa
 * bergantung pada nilai flag compile-time.
 */
export function computeLedgerAreaBalances(state: AppState): Map<string, number> {
  const ledger = backfillLedgerFromState(state).state;
  const balances = new Map<string, number>();
  reconcileStock(ledger).forEach(row => {
    if (!LEDGER_AREAS.includes(row.area)) return;
    const key = `${row.materialId}::${row.area}`;
    balances.set(key, (balances.get(key) ?? 0) + row.balanceKg);
  });
  return balances;
}

/**
 * Adapter on-hand -> ledger. Saat flag MATI mengembalikan null sehingga
 * `buildOnHandRows` tetap memakai derivasi lama tanpa perubahan UI.
 * Saat flag AKTIF, kegagalan proyeksi juga kembali ke null (fail-safe):
 * transaksi tetap tersimpan dan UI tidak crash selama cutover.
 */
export function getLedgerAreaBalances(state: AppState): Map<string, number> | null {
  if (!USE_STOCK_LEDGER) return null;
  try {
    return computeLedgerAreaBalances(state);
  } catch {
    return null;
  }
}
