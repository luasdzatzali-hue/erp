import { describe, expect, it } from 'vitest';
import {
  AppState,
  MaterialReceipt,
  MaterialRejectLog,
  MaterialStockAdjustment,
  MaterialUsage
} from '../../types';
import { getSampleState } from '../storage';
import { reconcileStock } from '../stockLedger';
import {
  backfillLedgerFromState,
  collectMovementsForMonth,
  getBackfillCutoffDate,
  movementMonthKey
} from '../stockLedgerBackfill';

const NOW = new Date(2026, 10, 30, 7, 0, 0); // 30 Nov 2026 lokal
const ACTOR = 'qa@erp.local';

function withTransactions(overrides: Partial<AppState['transactions']>): AppState {
  const base = getSampleState();
  return { ...base, transactions: { ...base.transactions, ...overrides } };
}

function receipt(overrides: Partial<MaterialReceipt> = {}): MaterialReceipt {
  return {
    id: 'rec_old',
    receiptNumber: 'RCV-202610-900',
    date: '2026-10-23',
    requestId: 'req_900',
    materialId: 'mat_1',
    requestedQty: 100,
    receivedQty: 100,
    location: 'CK',
    status: 'Received',
    ...overrides
  };
}

function usage(overrides: Partial<MaterialUsage> = {}): MaterialUsage {
  return {
    id: 'use_old',
    usageNumber: 'USG-202610-900',
    date: '2026-10-24',
    skuId: 'sku_1',
    wipId: 'wip_2',
    materialId: 'mat_1',
    qty: 40,
    batch: 1,
    usageQty: 40,
    sourceLocation: 'CK',
    ...overrides
  };
}

function rejectLog(overrides: Partial<MaterialRejectLog> = {}): MaterialRejectLog {
  return {
    id: 'rej_old',
    timestamp: '2026-10-24T07:00:00',
    date: '2026-10-24',
    shift: 1,
    stationType: 'LINE',
    materialId: 'mat_1',
    materialName: 'Material mat_1',
    unit: 'kg',
    rejectQtyInput: 5,
    rejectQtyKg: 5,
    sourceLocation: 'CK',
    equivalentCartonsLoss: 0,
    rejectCategory: 'KEMASAN_RUSAK',
    operatorName: 'Operator',
    ...overrides
  };
}

function adjustment(overrides: Partial<MaterialStockAdjustment> = {}): MaterialStockAdjustment {
  return {
    id: 'adj_old',
    adjustmentNumber: 'ADJ-20261025-001',
    date: '2026-10-25',
    timestamp: '2026-10-25T07:00:00',
    materialId: 'mat_1',
    materialName: 'Material mat_1',
    location: 'CK',
    previousInitialStockKg: 2500,
    newInitialStockKg: 2510,
    previousStockCk: 2500,
    newStockCk: 2510,
    deltaKg: 10,
    reason: 'Penyesuaian opname',
    adjustedBy: 'Administrator',
    ...overrides
  };
}

describe('stockLedgerBackfill — cutoff', () => {
  it('memakai tanggal 1 bulan berjalan sebagai cutoff (Q3)', () => {
    expect(getBackfillCutoffDate(NOW)).toBe('2026-11-01');
  });
});

