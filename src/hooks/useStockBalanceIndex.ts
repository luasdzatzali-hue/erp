import { useEffect, useRef, useState } from 'react';
import type { AppState } from '../types';
import {
  backfillStockMovementIndex,
  clearStockBalanceIndex,
  loadStockBalanceIndex
} from '../services/stockBalanceService';

interface UseStockBalanceIndexParams {
  enabled: boolean;
  workspaceId: string;
  isCloudAdmin: boolean;
  getMaster: () => AppState['master'];
  showToast: (msg: string, isError?: boolean) => void;
}

/**
 * Memuat indeks movement lengkap agar saldo stok tidak lagi diturunkan dari
 * jendela 500 transaksi terakhir. Bila indeks belum ada, admin membangunnya
 * sekali dari seluruh riwayat transaksi.
 *
 * Satu percobaan per workspace per sesi; percobaan diulang saat browser
 * kembali online. Kegagalan selalu fail-safe: saldo memakai jendela lokal.
 */
export function useStockBalanceIndex({
  enabled,
  workspaceId,
  isCloudAdmin,
  getMaster,
  showToast
}: UseStockBalanceIndexParams): void {
  const loadedWorkspaceRef = useRef<string | null>(null);
  const getMasterRef = useRef(getMaster);
  const showToastRef = useRef(showToast);
  const [retryTick, setRetryTick] = useState(0);
  getMasterRef.current = getMaster;
  showToastRef.current = showToast;

  useEffect(() => {
    const onOnline = () => {
      loadedWorkspaceRef.current = null;
      setRetryTick(tick => tick + 1);
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  useEffect(() => {
    if (!enabled) {
      clearStockBalanceIndex();
      loadedWorkspaceRef.current = null;
      return;
    }

    if (loadedWorkspaceRef.current === workspaceId) return;
    loadedWorkspaceRef.current = workspaceId;
    let cancelled = false;

    void (async () => {
      const status = await loadStockBalanceIndex(workspaceId);
      if (cancelled) return;
      if (status === 'offline' || status === 'error') {
        loadedWorkspaceRef.current = null;
        return;
      }
      if (status !== 'missing') return;

      if (!isCloudAdmin) {
        showToastRef.current(
          'Indeks saldo stok belum dibangun. Saldo sementara memakai jendela transaksi terbaru — minta admin membangun indeks.',
          true
        );
        return;
      }

      showToastRef.current('Membangun indeks saldo stok dari seluruh riwayat transaksi...');
      const result = await backfillStockMovementIndex(workspaceId, getMasterRef.current());
      if (cancelled) return;

      if (result.status === 'ready') {
        showToastRef.current(
          `Indeks saldo stok siap (${result.movementCount} movement, ${result.transactionCount} transaksi).`
        );
      } else {
        loadedWorkspaceRef.current = null;
        showToastRef.current(
          'Gagal membangun indeks saldo stok. Saldo sementara memakai jendela transaksi.',
          true
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled, workspaceId, isCloudAdmin, retryTick]);
}
