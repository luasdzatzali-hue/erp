export type OfflineQueueItemType =
  | 'TX_APPEND'
  | 'TX_UPDATE'
  | 'OEE_SNAPSHOT'
  | 'AUDIT_LOG'
  | 'IIOT_TELEMETRY'
  | 'TANK_HANDOVER'
  | 'SECTION_SYNC';

export interface OfflineQueueItem {
  id: string;
  type: OfflineQueueItemType;
  workspaceId: string;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  nextRetryAt: number;
  lastError?: string;
  dedupeKey?: string;
}

export interface OfflineQueueStatus {
  isOnline: boolean;
  pendingCount: number;
  isFlushing: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  nextRetryAt: number | null;
}

export interface OfflineDeadLetterItem extends OfflineQueueItem {
  failedAt: string;
  deadLetterReason: string;
}

export type OfflineFlushOutcome = 'ok' | 'retry' | 'quota_paused' | 'drop';

export const OFFLINE_SYNC_QUEUE_STORAGE_KEY = 'prodtrack_offline_sync_queue_v1';
export const OFFLINE_DEAD_LETTER_STORAGE_KEY = 'prodtrack_offline_dead_letter_v1';
export const MAX_QUEUE_SIZE = 500;
export const MAX_DEAD_LETTER_SIZE = 200;
/** Setelah N percobaan gagal, item dipindah ke dead-letter agar tidak memblokir antrean. */
export const MAX_OFFLINE_QUEUE_ATTEMPTS = 8;
