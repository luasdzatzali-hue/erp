import {
  MAX_QUEUE_SIZE,
  OfflineDeadLetterItem,
  OFFLINE_DEAD_LETTER_STORAGE_KEY,
  OFFLINE_SYNC_QUEUE_STORAGE_KEY,
  OfflineQueueItem
} from './offlineQueueTypes';

const OFFLINE_IDB_NAME = 'prodtrack_mes_offline_db';
const OFFLINE_IDB_STORE = 'sync_queue';

let inMemoryQueueFallback: OfflineQueueItem[] = [];

export function readQueueFromStorage(): OfflineQueueItem[] {
  if (typeof localStorage === 'undefined') {
    return [...inMemoryQueueFallback];
  }
  try {
    const raw = localStorage.getItem(OFFLINE_SYNC_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (it): it is OfflineQueueItem =>
        Boolean(it && typeof it === 'object' && typeof it.id === 'string' && typeof it.type === 'string')
    );
  } catch {
    return [...inMemoryQueueFallback];
  }
}

export function writeQueueToStorage(items: OfflineQueueItem[]): void {
  const bounded = items.slice(-MAX_QUEUE_SIZE);
  inMemoryQueueFallback = [...bounded];
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(OFFLINE_SYNC_QUEUE_STORAGE_KEY, JSON.stringify(bounded));
    } catch {
      // Ignore storage quota issues; keep in-memory fallback
    }
  }
  void mirrorQueueToIndexedDb(bounded);
}

async function mirrorQueueToIndexedDb(items: OfflineQueueItem[]): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    await new Promise<void>(resolve => {
      const req = indexedDB.open(OFFLINE_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(OFFLINE_IDB_STORE)) {
          db.createObjectStore(OFFLINE_IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(OFFLINE_IDB_STORE, 'readwrite');
          const store = tx.objectStore(OFFLINE_IDB_STORE);
          store.clear();
          items.forEach(item => store.put(item));
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
        } catch {
          resolve();
        }
      };
      req.onerror = () => resolve();
    });
  } catch {
    // IndexedDB is a durability mirror; localStorage & memory already hold the queue
  }
}

export function readDeadLettersFromStorage(): OfflineDeadLetterItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OFFLINE_DEAD_LETTER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (it): it is OfflineDeadLetterItem =>
        Boolean(it && typeof it === 'object' && typeof it.id === 'string')
    );
  } catch {
    return [];
  }
}

export function writeDeadLettersToStorage(items: OfflineDeadLetterItem[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(OFFLINE_DEAD_LETTER_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}
