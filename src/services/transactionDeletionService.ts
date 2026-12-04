import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isCloudWritePaused,
  isQuotaExceededError,
  OperationType,
  runFirestoreWriteWithGuard,
  tripCloudWriteQuotaPause
} from '../utils/firebaseSync';
import type { FirestoreTransactionType } from './transactionService';

const DELETE_BATCH_SIZE = 400;
const PAGE_SIZE = 500;

/**
 * Hapus SEMUA dokumen transaksi bertipe tertentu (bukan hanya 500 terbaru).
 * Dipakai reset kategori admin. Indeks saldo wajib dibangun ulang setelahnya
 * oleh pemanggil (`backfillStockMovementIndex`).
 */
export async function deleteTransactionsByTypes(
  workspaceId: string,
  types: FirestoreTransactionType[]
): Promise<number> {
  if (!auth.currentUser || types.length === 0 || isCloudWritePaused()) return 0;
  const safeWorkspaceId = String(workspaceId || 'main')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  const path = `workspaces/${safeWorkspaceId}/transactions`;
  const typeSet = new Set(types);

  try {
    let deleted = 0;
    let cursor: QueryDocumentSnapshot<DocumentData> | null = null;

    for (;;) {
      if (isCloudWritePaused()) break;
      const q: Query<DocumentData> = cursor
        ? query(
            collection(db, 'workspaces', safeWorkspaceId, 'transactions'),
            orderBy('timestamp', 'desc'),
            startAfter(cursor),
            limit(PAGE_SIZE)
          )
        : query(
            collection(db, 'workspaces', safeWorkspaceId, 'transactions'),
            orderBy('timestamp', 'desc'),
            limit(PAGE_SIZE)
          );
      const snap = await getDocs(q);
      if (snap.empty) break;

      const matchingDocs = snap.docs.filter(d => {
        const t = d.data()?.type as FirestoreTransactionType | undefined;
        return Boolean(t && typeSet.has(t));
      });

      for (let i = 0; i < matchingDocs.length; i += DELETE_BATCH_SIZE) {
        if (isCloudWritePaused()) break;
        const chunk = matchingDocs.slice(i, i + DELETE_BATCH_SIZE);
        const batch = writeBatch(db);
        chunk.forEach(d => batch.delete(d.ref));
        await runFirestoreWriteWithGuard(() => batch.commit());
        deleted += chunk.length;
      }

      cursor = snap.docs[snap.docs.length - 1];
      if (snap.size < PAGE_SIZE) break;
    }

    return deleted;
  } catch (error) {
    if (isQuotaExceededError(error)) {
      tripCloudWriteQuotaPause();
      return 0;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
    return 0;
  }
}
