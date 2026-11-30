import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DIRTY_DOZEN_PAYLOADS } from '../../../firestore.rules.test';

const rulesSource = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');

describe('Firestore APPROVED closure immutability', () => {
  it('declares approval-controlled shift report and stock opname collections', () => {
    expect(rulesSource).toContain('match /shift_reports/{reportId}');
    expect(rulesSource).toContain('match /stock_opnames/{opnameId}');
  });

  it('denies updates to already APPROVED documents in both collections', () => {
    expect(rulesSource).toContain('!isApprovedClosure(existing())');
    expect(rulesSource.match(/!isApprovedClosure\(existing\(\)\)/g)).toHaveLength(2);
  });

  it('denies all deletes on approval-controlled collections', () => {
    expect(
      rulesSource.match(
        /match \/(shift_reports|stock_opnames)\/\{[a-zA-Z]+\} \{[\s\S]*?allow delete: if false;/g
      )
    ).toHaveLength(2);
  });

  it('requires admin approval plus server timestamp and actor binding', () => {
    expect(rulesSource.match(/incoming\(\)\.status != 'APPROVED'/g)).toHaveLength(4);
    expect(rulesSource).toContain('incoming().approvedAt == request.time');
    expect(rulesSource).toContain('incoming().approvedByUid == request.auth.uid');
  });

  it('includes adversarial APPROVED payloads in the security spec', () => {
    const ids = DIRTY_DOZEN_PAYLOADS.map(payload => payload.id);
    expect(ids).toContain(27);
    expect(ids).toContain(28);
    expect(ids).toContain(29);
    expect(ids).toContain(30);
    expect(
      DIRTY_DOZEN_PAYLOADS.filter(payload => payload.id >= 27).every(
        payload => payload.expected === 'PERMISSION_DENIED'
      )
    ).toBe(true);
  });
});
