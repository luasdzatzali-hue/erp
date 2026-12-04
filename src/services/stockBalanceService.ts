import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot
} from 'firebase/firestore';
import type { AppState, StockMovement } from '../types';
import {
  auth,
  db,
  handleFirestoreError,
  isCloudWritePaused,
  OperationType,
  runFirestoreWriteWithGuard,
  stripUndefinedDeep
} from '../utils/firebaseSync';
import { getBrowserOnlineStatus } from '../utils/offlineQueue';
import { backfillLedgerFromState, movementMonthKey } from '../utils/stockLedgerBackfill';
import { registerMovementIndex, resetMovementIndex } from '../utils/stockMovementIndexStore';
import { getCleanBlankState } from '../utils/storage';
import { hydrateTransactionsFromDocs, type WorkspaceTransactionDoc } from './transactionService';
import {
  movementDocId,
  persistMonthlyMovements,
  stockMovementDocId
} from './stockMovementService';

/**
 * Indeks movement lengkap per workspace.
 *
 * Sumber kebenaran tetap movement di payload transaksi; koleksi
 * `stock_movements/{YYYYMM}_{movementId}` hanya proyeksi kecil yang bisa
 * dibangun ulang. Saldo stok dihitung dari indeks ini sehingga tidak lagi
 * bergantung pada jendela 500 transaksi terakhir.
 */

export const STOCK_MOVEMENTS_COLLECTION = 'stock_movements';
export const STOCK_MOVEMENTS_META_COLLECTION = 'stock_movements_meta';
export const STOCK_MOVEMENTS_META_DOC = 'index';
const PAGE_SIZE = 400;

export type StockIndexStatus = 'ready' | 'missing' | 'offline' | 'error';

function movementsCollection(workspaceId: string) {
  return collection(db, 'workspaces', workspaceId, STOCK_MOVEMENTS_COLLECTION);
}

function metaDocRef(workspaceId: string) {
  return doc(
    db,
    'workspaces',
    workspaceId,
    STOCK_MOVEMENTS_META_COLLECTION,
    STOCK_MOVEMENTS_META_DOC
  );
}

function isReadable(): boolean {
  return Boolean(auth.currentUser) && getBrowserOnlineStatus();
}

/** Muat seluruh movement dari indeks. Gagal/offline tidak pernah mengosongkan saldo. */
export async function loadStockBalanceIndex(workspaceId: string): Promise<StockIndexStatus> {
  // Jangan pernah memakai indeks workspace lain selama pemuatan berjalan.
  resetMovementIndex();
  if (!isReadable()) return 'offline';

  try {
    const meta = await getDoc(metaDocRef(workspaceId));
    if (!meta.exists()) {
      return 'missing';
    }

    const movements: StockMovement[] = [];
    let cursor: QueryDocumentSnapshot<DocumentData> | null = null;

    for (;;) {
      const pageQuery: Query<DocumentData> = cursor
        ? query(movementsCollection(workspaceId), orderBy('__name__'), startAfter(cursor), limit(PAGE_SIZE))
        : query(movementsCollection(workspaceId), orderBy('__name__'), limit(PAGE_SIZE));
      const page: QuerySnapshot<DocumentData> = await getDocs(pageQuery);
      if (page.empty) break;

      page.forEach((snapshot: QueryDocumentSnapshot<DocumentData>) => {
        const movement = (snapshot.data() as { movement?: StockMovement }).movement;
        if (movement && movement.materialId) movements.push(movement);
      });

      cursor = page.docs[page.docs.length - 1];
      if (page.size < PAGE_SIZE) break;
    }

    registerMovementIndex(movements);
    return 'ready';
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.GET,
      `workspaces/${workspaceId}/${STOCK_MOVEMENTS_COLLECTION}`
    );
    return 'error';
  }
}

async function loadAllTransactionDocs(workspaceId: string): Promise<WorkspaceTransactionDoc[]> {
  const docs: WorkspaceTransactionDoc[] = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
  const txCollection = collection(db, 'workspaces', workspaceId, 'transactions');

  for (;;) {
    const pageQuery: Query<DocumentData> = cursor
      ? query(txCollection, orderBy('__name__'), startAfter(cursor), limit(PAGE_SIZE))
      : query(txCollection, orderBy('__name__'), limit(PAGE_SIZE));
    const page: QuerySnapshot<DocumentData> = await getDocs(pageQuery);
    if (page.empty) break;

    page.forEach((snapshot: QueryDocumentSnapshot<DocumentData>) => {
      const data = snapshot.data();
      docs.push({
        id: snapshot.id,
        type: data.type,
        timestamp: data.timestamp,
        actorEmail: data.actorEmail,
        payload: data.payload || {},
        shift: data.shift,
        skuCode: data.skuCode
      } as WorkspaceTransactionDoc);
    });

    cursor = page.docs[page.docs.length - 1];
    if (page.size < PAGE_SIZE) break;
  }

  return docs;
}

