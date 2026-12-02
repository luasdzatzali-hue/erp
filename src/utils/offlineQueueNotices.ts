import type { OfflineFlushOutcome } from './offlineQueueTypes';

export interface OfflineFlushNotice {
  message: string;
  isError?: boolean;
}

export interface OfflineFlushSummary {
  flushedCount: number;
  remainingCount: number;
  pausedByQuota: boolean;
  deadLetteredCount: number;
}

/**
 * Menyusun notifikasi hasil flush antrean offline. Dipisah dari hook sinkronisasi
 * agar keputusan pesan (termasuk dead-letter) bisa diuji tanpa React.
 */
export function buildOfflineFlushNotices(
  result: OfflineFlushSummary,
  silentIfEmpty = false
): OfflineFlushNotice[] {
  const notices: OfflineFlushNotice[] = [];

  if (result.deadLetteredCount > 0) {
    notices.push({
      message: `${result.deadLetteredCount} transaksi ditolak berulang oleh Cloud dan dipindahkan ke arsip dead-letter.`,
      isError: true
    });
  }
  if (result.flushedCount > 0) {
    notices.push({ message: `${result.flushedCount} transaksi antrean offline berhasil disinkronkan ke Cloud.` });
  } else if (!silentIfEmpty && result.remainingCount === 0) {
    notices.push({ message: 'Semua data sudah tersinkronisasi penuh dengan Cloud Firestore.' });
  } else if (!silentIfEmpty && result.remainingCount > 0 && !result.pausedByQuota) {
    notices.push({
      message: `Masih tersisa ${result.remainingCount} antrean menunggu koneksi stabil.`,
      isError: true
    });
  }

  return notices;
}

export type { OfflineFlushOutcome };
