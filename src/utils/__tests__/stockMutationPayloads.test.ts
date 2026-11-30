import { describe, expect, it } from 'vitest';
import { MaterialReceipt } from '../../types';
import { createReceiptWithLedger } from '../stockMutationPayloads';

const NOW = '2026-11-30T07:00:00.000Z';

function input(requestId?: string): Omit<MaterialReceipt, 'id' | 'receiptNumber' | 'date'> {
  return {
    requestId,
    materialId: 'mat_1',
    requestedQty: 100,
    receivedQty: 100,
    location: 'CK',
    status: 'Received'
  };
}

describe('createReceiptWithLedger — idempotensi inbound (Sprint 4)', () => {
  it('memakai id deterministik per requestId sehingga duplikat ditolak rules', () => {
    const first = createReceiptWithLedger(input('req_101'), [], 'ops@erp.local', NOW);
    expect(first?.id).toBe('rec_req_req_101');
    expect(first?.ledger?.movement.type).toBe('RECEIPT');
  });

  it('menolak request yang sudah diterima', () => {
    const first = createReceiptWithLedger(input('req_101'), [], 'ops@erp.local', NOW);
    const second = createReceiptWithLedger(
      input('req_101'),
      first ? [first] : [],
      'ops@erp.local',
      NOW
    );
    expect(second).toBeNull();
  });

  it('tetap mengizinkan penerimaan langsung tanpa requestId', () => {
    const direct = createReceiptWithLedger(input(), [], 'ops@erp.local', NOW);
    expect(direct?.id).toMatch(/^rec_\d+_[a-z0-9]+$/);
  });

  it('jangan memakai awalan rec_req_ untuk requestId di luar format id Firestore', () => {
    const odd = createReceiptWithLedger(input('req/101'), [], 'ops@erp.local', NOW);
    expect(odd?.id).not.toContain('rec_req_');
  });
});
