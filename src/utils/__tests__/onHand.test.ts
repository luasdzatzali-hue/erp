import { describe, expect, it } from 'vitest';
import { AppState } from '../../types';
import { getSampleState } from '../storage';
import { buildOnHandRows } from '../onHand';

function withReceiptLine(state: AppState, materialId: string): AppState {
  return {
    ...state,
    transactions: {
      ...state.transactions,
      receipts: (state.transactions.receipts || []).map(receipt =>
        receipt.materialId === materialId
          ? {
              ...receipt,
              lineId: 'line_b',
              lineName: 'Line B',
              binCode: 'CK-01/RAK-B2'
            }
          : receipt
      )
    }
  };
}

describe('buildOnHandRows', () => {
  it('returns one compact row per material with area and FIFO summary', () => {
    const state = getSampleState();
    const rows = buildOnHandRows(state);

    expect(rows).toHaveLength(state.master.materials.length);
    rows.forEach(row => {
      expect(row.materialId).toBeTruthy();
      expect(row.materialName).toBeTruthy();
      expect(row.totalKg).toBeGreaterThanOrEqual(0);
      expect(Array.isArray(row.areas)).toBe(true);
      expect(Array.isArray(row.fifoLots)).toBe(true);
      expect(['AMAN', 'MENIPIS', 'KOSONG']).toContain(row.status);
    });
  });

  it('exposes line grouping metadata on every row', () => {
    const rows = buildOnHandRows(getSampleState());

    rows.forEach(row => {
      expect(row.lineKey).toBeTruthy();
      expect(row.lineName).toBeTruthy();
      expect(['RECEIPT', 'REQUEST', 'BOM_ESTIMATE', 'UNASSIGNED']).toContain(row.lineSource);
    });
  });

  it('prefers the physical receipt line over BOM estimates', () => {
    const state = withReceiptLine(getSampleState(), 'mat_1');
    const row = buildOnHandRows(state).find(item => item.materialId === 'mat_1');

    expect(row?.lineKey).toBe('line_b');
    expect(row?.lineName).toBe('Line B');
    expect(row?.lineSource).toBe('RECEIPT');
  });

  it('carries line and bin placement into FIFO lots', () => {
    const state = withReceiptLine(getSampleState(), 'mat_1');
    const row = buildOnHandRows(state).find(item => item.materialId === 'mat_1');

    expect(row?.fifoLots.length).toBeGreaterThan(0);
    row?.fifoLots.forEach(lot => {
      expect(lot.lineId).toBe('line_b');
      expect(lot.lineName).toBe('Line B');
      expect(lot.binCode).toBe('CK-01/RAK-B2');
    });
  });

  it('orders FIFO lots from oldest receipt to newest', () => {
    const rows = buildOnHandRows(getSampleState());
    const rowWithLots = rows.find(row => row.fifoLots.length > 1);

    if (!rowWithLots) return;

    const dates = rowWithLots.fifoLots.map(lot => lot.date);
    expect(dates).toEqual([...dates].sort((a, b) => a.localeCompare(b)));
  });
});
