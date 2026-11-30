import { describe, expect, it } from 'vitest';
import {
  Material,
  MaterialRejectLog,
  MaterialStockAdjustment,
  MaterialUsage,
  StockMovement
} from '../../types';
import { buildReceiptLedger } from '../receiptLedger';
import { reconcileStock } from '../stockLedger';
import {
  buildAdjustmentMovements,
  buildLedgerFromTransactions,
  buildRejectMovement,
  buildTransferMovement,
  buildUsageCorrectionMovements,
  buildUsageMovement,
  LedgerProjectionInput
} from '../transactionLedger';

const ACTOR = 'operator@erp.local';
const OCCURRED = '2026-11-30T07:00:00+07:00';

function material(id = 'mat_1', ck = 100, wineroto = 0, tank = 0): Material {
  return {
    id,
    name: `Material ${id}`,
    type: 'bubuk',
    source: 'GDRM',
    packaging: 'zak 25 kg',
    weightKg: 25,
    initialStockCk: ck,
    initialStockWineroto: wineroto,
    initialStockTank: tank
  };
}

function receipt(id = 'rec_1', qty = 50, location: 'CK' | 'WINEROTO' | 'STORAGE_TANK' = 'CK') {
  const base = {
    id,
    receiptNumber: `RCV-${id}`,
    date: '2026-11-30',
    materialId: 'mat_1',
    requestedQty: qty,
    receivedQty: qty,
    location,
    status: 'Received' as const
  };
  const entry = buildReceiptLedger(base, ACTOR, OCCURRED);
  return { ...base, ledger: entry };
}

function usage(id = 'use_1', qty = 30, sourceLocation: 'CK' | 'WINEROTO' | 'STORAGE_TANK' = 'CK'): MaterialUsage {
  return {
    id,
    usageNumber: `USG-${id}`,
    date: '2026-11-30',
    shift: 1,
    skuId: 'sku_1',
    wipId: 'wip_1',
    materialId: 'mat_1',
    qty,
    batch: 1,
    usageQty: qty,
    sourceLocation
  };
}

function rejectLog(overrides: Partial<MaterialRejectLog> = {}): MaterialRejectLog {
  return {
    id: 'rej_1',
    timestamp: OCCURRED,
    date: '2026-11-30',
    shift: 1,
    stationType: 'LINE',
    materialId: 'mat_1',
    materialName: 'Material mat_1',
    unit: 'kg',
    rejectQtyInput: 10,
    rejectQtyKg: 10,
    sourceLocation: 'CK',
    equivalentCartonsLoss: 0,
    rejectCategory: 'KEMASAN_RUSAK',
    operatorName: 'Operator',
    ...overrides
  };
}

function adjustment(overrides: Partial<MaterialStockAdjustment> = {}): MaterialStockAdjustment {
  return {
    id: 'adj_1',
    adjustmentNumber: 'ADJ-20261130-001',
    date: '2026-11-30',
    timestamp: OCCURRED,
    materialId: 'mat_1',
    materialName: 'Material mat_1',
    location: 'CK',
    previousInitialStockKg: 100,
    newInitialStockKg: 110,
    deltaKg: 10,
    reason: 'Penyesuaian opname',
    adjustedBy: 'Administrator',
    ...overrides
  };
}

function input(overrides: Partial<LedgerProjectionInput> = {}): LedgerProjectionInput {
  return {
    materials: [material()],
    receipts: [],
    usages: [],
    rejectLogs: [],
    stockAdjustments: [],
    ...overrides
  };
}

function movementFilter(ledger: { movements: StockMovement[] }, type: StockMovement['type']): StockMovement[] {
  return ledger.movements.filter(item => item.type === type);
}

describe('transactionLedger — OPENING + ISSUE', () => {
  it('menyeimbangkan saldo dan lot dari saldo awal, receipt, lalu usage', () => {
    const rec = receipt();
    const use = { ...usage(), ledger: { movement: buildUsageMovement(usage(), ACTOR, OCCURRED) } };
    const ledger = buildLedgerFromTransactions(input({ receipts: [rec], usages: [use] }));

    expect(movementFilter(ledger, 'OPENING')).toHaveLength(1);
    expect(reconcileStock(ledger, 'mat_1')).toEqual([
      expect.objectContaining({ area: 'CK', balanceKg: 120, lotKg: 120, deltaKg: 0, status: 'COCOK' })
    ]);
  });
});

describe('transactionLedger — REJECT', () => {
  it('tidak membuat movement untuk reject yang sudah termasuk usageQty', () => {
    const log = rejectLog();
    expect(buildRejectMovement(log, ACTOR)).toBeNull();

    const ledger = buildLedgerFromTransactions(input({ rejectLogs: [log] }));
    expect(movementFilter(ledger, 'REJECT')).toHaveLength(0);
  });

  it('membuat satu movement REJECT untuk reject mandiri', () => {
    const log = rejectLog({ id: 'rej_standalone', includedInUsageQty: false });
    const movement = buildRejectMovement(log, ACTOR);
    expect(movement).toMatchObject({
      type: 'REJECT',
      qtyKgSigned: -10,
      idempotencyKey: 'reject:rej_standalone'
    });

    const ledger = buildLedgerFromTransactions(
      input({ rejectLogs: [{ ...log, ledger: { movement: movement! } }] })
    );
    expect(movementFilter(ledger, 'REJECT')).toHaveLength(1);
    expect(reconcileStock(ledger, 'mat_1')[0]).toMatchObject({
      balanceKg: 90,
      lotKg: 90,
      deltaKg: 0
    });
  });
});

