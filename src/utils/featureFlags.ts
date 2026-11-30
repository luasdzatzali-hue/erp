/**
 * Feature flag publik (VITE_*). Default MATI — ledger masih berjalan sebagai
 * shadow ledger sampai backfill Sprint 4 diverifikasi di workspace target.
 */
function readBooleanFlag(raw: unknown): boolean {
  return String(raw ?? '').trim().toLowerCase() === 'true';
}

export const USE_STOCK_LEDGER = readBooleanFlag(import.meta.env.VITE_USE_STOCK_LEDGER);

export const FEATURE_FLAG_SOURCES = {
  USE_STOCK_LEDGER: 'VITE_USE_STOCK_LEDGER'
} as const;
