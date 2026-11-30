import {
  Material,
  MaterialReceipt,
  MaterialRejectLog,
  MaterialStockAdjustment,
  MaterialUsage,
  StockMovement
} from '../types';
import {
  applyMovement,
  createEmptyLedger,
  StockLedgerState
} from './stockLedger';
import { buildOpeningMovements } from './movementBuilders';

export * from './movementBuilders';

/**
 * Sprint 3 — semua peristiwa gudang menjadi StockMovement.
 * Carrier tetap transaksi domain yang sudah ada, sehingga satu setDoc menulis
 * peristiwa + ledger secara atomik tanpa mengubah tipe Firestore (ADR-001).
 */

export interface LedgerProjectionInput {
  materials: Material[];
  receipts: MaterialReceipt[];
  usages: MaterialUsage[];
  rejectLogs: MaterialRejectLog[];
  stockAdjustments: MaterialStockAdjustment[];
}

interface LedgerEvent {
  occurredAt: string;
  movement: StockMovement;
}

function appendSafely(state: StockLedgerState, movement: StockMovement): StockLedgerState {
  const duplicate = state.movements.some(
    item => item.idempotencyKey === movement.idempotencyKey || item.id === movement.id
  );
  if (duplicate) return state;
  try {
    return applyMovement(state, movement);
  } catch (error) {
    // Data historis bisa cacat (stok kurang, qty nol, timestamp hilang).
    // Catat movement tanpa menyentuh lot agar selisih terlihat di reconcileStock,
    // bukan membuat handler produksi crash.
    const reason = error instanceof Error ? error.message : 'movement tidak valid';
    return {
      lots: state.lots,
      movements: [
        ...state.movements,
        { ...movement, notes: `${movement.notes || ''} [ledger: ${reason}]`.trim() }
      ]
    };
  }
}

/** Proyeksikan seluruh carrier transaksi menjadi satu state ledger. */
export function buildLedgerFromTransactions(input: LedgerProjectionInput): StockLedgerState {
  let ledger = createEmptyLedger();
  buildOpeningMovements(input.materials).forEach(movement => {
    ledger = appendSafely(ledger, movement);
  });

  const events: LedgerEvent[] = [];
  input.receipts.forEach(receipt => {
    if (receipt.ledger) {
      events.push({ occurredAt: receipt.ledger.movement.occurredAt, movement: receipt.ledger.movement });
    }
  });
  input.usages.forEach(usage => {
    if (usage.ledger) {
      events.push({ occurredAt: usage.ledger.movement.occurredAt, movement: usage.ledger.movement });
    }
  });
  input.rejectLogs.forEach(log => {
    if (log.ledger) {
      events.push({ occurredAt: log.ledger.movement.occurredAt, movement: log.ledger.movement });
    }
  });
  input.stockAdjustments.forEach(adj => {
    (adj.ledger?.movements || []).forEach(movement => {
      events.push({ occurredAt: movement.occurredAt, movement });
    });
  });

  events
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.movement.id.localeCompare(b.movement.id))
    .forEach(event => {
      ledger = appendSafely(ledger, event.movement);
    });

  return ledger;
}
