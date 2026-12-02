import { pushOfflineDeadLetter } from './offlineDeadLetter';
import { readQueueFromStorage, writeQueueToStorage } from './offlineQueueStorage';
import {
  MAX_OFFLINE_QUEUE_ATTEMPTS,
  MAX_QUEUE_SIZE,
  OfflineFlushOutcome,
  OfflineQueueItem,
  OfflineQueueItemType,
  OfflineQueueStatus
} from './offlineQueueTypes';

export type {
  OfflineDeadLetterItem,
  OfflineFlushOutcome,
  OfflineQueueItem,
  OfflineQueueItemType,
  OfflineQueueStatus
} from './offlineQueueTypes';
export {
  MAX_OFFLINE_QUEUE_ATTEMPTS,
  MAX_QUEUE_SIZE,
  OFFLINE_DEAD_LETTER_STORAGE_KEY,
  OFFLINE_SYNC_QUEUE_STORAGE_KEY
} from './offlineQueueTypes';
export { clearOfflineDeadLetters, getOfflineDeadLetters } from './offlineDeadLetter';

const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 60000;

let currentIsFlushing = false;
let currentLastSyncedAt: string | null = null;
let currentLastError: string | null = null;
let currentIsOnline = getBrowserOnlineStatus();
const statusListeners = new Set<(status: OfflineQueueStatus) => void>();

export function getBrowserOnlineStatus(): boolean {
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine;
  }
  return true;
}

export function setOfflineQueueOnlineOverride(isOnline: boolean): void {
  currentIsOnline = isOnline;
  notifyStatusListeners();
}

export function computeExponentialBackoffMs(attempt: number): number {
  const safeAttempt = Math.max(1, Math.floor(attempt));
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, safeAttempt - 1));
}

