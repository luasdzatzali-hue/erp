import {
  MaterialReceipt,
  StockLocationRef,
  StockLot,
  StockMovement
} from '../types';
import { applyMovement, createEmptyLedger, StockLedgerState } from './stockLedger';

/**
 * Sprint 2 — jembatan antara receipt dan ledger (ADR-001).
 * Entri ledger dikemas di dalam payload receipt sehingga satu dokumen
 * Firestore menulis receipt + movement + lot secara atomik.
 */

export function buildReceiptNumber(
  existingNumbers: Array<string | undefined>,
  dateIso: string
): string {
  const period = dateIso.slice(0, 7).replace('-', '');
  const prefix = `RCV-${period}-`;
  const used = new Set(existingNumbers.filter((value): value is string => Boolean(value)));
  const monthlyCount = Array.from(used).filter(value => value.startsWith(prefix)).length;

  let sequence = monthlyCount + 1;
  let candidate = `${prefix}${String(sequence).padStart(3, '0')}`;
  while (used.has(candidate)) {
    sequence += 1;
    candidate = `${prefix}${String(sequence).padStart(3, '0')}`;
  }
  return candidate;
}

export function hasReceiptForRequest(
  receipts: MaterialReceipt[],
  requestId?: string
): boolean {
  if (!requestId) return false;
  return receipts.some(receipt => receipt.requestId === requestId);
}

export function buildReceiptLedger(
  receipt: MaterialReceipt,
  actorEmail: string,
  occurredAt: string
): { movement: StockMovement; lot: StockLot } {
  const to: StockLocationRef = {
    area: receipt.location,
    lineId: receipt.lineId,
    lineName: receipt.lineName,
    binCode: receipt.binCode
  };

  const movement: StockMovement = {
    id: `mov_${receipt.id}`,
    type: 'RECEIPT',
    materialId: receipt.materialId,
    qtyKgSigned: receipt.receivedQty,
    occurredAt,
    date: receipt.date,
    shift: receipt.shift ?? 1,
    lotId: `lot_${receipt.id}`,
    receiptId: receipt.id,
    receiptNumber: receipt.receiptNumber,
    batchLotNumber: receipt.batchLotNumber,
    requestId: receipt.requestId,
    to,
    idempotencyKey: `receipt:${receipt.id}`,
    actorEmail,
    notes: 'Penerimaan material inbound'
  };

  const ledger = applyMovement(createEmptyLedger(), movement);
  const lot = ledger.lots[0];
  if (!lot) {
    throw new Error('Gagal membentuk lot dari movement penerimaan');
  }
  return { movement, lot };
}

/** Proyeksikan receipt yang membawa ledger menjadi state ledger. */
export function buildLedgerFromReceipts(receipts: MaterialReceipt[]): StockLedgerState {
  let ledger = createEmptyLedger();
  receipts.forEach(receipt => {
    if (!receipt.ledger) return;
    ledger = applyMovement(ledger, receipt.ledger.movement);
  });
  return ledger;
}
