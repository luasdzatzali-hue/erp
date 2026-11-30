import {
  AppState,
  MaterialReceipt,
  MaterialStockAdjustment,
  MaterialUsage,
  StockMovement
} from '../types';
import {
  buildAdjustmentMovements,
  buildTransferMovement,
  buildUsageMovement
} from './movementBuilders';
import { buildReceiptLedger } from './receiptLedger';
import { StockLedgerState } from './stockLedger';
import { buildLedgerFromTransactions } from './transactionLedger';

/** Backfill sekali pakai (Sprint 4). Reject historis sengaja dilewati (Q2 RPD). */

export const BACKFILL_ACTOR = 'backfill@erp.local';
export const BACKFILL_SHIFT = 1;

const RECEIPT_TRANSFER_PREFIX = 'rec_tf_';
const USAGE_TRANSFER_PREFIX = 'usg_tf_';

export interface BackfillCounts {
  receipts: number;
  usages: number;
  transfers: number;
  adjustments: number;
  rejectLogsSkipped: number;
  transferMirrorsSkipped: number;
}

export interface LedgerBackfillResult {
  state: StockLedgerState;
  receipts: MaterialReceipt[];
  usages: MaterialUsage[];
  stockAdjustments: MaterialStockAdjustment[];
  counts: BackfillCounts;
}

export interface BackfillOptions {
  /** YYYY-MM-DD; default: tanggal 1 bulan berjalan (awal shift 1). */
  cutoffDate?: string;
  now?: Date;
  actorEmail?: string;
}

function formatLocalDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function getBackfillCutoffDate(now: Date = new Date()): string {
  return formatLocalDate(new Date(now.getFullYear(), now.getMonth(), 1));
}

function isBeforeCutoff(date: string | undefined, cutoffDate: string): boolean {
  return Boolean(date && date.slice(0, 10) < cutoffDate);
}

function normalizeDate(date: string | undefined): string {
  return date?.slice(0, 10) || '1970-01-01';
}

function occurredAtFor(date: string | undefined): string {
  return `${normalizeDate(date)}T00:00:00`;
}

function transferIdFromReceipt(receipt: MaterialReceipt): string | null {
  if (receipt.id?.startsWith(RECEIPT_TRANSFER_PREFIX)) {
    return receipt.id.slice(RECEIPT_TRANSFER_PREFIX.length);
  }
  const number = receipt.receiptNumber || '';
  return number.startsWith('TF-IN-') ? number.slice('TF-IN-'.length) : null;
}

function transferIdFromUsage(usage: MaterialUsage): string | null {
  if (usage.id?.startsWith(USAGE_TRANSFER_PREFIX)) {
    return usage.id.slice(USAGE_TRANSFER_PREFIX.length);
  }
  return (usage.notes || '').startsWith('Transfer stok dari ') ? usage.id : null;
}

/**
 * Menghasilkan carrier transaksi yang sudah punya ledger + state ledger final.
 * Fungsi murni: caller yang memutuskan kapan dan bagaimana menyimpan hasilnya.
 */
export function backfillLedgerFromState(
  appState: AppState,
  options: BackfillOptions = {}
): LedgerBackfillResult {
  const cutoffDate = options.cutoffDate ?? getBackfillCutoffDate(options.now);
  const actorEmail = options.actorEmail ?? BACKFILL_ACTOR;
  const counts: BackfillCounts = {
    receipts: 0,
    usages: 0,
    transfers: 0,
    adjustments: 0,
    rejectLogsSkipped: 0,
    transferMirrorsSkipped: 0
  };

  const rawReceipts = appState.transactions.receipts || [];
  const rawUsages = appState.transactions.usages || [];
  const mirrorReceipts = new Map<string, MaterialReceipt>();
  rawReceipts.forEach(receipt => {
    const transferId = transferIdFromReceipt(receipt);
    if (transferId && !receipt.ledger) mirrorReceipts.set(transferId, receipt);
  });

  const receipts = rawReceipts.map(receipt => {
    if (receipt.ledger || !isBeforeCutoff(receipt.date, cutoffDate)) return receipt;
    // Cermin transfer tidak boleh jadi RECEIPT kedua di ledger; movement TRANSFER
    // ditulis pada carrier usage yang dipasangkan di bawah.
    if (transferIdFromReceipt(receipt)) {
      counts.transferMirrorsSkipped += 1;
      return receipt;
    }
    counts.receipts += 1;
    const normalized: MaterialReceipt = { ...receipt, shift: receipt.shift ?? BACKFILL_SHIFT };
    return { ...normalized, ledger: buildReceiptLedger(normalized, actorEmail, occurredAtFor(receipt.date)) };
  });

  const afterReceipts = buildLedgerFromTransactions({
    materials: appState.master.materials,
    receipts,
    usages: [],
    rejectLogs: [],
    stockAdjustments: []
  });

  const usages = rawUsages.map(usage => {
    if (usage.ledger || !isBeforeCutoff(usage.date, cutoffDate)) return usage;
    const normalized: MaterialUsage = { ...usage, shift: usage.shift ?? BACKFILL_SHIFT };
    const transferId = transferIdFromUsage(usage);
    const mirror = transferId ? mirrorReceipts.get(transferId) : undefined;

    if (mirror && mirror.location !== usage.sourceLocation) {
      // Sprint 3 sudah menulis TRANSFER saat transaksi masih baru. Untuk data
      // historis kita rekonstruksi movement yang sama supaya tidak double-count.
      counts.transfers += 1;
      const movement: StockMovement = {
        ...buildTransferMovement(
          usage.materialId,
          usage.sourceLocation,
          mirror.location,
          usage.usageQty,
          transferId!,
          actorEmail,
          occurredAtFor(usage.date),
          afterReceipts
        ),
        shift: normalized.shift
      };
      return { ...normalized, ledger: { movement } };
    }

    if (mirror) {
      counts.transferMirrorsSkipped += 1;
      return normalized;
    }

    counts.usages += 1;
    return {
      ...normalized,
      ledger: {
        movement: buildUsageMovement(normalized, actorEmail, occurredAtFor(usage.date), afterReceipts)
      }
    };
  });

  const stockAdjustments = (appState.transactions.stockAdjustments || []).map(adj => {
    if (adj.ledger || !isBeforeCutoff(adj.date, cutoffDate)) return adj;
    counts.adjustments += 1;
    const normalized: MaterialStockAdjustment = {
      ...adj,
      timestamp: adj.timestamp || occurredAtFor(adj.date)
    };
    return {
      ...normalized,
      ledger: { movements: buildAdjustmentMovements(normalized, actorEmail) }
    };
  });

  counts.rejectLogsSkipped = (appState.transactions.rejectLogs || []).filter(
    log => !log.ledger && isBeforeCutoff(log.date, cutoffDate)
  ).length;

  return {
    state: buildLedgerFromTransactions({
      materials: appState.master.materials,
      receipts,
      usages,
      rejectLogs: appState.transactions.rejectLogs || [],
      stockAdjustments
    }),
    receipts,
    usages,
    stockAdjustments,
    counts
  };
}

/** Kunci bulan untuk sub-collection `movements/{YYYYMM}/{movementId}`. */
export function movementMonthKey(occurredAt: string): string {
  return normalizeDate(occurredAt).slice(0, 7).replace('-', '');
}

export function collectMovementsForMonth(
  state: StockLedgerState,
  monthKey: string
): StockMovement[] {
  return state.movements.filter(movement => movementMonthKey(movement.occurredAt) === monthKey);
}
