import {
  Material,
  MaterialReceipt,
  MaterialRejectLog,
  MaterialStockAdjustment,
  MaterialUsage,
  StorageLocation,
  StockLocationRef
} from '../types';
import {
  applyMovement,
  createEmptyLedger,
  resolveStockRef,
  StockLedgerState
} from './stockLedger';
import { StockMovement } from '../types';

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

const SYSTEM_ACTOR = 'system@erp.local';

function withoutLot(ref: StockLocationRef): StockLocationRef {
  return { area: ref.area, lineId: ref.lineId, lineName: ref.lineName, binCode: ref.binCode };
}

/** Saldo awal material masuk sebagai OPENING agar FIFO punya lot sebelum transaksi. */
export function buildOpeningMovements(materials: Material[]): StockMovement[] {
  return materials.flatMap(material => {
    const rows: Array<{ area: StorageLocation; qty: number }> = [
      { area: 'CK', qty: Number(material.initialStockCk ?? 0) },
      { area: 'WINEROTO', qty: Number(material.initialStockWineroto ?? 0) },
      { area: 'STORAGE_TANK', qty: Number(material.initialStockTank ?? 0) }
    ];

    return rows
      .filter(row => row.qty > 0)
      .map(row => ({
        id: `mov_open_${material.id}_${row.area}`,
        type: 'OPENING' as const,
        materialId: material.id,
        qtyKgSigned: row.qty,
        occurredAt: '1970-01-01T00:00:00Z',
        date: '1970-01-01',
        to: { area: row.area },
        idempotencyKey: `opening:${material.id}:${row.area}`,
        actorEmail: SYSTEM_ACTOR,
        notes: 'Saldo awal material'
      }));
  });
}

/** Pemakaian normal: satu ISSUE. Reject yang sudah termasuk usage tidak menyentuh lot lagi. */
export function buildUsageMovement(
  usage: MaterialUsage,
  actorEmail: string,
  occurredAt: string,
  state: StockLedgerState = createEmptyLedger()
): StockMovement {
  const allocation = usage.palletAllocations?.[0];
  const lotId = allocation ? `lot_${allocation.receiptId}` : undefined;
  const from = resolveStockRef(state, usage.materialId, {
    area: usage.sourceLocation,
    lotId
  });

  return {
    id: `mov_${usage.id}`,
    type: 'ISSUE',
    materialId: usage.materialId,
    qtyKgSigned: -Math.abs(usage.usageQty),
    occurredAt,
    date: usage.date,
    shift: usage.shift,
    from,
    usageId: usage.id,
    idempotencyKey: `usage:${usage.id}`,
    actorEmail,
    notes: usage.notes || 'Pemakaian material produksi'
  };
}

/**
 * Reject mandiri saja yang dibuat movement. Data lama / reject stasiun normal
 * sudah termasuk usageQty (Q2 RPD) sehingga harus mengembalikan null.
 */
export function buildRejectMovement(
  log: MaterialRejectLog,
  actorEmail: string,
  state: StockLedgerState = createEmptyLedger()
): StockMovement | null {
  if (log.includedInUsageQty !== false) return null;
  const from = resolveStockRef(state, log.materialId, {
    area: log.sourceLocation,
    lineId: log.lineId,
    lineName: log.lineName
  });

  return {
    id: `mov_${log.id}`,
    type: 'REJECT',
    materialId: log.materialId,
    qtyKgSigned: -Math.abs(log.rejectQtyKg),
    occurredAt: log.timestamp,
    date: log.date,
    shift: log.shift,
    from,
    idempotencyKey: `reject:${log.id}`,
    actorEmail,
    notes: `Reject mandiri ${log.rejectCategory}`
  };
}

/** Mutasi gudang: satu TRANSFER (bukan ISSUE + RECEIPT terpisah di ledger). */
export function buildTransferMovement(
  materialId: string,
  fromArea: StorageLocation,
  toArea: StorageLocation,
  qty: number,
  transferId: string,
  actorEmail: string,
  occurredAt: string,
  state: StockLedgerState = createEmptyLedger()
): StockMovement {
  const from = resolveStockRef(state, materialId, { area: fromArea });
  return {
    id: `mov_tf_${transferId}`,
    type: 'TRANSFER',
    materialId,
    qtyKgSigned: Math.abs(qty),
    occurredAt,
    date: occurredAt.slice(0, 10),
    from,
    to: { area: toArea },
    transferId,
    idempotencyKey: `transfer:${transferId}`,
    actorEmail,
    notes: `Mutasi gudang ${fromArea} → ${toArea}`
  };
}

