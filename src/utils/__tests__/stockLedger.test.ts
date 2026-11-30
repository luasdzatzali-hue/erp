import { describe, expect, it } from 'vitest';
import { StockMovement } from '../../types';
import {
  applyMovement,
  createEmptyLedger,
  reconcileStock,
  StockLedgerState
} from '../stockLedger';

type MovementInput = Partial<StockMovement> &
  Pick<StockMovement, 'type' | 'qtyKgSigned' | 'idempotencyKey'>;

const CK_LINE_A = {
  area: 'CK' as const,
  lineId: 'line_a',
  lineName: 'Line A',
  binCode: 'CK-01'
};

const WNR_LINE_B = {
  area: 'WINEROTO' as const,
  lineId: 'line_b',
  lineName: 'Line B'
};

function move(input: MovementInput): StockMovement {
  return {
    id: `mv_${input.idempotencyKey}`,
    materialId: 'mat_1',
    date: '2026-11-30',
    occurredAt: '2026-11-30T07:00:00+07:00',
    shift: 1,
    actorEmail: 'operator@erp.local',
    ...input
  };
}

function atDate(date: string): Partial<StockMovement> {
  return { date, occurredAt: `${date}T07:00:00+07:00` };
}

describe('stockLedger.applyMovement', () => {
  it('membuat lot OPENING dan RECEIPT sehingga saldo cocok', () => {
    let ledger = createEmptyLedger();
    ledger = applyMovement(
      ledger,
      move({ type: 'OPENING', qtyKgSigned: 100, to: CK_LINE_A, idempotencyKey: 'open-1' })
    );
    ledger = applyMovement(
      ledger,
      move({
        type: 'RECEIPT',
        qtyKgSigned: 50,
        to: CK_LINE_A,
        idempotencyKey: 'rec-1',
        receiptId: 'rec_1',
        receiptNumber: 'RCV-202611-001'
      })
    );

    const rows = reconcileStock(ledger, 'mat_1');
    expect(ledger.lots).toHaveLength(2);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      balanceKg: 150,
      lotKg: 150,
      deltaKg: 0,
      status: 'COCOK'
    });
  });

  it('mengonsumsi FIFO tertua saat ISSUE', () => {
    let ledger = createEmptyLedger();
    ledger = applyMovement(
      ledger,
      move({
        type: 'OPENING',
        qtyKgSigned: 100,
        to: CK_LINE_A,
        idempotencyKey: 'open-2',
        ...atDate('2026-11-01')
      })
    );
    ledger = applyMovement(
      ledger,
      move({
        type: 'RECEIPT',
        qtyKgSigned: 50,
        to: CK_LINE_A,
        idempotencyKey: 'rec-2',
        ...atDate('2026-11-02')
      })
    );
    ledger = applyMovement(
      ledger,
      move({ type: 'ISSUE', qtyKgSigned: -30, from: CK_LINE_A, idempotencyKey: 'use-2' })
    );

    expect(ledger.lots.find(lot => lot.sourceType === 'OPENING')?.remainingQtyKg).toBe(70);
    expect(ledger.lots.find(lot => lot.sourceType === 'RECEIPT')?.remainingQtyKg).toBe(50);
    expect(reconcileStock(ledger, 'mat_1')[0]).toMatchObject({ balanceKg: 120, lotKg: 120 });
  });

  it('mengurangi reject hanya sekali dari lot yang ditentukan', () => {
    let ledger = createEmptyLedger();
    const receipt = move({
      type: 'RECEIPT',
      qtyKgSigned: 100,
      to: CK_LINE_A,
      idempotencyKey: 'rec-3',
      lotId: 'lot_reject'
    });
    ledger = applyMovement(ledger, receipt);
    ledger = applyMovement(
      ledger,
      move({
        type: 'REJECT',
        qtyKgSigned: -10,
        from: { ...CK_LINE_A, lotId: 'lot_reject' },
        idempotencyKey: 'rej-3'
      })
    );

    expect(ledger.movements).toHaveLength(2);
    expect(ledger.lots[0].remainingQtyKg).toBe(90);
    expect(reconcileStock(ledger, 'mat_1')[0]).toMatchObject({
      balanceKg: 90,
      lotKg: 90,
      deltaKg: 0
    });
  });

  it('memindahkan lokasi lot saat TRANSFER dan menjaga id lot', () => {
    let ledger = createEmptyLedger();
    ledger = applyMovement(
      ledger,
      move({
        type: 'RECEIPT',
        qtyKgSigned: 100,
        to: CK_LINE_A,
        idempotencyKey: 'rec-4',
        lotId: 'lot_transfer'
      })
    );
    ledger = applyMovement(
      ledger,
      move({
        type: 'TRANSFER',
        qtyKgSigned: 100,
        from: CK_LINE_A,
        to: WNR_LINE_B,
        idempotencyKey: 'trf-4'
      })
    );

    const movedLot = ledger.lots.find(lot => lot.id === 'lot_transfer');
    expect(movedLot).toMatchObject({ area: 'WINEROTO', lineId: 'line_b' });
    const rows = reconcileStock(ledger, 'mat_1');
    expect(rows.find(row => row.lineId === 'line_a')).toMatchObject({ balanceKg: 0, lotKg: 0 });
    expect(rows.find(row => row.lineId === 'line_b')).toMatchObject({
      balanceKg: 100,
      lotKg: 100,
      status: 'COCOK'
    });
  });

  it('mencatat ADJUST positif dan negatif sebagai movement', () => {
    let ledger = createEmptyLedger();
    ledger = applyMovement(
      ledger,
      move({ type: 'RECEIPT', qtyKgSigned: 100, to: CK_LINE_A, idempotencyKey: 'rec-5' })
    );
    ledger = applyMovement(
      ledger,
      move({ type: 'ADJUST', qtyKgSigned: 20, to: CK_LINE_A, idempotencyKey: 'adj-5a' })
    );
    ledger = applyMovement(
      ledger,
      move({ type: 'ADJUST', qtyKgSigned: -5, from: CK_LINE_A, idempotencyKey: 'adj-5b' })
    );

    expect(reconcileStock(ledger, 'mat_1')[0]).toMatchObject({
      balanceKg: 115,
      lotKg: 115,
      status: 'COCOK'
    });
  });

  it('mengabaikan movement dengan idempotencyKey yang sama', () => {
    const first = createEmptyLedger();
    const receipt = move({
      type: 'RECEIPT',
      qtyKgSigned: 25,
      to: CK_LINE_A,
      idempotencyKey: 'rec-6'
    });
    const once = applyMovement(first, receipt);
    const twice = applyMovement(once, receipt);

    expect(twice).toBe(once);
    expect(twice.movements).toHaveLength(1);
    expect(twice.lots).toHaveLength(1);
  });

  it('menolak movement tanpa lokasi dan stok yang tidak cukup', () => {
    const empty = createEmptyLedger();
    expect(() =>
      applyMovement(empty, move({ type: 'RECEIPT', qtyKgSigned: 10, idempotencyKey: 'bad-7' }))
    ).toThrow(/lokasi tujuan/);

    const withStock: StockLedgerState = applyMovement(
      empty,
      move({ type: 'RECEIPT', qtyKgSigned: 10, to: CK_LINE_A, idempotencyKey: 'rec-7' })
    );
    expect(() =>
      applyMovement(
        withStock,
        move({ type: 'ISSUE', qtyKgSigned: -20, from: CK_LINE_A, idempotencyKey: 'use-7' })
      )
    ).toThrow(/Stok tidak cukup/);
  });
});

describe('stockLedger.reconcileStock', () => {
  it('menandai SELISIH ketika sisa lot tidak cocok dengan saldo', () => {
    let ledger = applyMovement(
      createEmptyLedger(),
      move({ type: 'RECEIPT', qtyKgSigned: 100, to: CK_LINE_A, idempotencyKey: 'rec-8' })
    );
    ledger = {
      ...ledger,
      lots: ledger.lots.map(lot => ({ ...lot, remainingQtyKg: lot.remainingQtyKg - 3 }))
    };

    expect(reconcileStock(ledger, 'mat_1')[0]).toMatchObject({
      balanceKg: 100,
      lotKg: 97,
      deltaKg: 3,
      status: 'SELISIH'
    });
  });
});
