import { AppState } from '../types';
import { reconcileStock, StockLedgerState, StockReconciliationRow } from './stockLedger';
import { buildLedgerFromTransactions } from './transactionLedger';

/** Laporan rekonsiliasi sisi server/admin: murni, tanpa React atau Firestore. */

export interface ReconciliationDrilldown {
  movementId: string;
  type: string;
  occurredAt: string;
  date: string;
  shift?: number;
  qtyKgSigned: number;
  fromArea?: string;
  toArea?: string;
  referenceId?: string;
  actorEmail?: string;
  notes?: string;
}

export interface ReconciliationReportRow extends StockReconciliationRow {
  materialName: string;
  materialCode: string;
  movements: ReconciliationDrilldown[];
}

export interface ReconciliationReport {
  ledger: StockLedgerState;
  rows: ReconciliationReportRow[];
  mismatchCount: number;
  totalDeltaKg: number;
}

export function buildReconciliationReport(state: AppState): ReconciliationReport {
  const ledger = buildLedgerFromTransactions({
    materials: state.master.materials,
    receipts: state.transactions.receipts || [],
    usages: state.transactions.usages || [],
    rejectLogs: state.transactions.rejectLogs || [],
    stockAdjustments: state.transactions.stockAdjustments || []
  });

  const materialById = new Map(state.master.materials.map(material => [material.id, material]));
  const rows: ReconciliationReportRow[] = reconcileStock(ledger).map(row => {
    const material = materialById.get(row.materialId);
    return {
      ...row,
      materialName: material?.name || row.materialId,
      materialCode: material?.code || `MAT-${row.materialId.slice(-4)}`,
      movements: ledger.movements
        .filter(movement => {
          if (movement.materialId !== row.materialId) return false;
          const matchesArea = (ref?: { area: string; lineId?: string }) =>
            Boolean(
              ref &&
                ref.area === row.area &&
                (ref.lineId ?? '') === (row.lineId ?? '')
            );
          return matchesArea(movement.to) || matchesArea(movement.from);
        })
        .map(movement => ({
          movementId: movement.id,
          type: movement.type,
          occurredAt: movement.occurredAt,
          date: movement.date,
          shift: movement.shift,
          qtyKgSigned: movement.qtyKgSigned,
          fromArea: movement.from?.area,
          toArea: movement.to?.area,
          referenceId:
            movement.receiptId ||
            movement.usageId ||
            movement.transferId ||
            movement.adjustmentId ||
            movement.reversesMovementId,
          actorEmail: movement.actorEmail,
          notes: movement.notes
        }))
    };
  });

  return {
    ledger,
    rows,
    mismatchCount: rows.filter(row => row.status === 'SELISIH').length,
    totalDeltaKg: rows.reduce((sum, row) => sum + row.deltaKg, 0)
  };
}
