import { describe, expect, it } from 'vitest';
import { buildOfflineFlushNotices } from '../offlineQueueNotices';

const empty = { flushedCount: 0, remainingCount: 0, pausedByQuota: false, deadLetteredCount: 0 };

describe('buildOfflineFlushNotices', () => {
  it('announces a full sync only when nothing is pending', () => {
    expect(buildOfflineFlushNotices(empty)).toEqual([
      { message: 'Semua data sudah tersinkronisasi penuh dengan Cloud Firestore.' }
    ]);
  });

  it('stays quiet on silent flushes with an empty queue', () => {
    expect(buildOfflineFlushNotices(empty, true)).toEqual([]);
  });

  it('warns about dead-lettered items even when other items were flushed', () => {
    const notices = buildOfflineFlushNotices({
      flushedCount: 3,
      remainingCount: 0,
      pausedByQuota: false,
      deadLetteredCount: 1
    });
    expect(notices[0]).toEqual({
      message: '1 transaksi ditolak berulang oleh Cloud dan dipindahkan ke arsip dead-letter.',
      isError: true
    });
    expect(notices[1].message).toContain('3 transaksi antrean offline berhasil disinkronkan');
  });

  it('does not report a stuck queue when writes are quota-paused', () => {
    const notices = buildOfflineFlushNotices({
      flushedCount: 0,
      remainingCount: 4,
      pausedByQuota: true,
      deadLetteredCount: 0
    });
    expect(notices).toEqual([]);
  });

  it('reports the remaining queue size when still offline', () => {
    const notices = buildOfflineFlushNotices({
      flushedCount: 0,
      remainingCount: 2,
      pausedByQuota: false,
      deadLetteredCount: 0
    });
    expect(notices[0].message).toContain('2 antrean menunggu koneksi stabil');
    expect(notices[0].isError).toBe(true);
  });
});
