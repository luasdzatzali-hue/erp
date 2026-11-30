import {
  AppState,
  Material,
  MaterialReceipt,
  MaterialRejectLog,
  MaterialStockAdjustment,
  MaterialUsage,
  ShiftNumber,
  StockMovement,
  StorageLocation
} from '../types';
import { buildReceiptLedger, buildReceiptNumber, hasReceiptForRequest } from './receiptLedger';
import { StockLedgerState } from './stockLedger';
import {
  buildLedgerFromTransactions,
  buildRejectMovement,
  buildTransferMovement,
  buildUsageCorrectionMovements,
  buildUsageDeletionMovement,
  buildUsageMovement
} from './transactionLedger';

/** Jembatan tipis antara handler React dan builder ledger murni. */

export function projectLedgerFromState(state: AppState): StockLedgerState {
  return buildLedgerFromTransactions({
    materials: state.master.materials,
    receipts: state.transactions.receipts || [],
    usages: state.transactions.usages || [],
    rejectLogs: state.transactions.rejectLogs || [],
    stockAdjustments: state.transactions.stockAdjustments || []
  });
}

export function createReceiptWithLedger(
  receiptData: Omit<MaterialReceipt, 'id' | 'receiptNumber' | 'date'>,
  receipts: MaterialReceipt[],
  actorEmail: string,
  nowIso: string
): MaterialReceipt | null {
  if (hasReceiptForRequest(receipts, receiptData.requestId)) return null;
  // Sprint 4: id deterministik per requestId. Rules menolak update pada
  // dokumen RECEIPT, sehingga retry/double-submit tidak bisa menambah saldo.
  const safeRequestId =
    receiptData.requestId && /^[a-zA-Z0-9_-]{1,100}$/.test(receiptData.requestId)
      ? receiptData.requestId
      : null;
  const receipt: MaterialReceipt = {
    ...receiptData,
    id: safeRequestId
      ? `rec_req_${safeRequestId}`
      : `rec_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
    receiptNumber: buildReceiptNumber(
      receipts.map(item => item.receiptNumber),
      nowIso
    ),
    date: nowIso.slice(0, 10)
  };
  receipt.ledger = buildReceiptLedger(receipt, actorEmail, nowIso);
  return receipt;
}

export function createUsageWithLedger(
  usageData: Omit<MaterialUsage, 'id' | 'usageNumber' | 'date'> & { date?: string },
  usageNumber: string,
  shift: ShiftNumber,
  actorEmail: string,
  nowIso: string,
  state: StockLedgerState
): MaterialUsage {
  const usage: MaterialUsage = {
    ...usageData,
    shift,
    id: `use_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
    usageNumber,
    date: usageData.date || nowIso.slice(0, 10)
  };
  usage.ledger = { movement: buildUsageMovement(usage, actorEmail, nowIso, state) };
  return usage;
}

export function createTransferUsage(args: {
  materialId: string;
  skuId: string;
  wipId: string;
  from: StorageLocation;
  to: StorageLocation;
  qty: number;
  transferId: string;
  actorEmail: string;
  occurredAt: string;
  state: StockLedgerState;
}): MaterialUsage {
  const usage: MaterialUsage = {
    id: `usg_tf_${args.transferId}`,
    usageNumber: `TF-OUT-${args.transferId.slice(-4)}`,
    date: args.occurredAt.slice(0, 10),
    skuId: args.skuId,
    wipId: args.wipId,
    materialId: args.materialId,
    qty: args.qty,
    batch: 1,
    usageQty: args.qty,
    sourceLocation: args.from,
    operatorName: 'Sistem Mutasi Gudang',
    notes: `Transfer stok dari ${args.from} ke ${args.to}`
  };
  usage.ledger = {
    movement: buildTransferMovement(
      args.materialId,
      args.from,
      args.to,
      args.qty,
      args.transferId,
      args.actorEmail,
      args.occurredAt,
      args.state
    )
  };
  return usage;
}

export function withRejectMovement(
  log: MaterialRejectLog,
  actorEmail: string,
  state: StockLedgerState
): { log: MaterialRejectLog; movement: StockMovement | null } {
  const enriched: MaterialRejectLog = { ...log };
  const movement = buildRejectMovement(enriched, actorEmail, state);
  if (movement) enriched.ledger = { movement };
  return { log: enriched, movement };
}

export function createUsageCorrectionAdjustment(args: {
  existing: MaterialUsage;
  next: MaterialUsage;
  materials: Material[];
  actorEmail: string;
  occurredAt: string;
  reason: string;
  state: StockLedgerState;
}): MaterialStockAdjustment | null {
  const movements = buildUsageCorrectionMovements(
    args.existing,
    args.next,
    args.actorEmail,
    args.occurredAt,
    args.reason,
    args.state
  );
  if (movements.length === 0) return null;

  const material = args.materials.find(item => item.id === args.existing.materialId);
  return {
    id: `adj_use_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    adjustmentNumber: `ADJ-USG-${args.occurredAt.slice(0, 10).replace(/-/g, '')}-${args.existing.id.slice(-4)}`,
    date: args.occurredAt.slice(0, 10),
    timestamp: args.occurredAt,
    materialId: args.existing.materialId,
    materialName: material?.name || args.existing.materialId,
    materialCode: material?.code,
    location: args.next.sourceLocation,
    previousInitialStockKg: args.existing.usageQty,
    newInitialStockKg: args.next.usageQty,
    deltaKg: args.next.usageQty - args.existing.usageQty,
    reason: `[LEDGER] ${args.reason}`,
    adjustedBy: args.actorEmail,
    notes: `Koreksi ${args.existing.usageNumber}`,
    ledger: { movements }
  };
}

export function createUsageDeletionAdjustment(args: {
  existing: MaterialUsage;
  materials: Material[];
  actorEmail: string;
  occurredAt: string;
  reason: string;
  state: StockLedgerState;
}): MaterialStockAdjustment {
  const movement = buildUsageDeletionMovement(
    args.existing,
    args.actorEmail,
    args.occurredAt,
    args.reason,
    args.state
  );
  const material = args.materials.find(item => item.id === args.existing.materialId);
  return {
    id: `adj_del_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    adjustmentNumber: `ADJ-USG-DEL-${args.occurredAt.slice(0, 10).replace(/-/g, '')}-${args.existing.id.slice(-4)}`,
    date: args.occurredAt.slice(0, 10),
    timestamp: args.occurredAt,
    materialId: args.existing.materialId,
    materialName: material?.name || args.existing.materialId,
    materialCode: material?.code,
    location: args.existing.sourceLocation,
    previousInitialStockKg: args.existing.usageQty,
    newInitialStockKg: 0,
    deltaKg: -args.existing.usageQty,
    reason: `[LEDGER] ${args.reason}`,
    adjustedBy: args.actorEmail,
    notes: `Pembatalan ${args.existing.usageNumber}`,
    ledger: { movements: [movement] }
  };
}
