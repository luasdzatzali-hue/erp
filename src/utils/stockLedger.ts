import {
  StockLocationRef,
  StockLot,
  StockMovement,
  StockMovementType,
  StorageLocation
} from '../types';

/**
 * Ledger stok murni (ADR-001). Tidak bergantung pada React/Firestore.
 * Saldo = SUM(kontribusi movement); lot = sisa fisik yang harus cocok.
 */

export interface StockLedgerState {
  lots: StockLot[];
  movements: StockMovement[];
}

export interface StockReconciliationRow {
  materialId: string;
  area: StorageLocation;
  lineId?: string;
  balanceKg: number;
  lotKg: number;
  deltaKg: number;
  status: 'COCOK' | 'SELISIH';
}

const TOLERANCE_KG = 0.01;

export function createEmptyLedger(): StockLedgerState {
  return { lots: [], movements: [] };
}

function round(value: number): number {
  const rounded = Math.round(value * 10000) / 10000;
  return rounded === 0 ? 0 : rounded;
}

function locationKey(area: StorageLocation, lineId?: string): string {
  return `${area}::${lineId ?? ''}`;
}

function matches(
  ref: StockLocationRef | undefined,
  area: StorageLocation,
  lineId?: string
): boolean {
  if (!ref) return false;
  return ref.area === area && (ref.lineId ?? '') === (lineId ?? '');
}

function fifoSorted(lots: StockLot[]): StockLot[] {
  return lots
    .slice()
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.openedAt.localeCompare(b.openedAt) ||
        a.id.localeCompare(b.id)
    );
}

/** `lineId` kosong pada referensi berarti lintas lini dalam area yang sama. */
function lotMatchesRef(
  lot: StockLot,
  ref: StockLocationRef,
  materialId: string
): boolean {
  return (
    lot.materialId === materialId &&
    lot.area === ref.area &&
    lot.remainingQtyKg > 0 &&
    (ref.lineId == null || (lot.lineId ?? '') === ref.lineId) &&
    (!ref.lotId || lot.id === ref.lotId)
  );
}

function lotRef(lot: StockLot): StockLocationRef {
  return {
    area: lot.area,
    lineId: lot.lineId,
    lineName: lot.lineName,
    binCode: lot.binCode,
    lotId: lot.id
  };
}

function validateMovement(movement: StockMovement): void {
  const qty = movement.qtyKgSigned;
  if (!Number.isFinite(qty) || Math.abs(qty) <= TOLERANCE_KG) {
    throw new Error('qtyKgSigned harus bukan nol dan berupa angka valid');
  }
  if (!movement.idempotencyKey || !movement.date || !movement.occurredAt) {
    throw new Error('Movement wajib memiliki idempotencyKey, date, dan occurredAt');
  }

  const positive = qty > 0;
  if ((movement.type === 'OPENING' || movement.type === 'RECEIPT') && (!positive || !movement.to)) {
    throw new Error(`${movement.type} memerlukan qty positif dan lokasi tujuan`);
  }
  if ((movement.type === 'ISSUE' || movement.type === 'REJECT') && (positive || !movement.from)) {
    throw new Error(`${movement.type} memerlukan qty negatif dan lokasi asal`);
  }
  if (movement.type === 'TRANSFER' && (!positive || !movement.from || !movement.to)) {
    throw new Error('TRANSFER memerlukan qty positif, lokasi asal, dan lokasi tujuan');
  }
  if (movement.type === 'ADJUST' && (positive ? !movement.to : !movement.from)) {
    throw new Error('ADJUST memerlukan lokasi tujuan (positif) atau asal (negatif)');
  }
}

function applyLocation(lot: StockLot, ref: StockLocationRef): void {
  lot.area = ref.area;
  lot.lineId = ref.lineId;
  lot.lineName = ref.lineName;
  lot.binCode = ref.binCode;
}

function createLot(
  movement: StockMovement,
  qtyKg: number,
  ref: StockLocationRef,
  sourceType: StockMovementType
): StockLot {
  return {
    id: movement.lotId || `lot_${movement.idempotencyKey}`,
    workspaceId: movement.workspaceId,
    materialId: movement.materialId,
    receiptId: movement.receiptId,
    receiptNumber: movement.receiptNumber,
    batchLotNumber: movement.batchLotNumber,
    openedAt: movement.occurredAt,
    date: movement.date,
    shift: movement.shift,
    area: ref.area,
    lineId: ref.lineId,
    lineName: ref.lineName,
    binCode: ref.binCode,
    initialQtyKg: qtyKg,
    remainingQtyKg: qtyKg,
    sourceType
  };
}

