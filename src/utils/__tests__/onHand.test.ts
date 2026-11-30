import { describe, expect, it } from 'vitest';
import { getSampleState } from '../storage';
import { buildOnHandRows } from '../onHand';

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

  it('orders FIFO lots from oldest receipt to newest', () => {
    const rows = buildOnHandRows(getSampleState());
    const rowWithLots = rows.find(row => row.fifoLots.length > 1);

    if (!rowWithLots) return;

    const dates = rowWithLots.fifoLots.map(lot => lot.date);
    expect(dates).toEqual([...dates].sort((a, b) => a.localeCompare(b)));
  });
});
