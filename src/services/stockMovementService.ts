import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { AppState, StockMovement } from '../types';
import {
  auth,
  db,
  handleFirestoreError,
  isCloudWritePaused,
  isQuotaExceededError,
  OperationType,
  runFirestoreWriteWithGuard,
  stripUndefinedDeep,
  tripCloudWriteQuotaPause
} from '../utils/firebaseSync';
import { getBrowserOnlineStatus, isNetworkOrOfflineError } from '../utils/offlineQueue';
import { backfillLedgerFromState, movementMonthKey } from '../utils/stockLedgerBackfill';

/** Indeks movement per bulan: /workspaces/{ws}/movements/{YYYYMM}/{movementId}. */

const BATCH_SIZE = 400;

export interface MonthlyMovementDoc {
  movement: StockMovement;
  monthKey: string;
}

export interface PersistMovementsResult {
  saved: number;
  skipped: number;
  months: string[];
}

export function movementDocId(movement: StockMovement): string {
  const cleaned = String(movement.id || '')
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  return cleaned || `mov_${movement.idempotencyKey}`.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
}

export function buildMonthlyMovementDoc(movement: StockMovement): MonthlyMovementDoc {
  const safeMovement = stripUndefinedDeep(movement);
  // Rules membandingkan movement.id dengan id dokumen indeks, jadi keduanya
  // memakai bentuk sanitized yang sama (id asli tetap ada di payload transaksi).
  return {
    movement: { ...safeMovement, id: movementDocId(movement) },
    monthKey: movementMonthKey(movement.occurredAt)
  };
}

export function groupMovementsByMonth(movements: StockMovement[]): Map<string, StockMovement[]> {
  const grouped = new Map<string, StockMovement[]>();
  movements.forEach(movement => {
    const key = movementMonthKey(movement.occurredAt);
    const bucket = grouped.get(key) || [];
    bucket.push(movement);
    grouped.set(key, bucket);
  });
  return grouped;
}

/** Ambil movement yang ikut dalam payload transaksi domain (ADR-001). */
export function collectPayloadMovements(payload: Record<string, unknown>): StockMovement[] {
  const ledger = payload.ledger;
  if (!ledger || typeof ledger !== 'object') return [];
  const entry = ledger as { movement?: StockMovement; movements?: StockMovement[] };
  return [entry.movement, ...(Array.isArray(entry.movements) ? entry.movements : [])].filter(
    (movement): movement is StockMovement => Boolean(movement && movement.id)
  );
}

/** Indeks movements/{YYYYMM} bersifat turunan; gagal indeks tidak memblokir transaksi. */
export function indexTransactionMovements(
  workspaceId: string,
  payload: Record<string, unknown>
): void {
  const movements = collectPayloadMovements(payload);
  if (movements.length === 0) return;
  void persistMonthlyMovements(workspaceId, movements).catch(() => undefined);
}

/**
 * Movement utama tetap berada di payload transaksi (sumber kebenaran).
 * Sub-collection ini hanya indeks turunan: aman dilewati saat offline karena
 * bisa dibangun ulang dari backfill.
 */
export async function persistMonthlyMovements(
  workspaceId: string,
  movements: StockMovement[]
): Promise<PersistMovementsResult> {
  const grouped = groupMovementsByMonth(movements);
  const empty: PersistMovementsResult = { saved: 0, skipped: movements.length, months: [] };
  if (
    movements.length === 0 ||
    !auth.currentUser ||
    !getBrowserOnlineStatus() ||
    isCloudWritePaused()
  ) {
    return empty;
  }

  const months: string[] = [];
  let saved = 0;

  try {
    for (const [monthKey, bucket] of grouped.entries()) {
      for (let i = 0; i < bucket.length; i += BATCH_SIZE) {
        if (isCloudWritePaused()) break;
        const chunk = bucket.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);
        chunk.forEach(movement => {
          const ref = doc(db, 'workspaces', workspaceId, 'movements', monthKey, movementDocId(movement));
          batch.set(ref, { ...buildMonthlyMovementDoc(movement), writtenAt: serverTimestamp() });
        });
        await runFirestoreWriteWithGuard(() => batch.commit());
        saved += chunk.length;
      }
      months.push(monthKey);
    }
    return { saved, skipped: movements.length - saved, months };
  } catch (error) {
    if (isQuotaExceededError(error)) {
      tripCloudWriteQuotaPause();
      return { saved, skipped: movements.length - saved, months };
    }
    if (isNetworkOrOfflineError(error)) {
      return { saved, skipped: movements.length - saved, months };
    }
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `workspaces/${workspaceId}/movements`
    );
    return { saved, skipped: movements.length - saved, months };
  }
}

/**
 * Entry point untuk aksi admin (Sprint 5/6): bangun ulang indeks movement
 * historis dari state tanpa mengubah payload transaksi sumber kebenaran.
 */
export async function persistLedgerBackfill(
  workspaceId: string,
  state: AppState,
  options?: Parameters<typeof backfillLedgerFromState>[1]
): Promise<PersistMovementsResult> {
  const ledger = backfillLedgerFromState(state, options).state;
  return persistMonthlyMovements(workspaceId, ledger.movements);
}