describe('stockLedgerBackfill — enrich transaksi historis', () => {
  it('menulis ledger untuk receipt/usage sebelum cutoff dan deltaKg tetap nol', () => {
    const result = backfillLedgerFromState(
      withTransactions({ receipts: [receipt()], usages: [usage()], rejectLogs: [], stockAdjustments: [] }),
      { now: NOW, actorEmail: ACTOR }
    );

    expect(result.counts).toMatchObject({
      receipts: 1,
      usages: 1,
      rejectLogsSkipped: 0,
      transferMirrorsSkipped: 0
    });
    expect(result.receipts[0].ledger?.movement.type).toBe('RECEIPT');
    expect(result.usages[0].ledger?.movement.type).toBe('ISSUE');

    const rows = reconcileStock(result.state, 'mat_1');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every(row => row.deltaKg === 0 && row.status === 'COCOK')).toBe(true);
  });

  it('tidak menyentuh transaksi pada atau setelah cutoff', () => {
    const result = backfillLedgerFromState(
      withTransactions({
        receipts: [receipt({ id: 'rec_new', date: '2026-11-01', receiptNumber: 'RCV-202611-001' })],
        usages: [usage({ id: 'use_new', date: '2026-11-02', usageNumber: 'USG-202611-001' })]
      }),
      { now: NOW }
    );

    expect(result.counts.receipts).toBe(0);
    expect(result.counts.usages).toBe(0);
    expect(result.receipts[0].ledger).toBeUndefined();
    expect(result.usages[0].ledger).toBeUndefined();
  });

  it('melewati reject historis karena qty sudah termasuk usageQty (Q2)', () => {
    const result = backfillLedgerFromState(
      withTransactions({ rejectLogs: [rejectLog()] }),
      { now: NOW }
    );

    expect(result.counts.rejectLogsSkipped).toBe(1);
    expect(result.state.movements.some(movement => movement.type === 'REJECT')).toBe(false);
  });

  it('mengganti cermin transfer dengan satu TRANSFER tanpa RECEIPT ganda', () => {
    const mirror = receipt({
      id: 'rec_tf_t1',
      receiptNumber: 'TF-IN-0001',
      location: 'WINEROTO',
      requestId: undefined
    });
    const transferUsage = usage({
      id: 'usg_tf_t1',
      notes: 'Transfer stok dari CK ke WINEROTO',
      usageQty: 20,
      qty: 20
    });

    const result = backfillLedgerFromState(
      withTransactions({ receipts: [mirror], usages: [transferUsage] }),
      { now: NOW }
    );

    expect(result.counts.transfers).toBe(1);
    expect(result.counts.transferMirrorsSkipped).toBe(1);
    expect(result.state.movements.filter(movement => movement.type === 'TRANSFER')).toHaveLength(1);
    expect(
      result.state.movements.filter(
        movement => movement.type === 'RECEIPT' && movement.materialId === 'mat_1'
      )
    ).toHaveLength(0);
  });

  it('menghindari double count ADJUST karena initialStock sudah berisi nilai baru', () => {
    const state = withTransactions({
      receipts: [],
      usages: [],
      rejectLogs: [],
      stockAdjustments: [adjustment()]
    });
    const adjustedMaster: AppState = {
      ...state,
      master: {
        ...state.master,
        materials: state.master.materials.map(material =>
          material.id === 'mat_1' ? { ...material, initialStockCk: 2510 } : material
        )
      }
    };

    const result = backfillLedgerFromState(adjustedMaster, { now: NOW });
    expect(result.counts.adjustments).toBe(1);
    const ckRow = reconcileStock(result.state, 'mat_1').find(row => row.area === 'CK');
    expect(ckRow).toMatchObject({ balanceKg: 2510, lotKg: 2510, deltaKg: 0 });
  });

  it('idempoten bila dijalankan ulang pada carrier yang sudah punya ledger', () => {
    const state = withTransactions({ receipts: [receipt()], usages: [usage()] });
    const first = backfillLedgerFromState(state, { now: NOW });
    const second = backfillLedgerFromState(
      {
        ...state,
        transactions: {
          ...state.transactions,
          receipts: first.receipts,
          usages: first.usages,
          stockAdjustments: first.stockAdjustments
        }
      },
      { now: NOW }
    );

    expect(second.counts.receipts).toBe(0);
    expect(second.counts.usages).toBe(0);
    expect(second.state.movements).toHaveLength(first.state.movements.length);
  });
});

describe('stockLedgerBackfill — indeks bulanan', () => {
  it('mengelompokkan movement ke kunci YYYYMM', () => {
    const result = backfillLedgerFromState(
      withTransactions({ receipts: [receipt()], usages: [usage()] }),
      { now: NOW }
    );

    expect(movementMonthKey('2026-10-23T00:00:00')).toBe('202610');
    expect(collectMovementsForMonth(result.state, '202610')).toHaveLength(
      result.state.movements.filter(movement => movement.occurredAt.startsWith('2026-10')).length
    );
  });
});
