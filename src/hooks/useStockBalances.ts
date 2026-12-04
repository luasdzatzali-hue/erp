import { useMemo, useSyncExternalStore } from 'react';
import type { AppState } from '../types';
import { calculateStockBalances, type MaterialStockBalance } from '../utils/storage';
import {
  getMovementIndexVersion,
  subscribeMovementIndex
} from '../utils/stockMovementIndexStore';

/**
 * Saldo stok reaktif: dihitung dari indeks movement lengkap, dan dihitung ulang
 * begitu indeks selesai dimuat dari Firestore. `useMemo(state)` saja tidak cukup
 * karena indeks dimuat asinkron setelah state pertama kali dirender.
 */
export function useStockBalances(state: AppState): Record<string, MaterialStockBalance> {
  const version = useSyncExternalStore(
    subscribeMovementIndex,
    getMovementIndexVersion,
    getMovementIndexVersion
  );

  return useMemo(() => calculateStockBalances(state), [state, version]);
}