export function isNetworkOrOfflineError(error: unknown): boolean {
  if (!getBrowserOnlineStatus()) return true;
  if (!error) return false;
  const errObj = error as { code?: unknown; message?: unknown; name?: unknown };
  const code = String(errObj.code || '').toLowerCase();
  const msg = String(errObj.message || error || '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    code === 'network-request-failed' ||
    msg.includes('offline') ||
    msg.includes('failed to get document because the client is offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('err_internet_disconnected') ||
    msg.includes('timeout') ||
    msg.includes('timed out')
  );
}

export function getOfflineQueueItems(): OfflineQueueItem[] {
  return readQueueFromStorage();
}

export function getOfflineQueueStatus(): OfflineQueueStatus {
  const items = readQueueFromStorage();
  const nextRetryAt =
    items.length > 0
      ? items.reduce((minTs, it) => (it.nextRetryAt < minTs ? it.nextRetryAt : minTs), items[0].nextRetryAt)
      : null;

  return {
    isOnline: currentIsOnline && getBrowserOnlineStatus(),
    pendingCount: items.length,
    isFlushing: currentIsFlushing,
    lastSyncedAt: currentLastSyncedAt,
    lastError: currentLastError,
    nextRetryAt
  };
}

function notifyStatusListeners(): void {
  const status = getOfflineQueueStatus();
  statusListeners.forEach(listener => {
    try {
      listener(status);
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function subscribeOfflineQueue(
  listener: (status: OfflineQueueStatus) => void
): () => void {
  statusListeners.add(listener);
  listener(getOfflineQueueStatus());
  return () => {
    statusListeners.delete(listener);
  };
}

export function enqueueOfflineSyncItem(params: {
  id?: string;
  type: OfflineQueueItemType;
  workspaceId: string;
  payload: Record<string, unknown>;
  dedupeKey?: string;
  lastError?: string;
}): OfflineQueueItem {
  const items = readQueueFromStorage();
  const nowIso = new Date().toISOString();
  const item: OfflineQueueItem = {
    id:
      params.id ||
      `oq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type: params.type,
    workspaceId: params.workspaceId || 'main',
    payload: params.payload,
    createdAt: nowIso,
    attempts: 0,
    nextRetryAt: 0,
    lastError: params.lastError,
    dedupeKey: params.dedupeKey
  };

  if (params.dedupeKey) {
    const existingIdx = items.findIndex(it => it.dedupeKey === params.dedupeKey);
    if (existingIdx >= 0) {
      items[existingIdx] = {
        ...items[existingIdx],
        payload: item.payload,
        createdAt: item.createdAt,
        nextRetryAt: 0,
        lastError: item.lastError ?? items[existingIdx].lastError
      };
      writeQueueToStorage(items);
      notifyStatusListeners();
      return items[existingIdx];
    }
  }

  items.push(item);

  // Antrean penuh: item tertua diarsipkan ke dead-letter, bukan dibuang diam-diam.
  if (items.length > MAX_QUEUE_SIZE) {
    const overflow = items.splice(0, items.length - MAX_QUEUE_SIZE);
    overflow.forEach(dropped =>
      pushOfflineDeadLetter(
        dropped,
        `Antrean penuh (${MAX_QUEUE_SIZE} item); item tertua diarsipkan ke dead-letter.`
      )
    );
  }

  writeQueueToStorage(items);
  notifyStatusListeners();
  return item;
}

export function removeOfflineQueueItem(id: string): void {
  const items = readQueueFromStorage().filter(it => it.id !== id);
  writeQueueToStorage(items);
  notifyStatusListeners();
}

export function clearOfflineQueue(): void {
  currentLastError = null;
  writeQueueToStorage([]);
  notifyStatusListeners();
}

export async function flushOfflineQueue(
  executor: (item: OfflineQueueItem) => Promise<OfflineFlushOutcome>,
  options?: { force?: boolean; nowMs?: number }
): Promise<{
  flushedCount: number;
  remainingCount: number;
  pausedByQuota: boolean;
  deadLetteredCount: number;
}> {
  if (currentIsFlushing) {
    const remaining = readQueueFromStorage().length;
    return { flushedCount: 0, remainingCount: remaining, pausedByQuota: false, deadLetteredCount: 0 };
  }

  const initialItems = readQueueFromStorage();
  if (initialItems.length === 0) {
    return { flushedCount: 0, remainingCount: 0, pausedByQuota: false, deadLetteredCount: 0 };
  }

  if (!getBrowserOnlineStatus() || !currentIsOnline) {
    return {
      flushedCount: 0,
      remainingCount: initialItems.length,
      pausedByQuota: false,
      deadLetteredCount: 0
    };
  }

  currentIsFlushing = true;
  notifyStatusListeners();

  let flushedCount = 0;
  let deadLetteredCount = 0;
  let pausedByQuota = false;
  const nowMs = options?.nowMs ?? Date.now();
  const workingQueue = [...initialItems];

  try {
    while (workingQueue.length > 0) {
      const head = workingQueue[0];
      if (!options?.force && head.nextRetryAt > nowMs) {
        break;
      }

      let outcome: OfflineFlushOutcome = 'retry';
      let errorMsg: string | undefined;
      let isTransientError = false;

      try {
        outcome = await executor(head);
      } catch (err) {
        outcome = 'retry';
        errorMsg = err instanceof Error ? err.message : String(err);
        isTransientError = isNetworkOrOfflineError(err);
      }

      if (outcome === 'ok' || outcome === 'drop') {
        workingQueue.shift();
        flushedCount += outcome === 'ok' ? 1 : 0;
        currentLastError = null;
        if (outcome === 'ok') {
          currentLastSyncedAt = new Date().toISOString();
        }
        writeQueueToStorage(workingQueue);
        continue;
      }

      if (outcome === 'quota_paused') {
        pausedByQuota = true;
        currentLastError = 'Kuota Firestore harian sedang dijeda. Antrean tetap aman tersimpan.';
        writeQueueToStorage(workingQueue);
        break;
      }

      // 'retry': apply exponential backoff while preserving FIFO head ordering
      const nextAttempts = (head.attempts || 0) + 1;
      const failureReason = errorMsg || head.lastError || 'Gagal menjangkau Cloud Firestore';

      // Hanya kegagalan PERMANEN (mis. payload melanggar rules) yang dipindahkan
      // ke dead-letter. Gangguan jaringan bisa bertahan lebih lama dari N percobaan,
      // jadi transaksi valid tidak boleh dibuang hanya karena Wi-Fi pabrik buruk.
      const hasFailureDetail = Boolean(errorMsg || head.lastError);
      const transientFailure =
        isTransientError || isNetworkOrOfflineError(failureReason) || !hasFailureDetail;
      if (!transientFailure && nextAttempts >= MAX_OFFLINE_QUEUE_ATTEMPTS) {
        pushOfflineDeadLetter(
          { ...head, attempts: nextAttempts, lastError: failureReason },
          `Dipindahkan ke dead-letter setelah ${nextAttempts} percobaan: ${failureReason}`
        );
        workingQueue.shift();
        deadLetteredCount += 1;
        currentLastError = `1 antrean dipindahkan ke dead-letter setelah ${nextAttempts} percobaan.`;
        writeQueueToStorage(workingQueue);
        continue;
      }

      const delayMs = computeExponentialBackoffMs(nextAttempts);
      workingQueue[0] = {
        ...head,
        attempts: nextAttempts,
        nextRetryAt: nowMs + delayMs,
        lastError: failureReason
      };
      currentLastError = workingQueue[0].lastError || null;
      writeQueueToStorage(workingQueue);
      break;
    }
  } finally {
    currentIsFlushing = false;
    notifyStatusListeners();
  }

  return {
    flushedCount,
    remainingCount: workingQueue.length,
    pausedByQuota,
    deadLetteredCount
  };
}
