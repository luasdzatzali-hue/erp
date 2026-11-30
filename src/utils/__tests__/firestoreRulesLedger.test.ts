import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const rulesSource = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');

describe('Firestore Sprint 4 — inbound & ledger hardening', () => {
  it('memvalidasi payload receipt (requestId, qty, area, status, lokasi)', () => {
    expect(rulesSource).toContain('function isValidReceiptPayload(payload)');
    expect(rulesSource).toContain('isValidWorkspaceTransactionStrict(incoming())');
    expect(rulesSource).toContain("data.id == 'rec_req_' + data.payload.requestId");
  });

  it('membuat receipt immutable sehingga requestId duplikat ditolak rules', () => {
    expect(rulesSource).toContain("existing().type != 'RECEIPT'");
  });

  it('mewajibkan alasan untuk ADJUST negatif (Q4)', () => {
    expect(rulesSource).toContain('function isValidAdjustmentPayload(payload)');
    expect(rulesSource).toContain("data.type != 'ADJUSTMENT' || isValidAdjustmentPayload(data.payload)");
  });

  it('mendefinisikan sub-collection movements/{YYYYMM} dengan validasi movement', () => {
    expect(rulesSource).toContain('match /movements/{monthKey}');
    expect(rulesSource).toContain('match /{movementId}');
    expect(rulesSource).toContain('function isValidMonthlyMovementDoc(data)');
    expect(rulesSource).toContain("monthKey.matches('^[0-9]{6}$')");
    expect(rulesSource).toContain('allow delete: if false;');
  });

  it('tidak melemahkan penguncian APPROVED yang sudah ada', () => {
    expect(rulesSource.match(/!isApprovedClosure\(existing\(\)\)/g)).toHaveLength(2);
  });
});