function consumeFifo(
  lots: StockLot[],
  movement: StockMovement,
  ref: StockLocationRef,
  qtyKg: number
): { lots: StockLot[]; ref: StockLocationRef } {
  const next = lots.slice();
  let remaining = qtyKg;
  let resolvedRef = ref;
  const candidates = fifoSorted(next).filter(lot => lotMatchesRef(lot, ref, movement.materialId));

  for (const candidate of candidates) {
    if (remaining <= TOLERANCE_KG) break;
    const lot = next.find(item => item.id === candidate.id);
    if (!lot) continue;
    if (!resolvedRef.lotId) resolvedRef = lotRef(lot);
    const take = Math.min(remaining, lot.remainingQtyKg);
    lot.remainingQtyKg = round(lot.remainingQtyKg - take);
    remaining = round(remaining - take);
  }

  if (remaining > TOLERANCE_KG) {
    throw new Error(`Stok tidak cukup untuk ${movement.materialId} di ${ref.area}`);
  }
  return { lots: next, ref: resolvedRef };
}

function transferFifo(
  lots: StockLot[],
  movement: StockMovement,
  from: StockLocationRef,
  to: StockLocationRef,
  qtyKg: number
): { lots: StockLot[]; from: StockLocationRef } {
  const next = lots.slice();
  const target = movement.to;
  if (!target) return { lots: next, from };

  let remaining = qtyKg;
  let resolvedFrom = from;
  const candidates = fifoSorted(next).filter(lot => lotMatchesRef(lot, from, movement.materialId));

  for (const candidate of candidates) {
    if (remaining <= TOLERANCE_KG) break;
    const lot = next.find(item => item.id === candidate.id);
    if (!lot) continue;
    if (!resolvedFrom.lotId) resolvedFrom = lotRef(lot);
    const available = lot.remainingQtyKg;

    if (available <= remaining + TOLERANCE_KG) {
      applyLocation(lot, target);
      remaining = round(remaining - available);
      continue;
    }

    const leftover = round(available - remaining);
    next.push({
      ...lot,
      id: `${lot.id}__split_${movement.id}`,
      initialQtyKg: leftover,
      remainingQtyKg: leftover
    });
    lot.initialQtyKg = remaining;
    lot.remainingQtyKg = remaining;
    applyLocation(lot, target);
    remaining = 0;
  }

  if (remaining > TOLERANCE_KG) {
    throw new Error(`Stok tidak cukup untuk transfer ${movement.materialId} dari ${from.area}`);
  }
  return { lots: next, from: resolvedFrom };
}

/** Cari lot FIFO yang akan dipakai suatu movement tanpa mengubah state. */
export function resolveStockRef(
  state: StockLedgerState,
  materialId: string,
  ref: StockLocationRef
): StockLocationRef {
  const lot = fifoSorted(state.lots).find(item => lotMatchesRef(item, ref, materialId));
  return lot ? lotRef(lot) : ref;
}

/** Terapkan satu movement. Duplikat idempotencyKey diabaikan (idempoten). */
export function applyMovement(
  state: StockLedgerState,
  movement: StockMovement
): StockLedgerState {
  validateMovement(movement);

  const alreadyApplied = state.movements.some(
    item => item.idempotencyKey === movement.idempotencyKey || item.id === movement.id
  );
  if (alreadyApplied) return state;

  const qty = Math.abs(movement.qtyKgSigned);
  const positive = movement.qtyKgSigned > 0;
  let lots = state.lots.slice();
  let applied: StockMovement = { ...movement, qtyKgSigned: round(movement.qtyKgSigned) };

  if (
    movement.type === 'OPENING' ||
    movement.type === 'RECEIPT' ||
    (movement.type === 'ADJUST' && positive)
  ) {
    const target = movement.to;
    if (!target) return state;
    lots = [...lots, createLot(movement, qty, target, movement.type)];
  } else if (movement.type === 'TRANSFER' && movement.from && movement.to) {
    const result = transferFifo(lots, movement, movement.from, movement.to, qty);
    lots = result.lots;
    applied = { ...applied, from: result.from };
  } else if (movement.from) {
    const result = consumeFifo(lots, movement, movement.from, qty);
    lots = result.lots;
    applied = { ...applied, from: result.ref };
  }

  return {
    lots,
    movements: [...state.movements, applied]
  };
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