export interface BackfillIndexResult {
  status: StockIndexStatus;
  transactionCount: number;
  movementCount: number;
  saved: number;
  pruned: number;
}

async function listStockMovementDocIds(workspaceId: string): Promise<string[]> {
  const ids: string[] = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;

  for (;;) {
    const pageQuery: Query<DocumentData> = cursor
      ? query(movementsCollection(workspaceId), orderBy('__name__'), startAfter(cursor), limit(PAGE_SIZE))
      : query(movementsCollection(workspaceId), orderBy('__name__'), limit(PAGE_SIZE));
    const page: QuerySnapshot<DocumentData> = await getDocs(pageQuery);
    if (page.empty) break;

    page.forEach((snapshot: QueryDocumentSnapshot<DocumentData>) => ids.push(snapshot.id));
    cursor = page.docs[page.docs.length - 1];
    if (page.size < PAGE_SIZE) break;
  }

  return ids;
}

/** Hapus dokumen indeks yang sudah tidak punya carrier transaksi (mis. setelah reset). */
async function pruneStockMovementDocs(workspaceId: string, keep: Set<string>): Promise<number> {
  const existing = await listStockMovementDocIds(workspaceId);
  const stale = existing.filter(id => !keep.has(id));
  let removed = 0;

  for (let i = 0; i < stale.length; i += PAGE_SIZE) {
    if (isCloudWritePaused()) break;
    const batch = writeBatch(db);
    stale.slice(i, i + PAGE_SIZE).forEach(id => {
      batch.delete(doc(db, 'workspaces', workspaceId, STOCK_MOVEMENTS_COLLECTION, id));
    });
    await runFirestoreWriteWithGuard(() => batch.commit());
    removed += Math.min(PAGE_SIZE, stale.length - i);
  }

  return removed;
}

/**
 * Bangun ulang indeks movement dari SELURUH riwayat transaksi (admin).
 * Jalankan saat produksi jeda: saldo ditulis sebagai proyeksi penuh.
 * Dokumen indeks yang carriernya sudah tidak ada ikut dipangkas.
 */
export async function backfillStockMovementIndex(
  workspaceId: string,
  master: AppState['master']
): Promise<BackfillIndexResult> {
  if (!isReadable()) {
    return { status: 'offline', transactionCount: 0, movementCount: 0, saved: 0, pruned: 0 };
  }
  if (isCloudWritePaused()) {
    return { status: 'error', transactionCount: 0, movementCount: 0, saved: 0, pruned: 0 };
  }

  try {
    const docs = await loadAllTransactionDocs(workspaceId);
    const hydrated = hydrateTransactionsFromDocs(docs);
    const blank = getCleanBlankState();

    const ledger = backfillLedgerFromState(
      {
        ...blank,
        master,
        transactions: { ...blank.transactions, ...hydrated }
      },
      // Semua tanggal lebih awal dari cutoff → seluruh riwayat diberi movement.
      { cutoffDate: '9999-12-31' }
    );

    const persisted = await persistMonthlyMovements(workspaceId, ledger.state.movements);

    const keep = new Set(
      ledger.state.movements.map(movement =>
        stockMovementDocId(movementMonthKey(movement.occurredAt), movementDocId(movement))
      )
    );
    const pruned = await pruneStockMovementDocs(workspaceId, keep);

    await setDoc(
      metaDocRef(workspaceId),
      stripUndefinedDeep({
        backfilledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        transactionCount: docs.length,
        movementCount: ledger.state.movements.length
      }),
      { merge: true }
    );

    registerMovementIndex(ledger.state.movements);
    return {
      status: 'ready',
      transactionCount: docs.length,
      movementCount: ledger.state.movements.length,
      saved: persisted.saved,
      pruned
    };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `workspaces/${workspaceId}/${STOCK_MOVEMENTS_COLLECTION}`
    );
    return { status: 'error', transactionCount: 0, movementCount: 0, saved: 0, pruned: 0 };
  }
}

export function clearStockBalanceIndex(): void {
  resetMovementIndex();
}
