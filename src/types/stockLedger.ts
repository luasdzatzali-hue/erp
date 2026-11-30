import type { ShiftNumber, StorageLocation } from './index';

/** Movement resmi untuk ledger stok. Saldo = SUM(kontribusi movement). */
export type StockMovementType =
  | 'OPENING'
  | 'RECEIPT'
  | 'TRANSFER'
  | 'ISSUE'
  | 'REJECT'
  | 'ADJUST';

export interface StockLocationRef {
  area: StorageLocation;
  lineId?: string;
  lineName?: string;
  binCode?: string;
  lotId?: string;
}

/** Lot fisik yang bisa direkonsiliasi terhadap saldo movement. */
export interface StockLot {
  id: string;
  workspaceId?: string;
  materialId: string;
  receiptId?: string;
  receiptNumber?: string;
  batchLotNumber?: string;
  openedAt: string;
  date: string;
  shift?: ShiftNumber;
  area: StorageLocation;
  lineId?: string;
  lineName?: string;
  binCode?: string;
  standardBagWeightKg?: number;
  initialQtyKg: number;
  remainingQtyKg: number;
  sourceType: StockMovementType;
}

/** Satu perpindahan material bertanda tangan, idempoten per idempotencyKey. */
export interface StockMovement {
  id: string;
  workspaceId?: string;
  type: StockMovementType;
  materialId: string;
  qtyKgSigned: number;
  occurredAt: string;
  date: string;
  shift?: ShiftNumber;
  lotId?: string;
  receiptNumber?: string;
  batchLotNumber?: string;
  from?: StockLocationRef;
  to?: StockLocationRef;
  receiptId?: string;
  requestId?: string;
  usageId?: string;
  transferId?: string;
  adjustmentId?: string;
  reversesMovementId?: string;
  idempotencyKey: string;
  actorEmail: string;
  notes?: string;
}
