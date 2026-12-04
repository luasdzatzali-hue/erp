import type { StockMovement } from '../types';
import {
  addAreaBalances,
  AreaBalances,
  buildMovementIndex,
  emptyAreaBalances,
  MovementIndex,
  movementAreaDelta,
  movementIdentity
} from './stockBalanceLedger';

/**
 * Registry indeks movement di memori proses.
 *
 * Dipisah dari service Firestore supaya penulis transaksi bisa memperbarui
 * saldo tanpa mengimpor modul jaringan (dan tanpa circular import).
 * Nilai null berarti indeks belum pernah dimuat: pemanggil WAJIB jatuh ke
 * derivasi lama, bukan menganggap saldo nol.
 */

let activeIndex: MovementIndex | null = null;
let indexVersion = 0;
const listeners = new Set<() => void>();

function notify(): void {
  indexVersion += 1;
  listeners.forEach(listener => listener());
}

export function getMovementIndex(): MovementIndex | null {
  return activeIndex;
}

export function getMovementIndexVersion(): number {
  return indexVersion;
}

/** Dipakai `useSyncExternalStore` agar saldo ikut berubah saat indeks selesai dimuat. */
export function subscribeMovementIndex(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isMovementIndexReady(): boolean {
  return activeIndex !== null;
}

export function registerMovementIndex(movements: StockMovement[]): MovementIndex {
  activeIndex = buildMovementIndex(movements);
  notify();
  return activeIndex;
}

/** Tambahkan movement baru ke indeks aktif (idempoten per idempotencyKey). */
export function recordIndexedMovements(movements: StockMovement[]): void {
  if (!activeIndex || movements.length === 0) return;

  let changed = false;
  for (const movement of movements) {
    const key = movementIdentity(movement);
    if (activeIndex.keys.has(key)) continue;
    activeIndex.keys.add(key);
    changed = true;

    const delta = movementAreaDelta(movement);
    if (!delta) continue;
    const current: AreaBalances = activeIndex.sums.get(movement.materialId) || emptyAreaBalances();
    addAreaBalances(current, delta);
    activeIndex.sums.set(movement.materialId, current);
  }

  if (changed) notify();
}

export function resetMovementIndex(): void {
  activeIndex = null;
  notify();
}
