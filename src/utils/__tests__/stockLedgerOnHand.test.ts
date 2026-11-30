import { describe, expect, it } from 'vitest';
import { AppState } from '../../types';
import { USE_STOCK_LEDGER } from '../featureFlags';
import { getSampleState } from '../storage';
import { computeLedgerAreaBalances, getLedgerAreaBalances } from '../stockLedgerOnHand';

describe('stockLedgerOnHand — cutover fail-safe', () => {
  it('flag default MATI: adapter tidak mengubah derivasi lama', () => {
    expect(USE_STOCK_LEDGER).toBe(false);
    expect(getLedgerAreaBalances(getSampleState())).toBeNull();
  });

  it('proyeksi ledger menghasilkan saldo area yang tidak negatif', () => {
    const balances = computeLedgerAreaBalances(getSampleState());
    expect(balances.size).toBeGreaterThan(0);
    expect(Array.from(balances.values()).every(value => value >= 0)).toBe(true);
    expect(balances.get('mat_1::CK')).toBeGreaterThan(0);
  });

  it('state rusak tidak membuat adapter melempar error', () => {
    const broken = {
      ...getSampleState(),
      master: { ...getSampleState().master, materials: undefined }
    } as unknown as AppState;
    expect(() => computeLedgerAreaBalances(broken)).toThrow();
    expect(getLedgerAreaBalances(broken)).toBeNull();
  });
});