describe('transactionLedger — TRANSFER', () => {
  it('mencatat satu TRANSFER meski receipt lama tetap ditulis sebagai cermin', () => {
    const incoming = receipt('rec_inbound', 40);
    const transferId = '1774900000000';
    const transfer = buildTransferMovement('mat_1', 'CK', 'WINEROTO', 40, transferId, ACTOR, OCCURRED);
    const carrier = {
      ...usage('usg_tf', 40),
      ledger: { movement: transfer }
    };
    const legacyMirror = {
      id: 'rec_tf',
      receiptNumber: 'RCV-rec_tf',
      date: '2026-11-30',
      materialId: 'mat_1',
      requestedQty: 40,
      receivedQty: 40,
      location: 'WINEROTO' as const,
      status: 'Received' as const
    };

    const ledger = buildLedgerFromTransactions(
      input({ receipts: [incoming, legacyMirror], usages: [carrier] })
    );
    expect(movementFilter(ledger, 'TRANSFER')).toHaveLength(1);
    expect(movementFilter(ledger, 'ISSUE')).toHaveLength(0);
    expect(movementFilter(ledger, 'RECEIPT')).toHaveLength(1);

    const rows = reconcileStock(ledger, 'mat_1');
    expect(rows.find(row => row.area === 'CK')).toMatchObject({ balanceKg: 100, lotKg: 100 });
    expect(rows.find(row => row.area === 'WINEROTO')).toMatchObject({
      balanceKg: 40,
      lotKg: 40,
      status: 'COCOK'
    });
  });
});

describe('transactionLedger — ADJUST', () => {
  it('membuat satu ADJUST per area yang berubah', () => {
    const adj = adjustment({
      location: 'ALL',
      previousStockCk: 100,
      newStockCk: 110,
      previousStockWineroto: 20,
      newStockWineroto: 16,
      previousStockTank: 0,
      newStockTank: 0,
      deltaKg: 6
    });
    const movements = buildAdjustmentMovements(adj, ACTOR);
    expect(movements.map(item => item.idempotencyKey)).toEqual([
      'adjust:adj_1:CK',
      'adjust:adj_1:WINEROTO'
    ]);
    expect(movements[0].qtyKgSigned).toBe(10);
    expect(movements[1].qtyKgSigned).toBe(-4);

    // Produksi menyimpan initialStock* = nilai BARU setelah penyesuaian,
    // jadi OPENING dibangun dari 110/16 lalu ADJUST tidak dihitung ulang.
    const ledger = buildLedgerFromTransactions(
      input({
        materials: [material('mat_1', 110, 16, 0)],
        stockAdjustments: [{ ...adj, ledger: { movements } }]
      })
    );
    const rows = reconcileStock(ledger, 'mat_1');
    expect(rows.find(row => row.area === 'CK')).toMatchObject({ balanceKg: 110, lotKg: 110 });
    expect(rows.find(row => row.area === 'WINEROTO')).toMatchObject({ balanceKg: 16, lotKg: 16 });
  });
});

describe('transactionLedger — koreksi usage', () => {
  it('membatalkan issue lama lalu menulis issue baru dengan reversesMovementId', () => {
    const original = usage('use_1', 30);
    const originalWithLedger = {
      ...original,
      ledger: { movement: buildUsageMovement(original, ACTOR, OCCURRED) }
    };
    const next = { ...original, usageQty: 20 };
    const corrections = buildUsageCorrectionMovements(
      original,
      next,
      ACTOR,
      '2026-11-30T09:00:00+07:00',
      'Koreksi timbangan',
      buildLedgerFromTransactions(input({ usages: [originalWithLedger] }))
    );

    expect(corrections).toHaveLength(2);
    expect(corrections.every(item => item.reversesMovementId === 'mov_use_1')).toBe(true);
    expect(corrections[0]).toMatchObject({ type: 'ADJUST', qtyKgSigned: 30 });
    expect(corrections[1]).toMatchObject({ type: 'ISSUE', qtyKgSigned: -20 });

    const correctionRecord = adjustment({
      id: 'adj_fix',
      location: 'CK',
      deltaKg: -10,
      ledger: { movements: corrections }
    });
    const ledger = buildLedgerFromTransactions(
      input({ usages: [originalWithLedger], stockAdjustments: [correctionRecord] })
    );
    expect(reconcileStock(ledger, 'mat_1')[0]).toMatchObject({
      balanceKg: 80,
      lotKg: 80,
      status: 'COCOK'
    });
  });
});

describe('transactionLedger — toleransi data historis', () => {
  it('mencatat SELISIH alih-alih melempar saat stok historis kurang', () => {
    const overIssue = { ...usage('use_over', 200) };
    const ledger = buildLedgerFromTransactions(
      input({
        materials: [material('mat_1', 100, 0, 0)],
        usages: [{ ...overIssue, ledger: { movement: buildUsageMovement(overIssue, ACTOR, OCCURRED) } }]
      })
    );

    expect(movementFilter(ledger, 'ISSUE')).toHaveLength(1);
    expect(reconcileStock(ledger, 'mat_1')[0]).toMatchObject({ status: 'SELISIH' });
  });
});
