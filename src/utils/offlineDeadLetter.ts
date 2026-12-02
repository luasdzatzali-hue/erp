import {
  MAX_DEAD_LETTER_SIZE,
  OFFLINE_DEAD_LETTER_STORAGE_KEY,
  OfflineDeadLetterItem,
  OfflineQueueItem
} from './offlineQueueTypes';
import { readDeadLettersFromStorage, writeDeadLettersToStorage } from './offlineQueueStorage';

export function getOfflineDeadLetters(): OfflineDeadLetterItem[] {
  return readDeadLettersFromStorage();
}

export function pushOfflineDeadLetter(item: OfflineQueueItem, reason: string): void {
  if (typeof localStorage === 'undefined') return;
  const deadLetters = readDeadLettersFromStorage();
  deadLetters.push({
    ...item,
    failedAt: new Date().toISOString(),
    deadLetterReason: reason.slice(0, 300)
  });
  writeDeadLettersToStorage(deadLetters.slice(-MAX_DEAD_LETTER_SIZE));
}

export function clearOfflineDeadLetters(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(OFFLINE_DEAD_LETTER_STORAGE_KEY);
  } catch {
    // ignore
  }
}
