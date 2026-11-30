import { AppState, StorageLocation } from '../types';
import { USE_STOCK_LEDGER } from './featureFlags';
import { backfillLedgerFromState } from './stockLedgerBackfill';
import { reconcileStock } from './stockLedger';

const LEDGER_AREAS: StorageLocation[] = ['CK', 'WINEROTO', 'STORAGE_TANK'];

/**
 * Adapter on-hand -> ledger. Saat flag MATI mengembalikan null sehingga
 * `buildOnHandRows` tetap memakai derivasi lama tanpa perubahan UI.
 */
export function getLedgerAreaBalances(state: AppState): Map<string, number> | null {
  if (!USE_STOCK_LEDGER) return null;

  const ledger = backfillLedgerFromState(state).state;
  const balances = new Map<string, number>();
  reconcileStock(ledger).forEach(row => {
    if (!LEDGER_AREAS.includes(row.area)) return;
    const key = `${row.materialId}::${row.area}`;
    balances.set(key, (balances.get(key) ?? 0) + row.balanceKg);
  });
  return balances;
}
