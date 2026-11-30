import type { StorageLocation } from '../types';
import { locationKey, matches, round, TOLERANCE_KG } from './stockLedgerCore';
import type { StockLedgerState } from './stockLedgerCore';

export { applyMovement, createEmptyLedger, resolveStockRef } from './stockLedgerCore';
export type { StockLedgerState } from './stockLedgerCore';

/**
 * Ledger stok murni (ADR-001). Tidak bergantung pada React/Firestore.
 * Saldo = SUM(kontribusi movement); lot = sisa fisik yang harus cocok.
 */

export interface StockReconciliationRow {
  materialId: string;
  area: StorageLocation;
  lineId?: string;
  balanceKg: number;
  lotKg: number;
  deltaKg: number;
  status: 'COCOK' | 'SELISIH';
}

/** Selisih saldo (movement) vs lot fisik per material + area + lini. */
export function reconcileStock(
  state: StockLedgerState,
  materialId?: string
): StockReconciliationRow[] {
  const movements = materialId
    ? state.movements.filter(item => item.materialId === materialId)
    : state.movements;
  const lots = materialId
    ? state.lots.filter(item => item.materialId === materialId)
    : state.lots;
  const materialIds = Array.from(
    new Set([...movements.map(item => item.materialId), ...lots.map(item => item.materialId)])
  );
  const rows: StockReconciliationRow[] = [];

  materialIds.forEach(id => {
    const keys = new Map<string, { area: StorageLocation; lineId?: string }>();
    movements
      .filter(item => item.materialId === id)
      .forEach(item => {
        if (item.to) {
          keys.set(locationKey(item.to.area, item.to.lineId), {
            area: item.to.area,
            lineId: item.to.lineId
          });
        }
        if (item.from) {
          keys.set(locationKey(item.from.area, item.from.lineId), {
            area: item.from.area,
            lineId: item.from.lineId
          });
        }
      });
    lots
      .filter(item => item.materialId === id)
      .forEach(item =>
        keys.set(locationKey(item.area, item.lineId), { area: item.area, lineId: item.lineId })
      );

    keys.forEach(({ area, lineId }, key) => {
      const balanceKg = round(
        movements
          .filter(item => item.materialId === id)
          .reduce((sum, item) => {
            const absQty = Math.abs(item.qtyKgSigned);
            let contribution = 0;
            if (matches(item.to, area, lineId)) contribution += absQty;
            if (matches(item.from, area, lineId)) contribution -= absQty;
            return sum + contribution;
          }, 0)
      );
      const lotKg = round(
        lots
          .filter(item => item.materialId === id && locationKey(item.area, item.lineId) === key)
          .reduce((sum, item) => sum + item.remainingQtyKg, 0)
      );
      const deltaKg = round(balanceKg - lotKg);
      rows.push({
        materialId: id,
        area,
        lineId,
        balanceKg,
        lotKg,
        deltaKg,
        status: Math.abs(deltaKg) <= TOLERANCE_KG ? 'COCOK' : 'SELISIH'
      });
    });
  });

  return rows.sort(
    (a, b) =>
      a.materialId.localeCompare(b.materialId) ||
      a.area.localeCompare(b.area) ||
      (a.lineId ?? '').localeCompare(b.lineId ?? '')
  );
}
