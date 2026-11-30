import { afterAll, describe, expect, it } from 'vitest';
import { getSampleState } from '../storage';
import { getCurrentShift, getShiftPeriodInfo } from '../shifts';
import { calculateShiftAllLinesOee } from '../oeeEngine';
import { movementMonthKey } from '../stockLedgerBackfill';
import { buildReconciliationReport } from '../reconciliationReport';

const ORIGINAL_TZ = process.env.TZ;

function withTz<T>(tz: string, fn: () => T): T {
  process.env.TZ = tz;
  return fn();
}

afterAll(() => {
  if (ORIGINAL_TZ === undefined) delete process.env.TZ;
  else process.env.TZ = ORIGINAL_TZ;
});

describe('Sprint 5 — perilaku dua timezone', () => {
  it('Asia/Jakarta: 00:30 UTC masih Shift 1 tanggal berjalan', () => {
    const instant = new Date('2026-11-30T00:30:00Z');
    const info = withTz('Asia/Jakarta', () => getShiftPeriodInfo(instant));
    expect(withTz('Asia/Jakarta', () => getCurrentShift(instant).shift)).toBe(1);
    expect(info.operationalDate).toBe('2026-11-30');
    expect(info.shiftKey).toBe('2026-11-30-S1');
  });

  it('UTC: 00:30 UTC adalah kelanjutan Shift 3 tanggal sebelumnya', () => {
    const instant = new Date('2026-11-30T00:30:00Z');
    const info = withTz('UTC', () => getShiftPeriodInfo(instant));
    expect(withTz('UTC', () => getCurrentShift(instant).shift)).toBe(3);
    expect(info.operationalDate).toBe('2026-11-29');
    expect(info.shiftKey).toBe('2026-11-29-S3');
  });

  it('kunci bulan movement dan rekonsiliasi tetap stabil pada kedua timezone', () => {
    const instant = new Date('2026-11-30T08:30:00Z');
    const jakartaKey = withTz('Asia/Jakarta', () =>
      movementMonthKey(instant.toISOString())
    );
    const utcKey = withTz('UTC', () => movementMonthKey(instant.toISOString()));
    expect(jakartaKey).toBe('202611');
    expect(utcKey).toBe('202611');

    const jakartaReport = withTz('Asia/Jakarta', () => buildReconciliationReport(getSampleState()));
    const utcReport = withTz('UTC', () => buildReconciliationReport(getSampleState()));
    expect(jakartaReport.mismatchCount).toBe(0);
    expect(utcReport.mismatchCount).toBe(0);
    expect(jakartaReport.totalDeltaKg).toBe(utcReport.totalDeltaKg);
  });

  it('tidak ada regresi OEE untuk timestamp eksplisit pada kedua timezone', () => {
    const state = getSampleState();
    const nowMs = Date.parse('2026-11-30T08:00:00Z');
    const jakarta = withTz('Asia/Jakarta', () =>
      calculateShiftAllLinesOee(state, '2026-10-24', 1, nowMs)
    );
    const utc = withTz('UTC', () => calculateShiftAllLinesOee(state, '2026-10-24', 1, nowMs));
    expect(jakarta).toEqual(utc);
  });
});
