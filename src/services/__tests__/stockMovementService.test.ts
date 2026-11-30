import { describe, expect, it } from 'vitest';
import { StockMovement } from '../../types';
import {
  buildMonthlyMovementDoc,
  collectPayloadMovements,
  groupMovementsByMonth,
  movementDocId
} from '../stockMovementService';

function movement(id: string, occurredAt: string): StockMovement {
  return {
    id,
    type: 'OPENING',
    materialId: 'mat_1',
    qtyKgSigned: 100,
    occurredAt,
    date: occurredAt.slice(0, 10),
    idempotencyKey: `opening:mat_1:${id}`,
    actorEmail: 'system@erp.local'
  };
}

describe('stockMovementService — indeks movements/{YYYYMM}', () => {
  it('menyamakan id dokumen dengan movement.id yang tersimpan', () => {
    const source = movement('mov_open_mat_1_CK:1', '2026-11-30T07:00:00+07:00');
    const doc = buildMonthlyMovementDoc(source);
    expect(doc.monthKey).toBe('202611');
    expect(doc.movement.id).toBe(movementDocId(source));
    expect(doc.movement.id).toMatch(/^[a-zA-Z0-9_-]+$/);
  });

  it('mengelompokkan movement per bulan', () => {
    const groups = groupMovementsByMonth([
      movement('mov_1', '2026-10-23T00:00:00'),
      movement('mov_2', '2026-11-01T00:00:00'),
      movement('mov_3', '2026-10-24T00:00:00')
    ]);
    expect(groups.get('202610')).toHaveLength(2);
    expect(groups.get('202611')).toHaveLength(1);
  });

  it('mengambil movement dari payload transaksi', () => {
    const single = movement('mov_1', '2026-10-23T00:00:00');
    const multi = movement('mov_2', '2026-10-23T00:00:00');
    expect(collectPayloadMovements({ ledger: { movement: single } })).toEqual([single]);
    expect(collectPayloadMovements({ ledger: { movements: [multi] } })).toEqual([multi]);
    expect(collectPayloadMovements({})).toEqual([]);
  });
});
