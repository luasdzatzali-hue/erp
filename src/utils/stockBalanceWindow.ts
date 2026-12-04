import type { AppState } from '../types';
import type { MaterialStockBalance } from './storage';

/**
 * Derivasi lama: menghitung saldo dari transaksi yang ADA DI STATE LOKAL.
 * State hanya memuat jendela 500 transaksi terakhir, sehingga fungsi ini
 * melenceng senyap pada workspace lama. Dipertahankan sebagai fallback saat
 * indeks movement belum tersedia (offline / belum backfill).
 */
export function calculateStockBalancesFromWindow(
  state: AppState
): Record<string, MaterialStockBalance> {
  const stockMap: Record<string, MaterialStockBalance> = {};

  // Initialize from master materials with initial stock (Saldo Awal)
  state.master.materials.forEach(m => {
    const initCk = Number(m.initialStockCk ?? 0);
    const initWineroto = Number(m.initialStockWineroto ?? 0);
    const initTank = Number(m.initialStockTank ?? 0);
    const initTotal = initCk + initWineroto + initTank;

    stockMap[m.id] = {
      materialId: m.id,
      materialName: m.name,
      materialCode: m.code || `MAT-${m.id.slice(-4)}`,
      type: m.type,
      source: m.source,
      packaging: m.packaging,
      standardWeightKg: m.weightKg,
      initialStockCk: initCk,
      initialStockWineroto: initWineroto,
      initialStockTank: initTank,
      initialStockTotal: initTotal,
      stockCk: initCk,
      stockWineroto: initWineroto,
      stockTank: initTank,
      totalActual: initTotal,
      minAlert: m.minStockAlert || 50,
      isLowStock: false
    };
  });

  // Add receipts
  state.transactions.receipts.forEach(r => {
    if (r.status === 'Received' || r.status === 'Discrepancy') {
      const target = stockMap[r.materialId];
      if (target) {
        if (r.location === 'CK') target.stockCk += r.receivedQty;
        else if (r.location === 'WINEROTO') target.stockWineroto += r.receivedQty;
        else if (r.location === 'STORAGE_TANK') target.stockTank += r.receivedQty;
        target.totalActual += r.receivedQty;
      }
    }
  });

  // Subtract usages
  state.transactions.usages.forEach(u => {
    const target = stockMap[u.materialId];
    if (target) {
      let rem = u.usageQty;
      if (u.sourceLocation === 'STORAGE_TANK') {
        target.stockTank = Math.max(0, target.stockTank - rem);
      } else if (u.sourceLocation === 'CK') {
        if (target.stockCk >= rem) {
          target.stockCk -= rem;
        } else {
          rem -= target.stockCk;
          target.stockCk = 0;
          target.stockWineroto = Math.max(0, target.stockWineroto - rem);
        }
      } else if (u.sourceLocation === 'WINEROTO') {
        if (target.stockWineroto >= rem) {
          target.stockWineroto -= rem;
        } else {
          rem -= target.stockWineroto;
          target.stockWineroto = 0;
          target.stockCk = Math.max(0, target.stockCk - rem);
        }
      } else {
        // Fallback deduction
        if (target.stockCk >= rem) {
          target.stockCk -= rem;
        } else {
          rem -= target.stockCk;
          target.stockCk = 0;
          target.stockWineroto = Math.max(0, target.stockWineroto - rem);
        }
      }
      target.totalActual = target.stockCk + target.stockWineroto + target.stockTank;
    }
  });

  // Subtract material rejects (automatically reflected in Stock Opname & low stock alerts)
  (state.transactions.rejectLogs || []).forEach(rej => {
    const target = stockMap[rej.materialId];
    if (target && rej.rejectQtyKg > 0) {
      let rem = rej.rejectQtyKg;
      if (rej.sourceLocation === 'STORAGE_TANK') {
        target.stockTank = Math.max(0, target.stockTank - rem);
      } else if (rej.sourceLocation === 'CK') {
        if (target.stockCk >= rem) {
          target.stockCk -= rem;
        } else {
          rem -= target.stockCk;
          target.stockCk = 0;
          target.stockWineroto = Math.max(0, target.stockWineroto - rem);
        }
      } else if (rej.sourceLocation === 'WINEROTO') {
        if (target.stockWineroto >= rem) {
          target.stockWineroto -= rem;
        } else {
          rem -= target.stockWineroto;
          target.stockWineroto = 0;
          target.stockCk = Math.max(0, target.stockCk - rem);
        }
      } else {
        if (target.stockCk >= rem) {
          target.stockCk -= rem;
        } else {
          rem -= target.stockCk;
          target.stockCk = 0;
          target.stockWineroto = Math.max(0, target.stockWineroto - rem);
        }
      }
      target.totalActual = target.stockCk + target.stockWineroto + target.stockTank;
    }
  });

  // Evaluate low stock
  Object.values(stockMap).forEach(item => {
    item.isLowStock = item.totalActual < item.minAlert;
  });

  return stockMap;
}
