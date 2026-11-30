import { describe, expect, it } from 'vitest';
import { MaterialReceipt } from '../../types';
import { reconcileStock } from '../stockLedger';
import {
  buildLedgerFromReceipts,
  buildReceiptLedger,
  buildReceiptNumber,
  hasReceiptForRequest
} from '../receiptLedger';

function receipt(overrides: Partial<MaterialReceipt> = {}): MaterialReceipt {
  return {
    id: 'rec_1',
    receiptNumber: 'RCV-202611-001',
    date: '2026-11-30',
    materialId: 'mat_1',
    requestedQty: 100,
    receivedQty: 100,
    location: 'CK',
    status: 'Received',
    ...overrides
  };
}

describe('buildReceiptNumber', () => {
  it('membuat nomor pertama untuk periode berjalan', () => {
    expect(buildReceiptNumber([], '2026-11-30T07:00:00.000Z')).toBe('RCV-202611-001');
  });

  it('melewati nomor yang bentrok setelah pruning', () => {
    const existing = ['RCV-202611-001', 'RCV-202611-003', 'RCV-202610-001'];
    expect(buildReceiptNumber(existing, '2026-11-30T07:00:00.000Z')).toBe('RCV-202611-004');
  });
});

describe('hasReceiptForRequest', () => {
  it('mendeteksi request yang sudah diterima', () => {
    const receipts = [receipt({ requestId: 'req_1' })];
    expect(hasReceiptForRequest(receipts, 'req_1')).toBe(true);
    expect(hasReceiptForRequest(receipts, 'req_2')).toBe(false);
    expect(hasReceiptForRequest(receipts, undefined)).toBe(false);
  });
});

describe('buildReceiptLedger', () => {
  it('membentuk movement RECEIPT dan lot dengan lini/bin fisik', () => {
    const rec = receipt({
      receivedQty: 75,
      shift: 2,
      lineId: 'line_b',
      lineName: 'Line B',
      binCode: 'CK-01/RAK-B2',
      batchLotNumber: 'LOT-123'
    });
    const { movement, lot } = buildReceiptLedger(
      rec,
      'operator@erp.local',
      '2026-11-30T07:00:00+07:00'
    );

    expect(movement).toMatchObject({
      type: 'RECEIPT',
      materialId: 'mat_1',
      qtyKgSigned: 75,
      receiptId: 'rec_1',
      shift: 2,
      idempotencyKey: 'receipt:rec_1',
      to: { area: 'CK', lineId: 'line_b', binCode: 'CK-01/RAK-B2' }
    });
    expect(lot).toMatchObject({
      id: 'lot_rec_1',
      materialId: 'mat_1',
      remainingQtyKg: 75,
      sourceType: 'RECEIPT'
    });

    const ledger = buildLedgerFromReceipts([{ ...rec, ledger: { movement, lot } }]);
    expect(reconcileStock(ledger, 'mat_1')[0]).toMatchObject({
      balanceKg: 75,
      lotKg: 75,
      deltaKg: 0,
      status: 'COCOK'
    });
  });

  it('tidak menggandakan saldo saat receipt diproyeksikan dua kali', () => {
    const rec = receipt({ id: 'rec_2', receiptNumber: 'RCV-202611-002' });
    const entry = buildReceiptLedger(rec, 'operator@erp.local', '2026-11-30T07:00:00+07:00');
    const withLedger = { ...rec, ledger: entry };

    const ledger = buildLedgerFromReceipts([withLedger, withLedger]);
    expect(ledger.movements).toHaveLength(1);
    expect(ledger.lots).toHaveLength(1);
  });
});