/** Koreksi saldo awal administrator: satu ADJUST per area yang berubah. */
export function buildAdjustmentMovements(
  adj: MaterialStockAdjustment,
  actorEmail: string
): StockMovement[] {
  const deltas: Array<{ area: StorageLocation; delta: number }> =
    adj.location === 'ALL'
      ? [
          { area: 'CK', delta: (adj.newStockCk ?? 0) - (adj.previousStockCk ?? 0) },
          { area: 'WINEROTO', delta: (adj.newStockWineroto ?? 0) - (adj.previousStockWineroto ?? 0) },
          { area: 'STORAGE_TANK', delta: (adj.newStockTank ?? 0) - (adj.previousStockTank ?? 0) }
        ]
      : [{ area: adj.location, delta: adj.deltaKg }];

  return deltas
    .filter(entry => Math.abs(entry.delta) > 0)
    .map(entry => ({
      id: `mov_${adj.id}_${entry.area}`,
      type: 'ADJUST' as const,
      materialId: adj.materialId,
      qtyKgSigned: entry.delta,
      occurredAt: adj.timestamp,
      date: adj.date,
      ...(entry.delta > 0
        ? { to: { area: entry.area } }
        : { from: { area: entry.area } }),
      adjustmentId: adj.id,
      idempotencyKey: `adjust:${adj.id}:${entry.area}`,
      actorEmail,
      notes: `${adj.reason}${adj.notes ? ` — ${adj.notes}` : ''}`
    }));
}

/** Edit usage: ADJUST pembalik + ISSUE nilai baru, keduanya pakai reversesMovementId. */
export function buildUsageCorrectionMovements(
  existing: MaterialUsage,
  next: MaterialUsage,
  actorEmail: string,
  occurredAt: string,
  reasonNote: string,
  state: StockLedgerState = createEmptyLedger()
): StockMovement[] {
  const qtyChanged = Math.abs(existing.usageQty - next.usageQty) > 0.001;
  const locationChanged = existing.sourceLocation !== next.sourceLocation;
  if (!qtyChanged && !locationChanged) return [];

  const reason = reasonNote || 'Koreksi pemakaian material';
  const reverseRef = withoutLot(
    resolveStockRef(state, existing.materialId, { area: existing.sourceLocation })
  );
  const reverse: StockMovement = {
    id: `mov_use_rev_${existing.id}_${occurredAt}`,
    type: 'ADJUST',
    materialId: existing.materialId,
    qtyKgSigned: existing.usageQty,
    occurredAt,
    date: next.date,
    shift: next.shift,
    to: reverseRef,
    usageId: existing.id,
    reversesMovementId: `mov_${existing.id}`,
    idempotencyKey: `usage-reverse:${existing.id}:${occurredAt}`,
    actorEmail,
    notes: reason
  };
  const reissue: StockMovement = {
    ...buildUsageMovement(next, actorEmail, occurredAt, state),
    id: `mov_use_fix_${existing.id}_${occurredAt}`,
    reversesMovementId: `mov_${existing.id}`,
    idempotencyKey: `usage-correct:${existing.id}:${occurredAt}`,
    notes: reason
  };
  return [reverse, reissue];
}

/** Hapus usage: ADJUST pembalik yang merujuk movement asal. */
export function buildUsageDeletionMovement(
  existing: MaterialUsage,
  actorEmail: string,
  occurredAt: string,
  reasonNote: string,
  state: StockLedgerState = createEmptyLedger()
): StockMovement {
  return {
    id: `mov_use_del_${existing.id}_${occurredAt}`,
    type: 'ADJUST',
    materialId: existing.materialId,
    qtyKgSigned: existing.usageQty,
    occurredAt,
    date: existing.date,
    shift: existing.shift,
    to: withoutLot(
      resolveStockRef(state, existing.materialId, { area: existing.sourceLocation })
    ),
    usageId: existing.id,
    reversesMovementId: `mov_${existing.id}`,
    idempotencyKey: `usage-delete:${existing.id}:${occurredAt}`,
    actorEmail,
    notes: reasonNote || 'Pembatalan pemakaian material'
  };
}

function appendSafely(state: StockLedgerState, movement: StockMovement): StockLedgerState {
  const duplicate = state.movements.some(
    item => item.idempotencyKey === movement.idempotencyKey || item.id === movement.id
  );
  if (duplicate) return state;
  try {
    return applyMovement(state, movement);
  } catch (error) {
    // Data historis bisa saja cacat (stok kurang, qty nol, timestamp hilang).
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
