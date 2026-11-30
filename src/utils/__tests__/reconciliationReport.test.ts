import { describe, expect, it } from 'vitest';
import { AppState, StockMovement } from '../../types';
import { getSampleState } from '../storage';
import { buildReconciliationReport } from '../reconciliationReport';

function stateWithMovement(movement: StockMovement): AppState {
  const base = getSampleState();
  return {
    ...base,
    transactions: {
      ...base.transactions,
      receipts: [],
      usages: [],
      rejectLogs: [],
      stockAdjustments: [
        {
          id: 'adj_probe',
          adjustmentNumber: 'ADJ-PROBE',
          date: '2026-11-30',
          timestamp: '2026-11-30T07:00:00',
          materialId: 'mat_99',
          materialName: 'Material Probe',
          location: 'CK',
          previousInitialStockKg: 100,
          newInitialStockKg: 100,
          deltaKg: 0,
          reason: 'Probe',
          adjustedBy: 'QA',
          ledger: { movements: [movement] }
        }
      ]
    },
    master: {
      ...base.master,
      materials: [
        ...base.master.materials,
        {
          id: 'mat_99',
          name: 'Material Probe',
          type: 'bubuk',
          source: 'GDRM',
          packaging: 'zak 25 kg',
          weightKg: 25,
          initialStockCk: 100,
          initialStockWineroto: 0,
          initialStockTank: 0
        }
      ]
    }
  } as AppState;
}

describe('buildReconciliationReport', () => {
  it('menghasilkan baris COCOK tanpa selisih pada dataset sample', () => {
    const report = buildReconciliationReport(getSampleState());
    expect(report.rows.length).toBeGreaterThan(0);
    expect(report.mismatchCount).toBe(0);
    expect(report.totalDeltaKg).toBe(0);
    expect(report.rows.every(row => row.materialName.length > 0)).toBe(true);
  });

  it('menyertakan drill-down movement per material/area/line', () => {
    const state = getSampleState();
    const report = buildReconciliationReport(state);
    const ckRow = report.rows.find(row => row.materialId === 'mat_1' && row.area === 'CK');
    expect(ckRow).toBeDefined();
    expect(ckRow!.movements.length).toBeGreaterThan(0);
    expect(ckRow!.movements.every(item => Boolean(item.movementId && item.occurredAt))).toBe(true);
  });

  it('mendeteksi SELISIH ketika stok tidak cukup untuk ISSUE', () => {
    const movement: StockMovement = {
      id: 'mov_probe',
      type: 'ISSUE',
      materialId: 'mat_99',
      qtyKgSigned: -200,
      occurredAt: '2026-11-30T08:00:00',
      date: '2026-11-30',
      shift: 1,
      from: { area: 'CK' },
      idempotencyKey: 'issue:probe',
      actorEmail: 'qa@erp.local',
      notes: 'Probe selisih'
    };

    const report = buildReconciliationReport(stateWithMovement(movement));
    const row = report.rows.find(item => item.materialId === 'mat_99' && item.area === 'CK');
    expect(row?.status).toBe('SELISIH');
    expect(row?.deltaKg).not.toBe(0);
    expect(row?.movements.some(item => item.movementId === 'mov_probe')).toBe(true);
    expect(report.mismatchCount).toBeGreaterThan(0);
  });
});
