import { useCallback } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import {
  AppState,
  MaterialRejectLog,
  ShiftNumber
} from '../types';
import { toTransactionDocFromRejectLog, WorkspaceTransactionDoc } from '../services/transactionService';
import { StockLedgerState } from '../utils/stockLedger';
import { withRejectMovement } from '../utils/stockMutationPayloads';

interface Params {
  setState: Dispatch<SetStateAction<AppState>>;
  dispatchAppendTx: (txDoc: WorkspaceTransactionDoc) => void;
  getActiveActorEmail: () => string;
  projectLedger: () => StockLedgerState;
  syncShiftOeeSnapshot?: (options?: { dateStr?: string; shift?: ShiftNumber; lineId?: string }) => void;
  showToast: (msg: string, isError?: boolean) => void;
}

/** Reject stasiun: qty sudah termasuk usageQty, kecuali reject mandiri eksplisit. */
export function useMaterialRejectRecorder({
  setState,
  dispatchAppendTx,
  getActiveActorEmail,
  projectLedger,
  syncShiftOeeSnapshot,
  showToast
}: Params) {
  return useCallback(
    (log: MaterialRejectLog) => {
      const actorEmail = getActiveActorEmail();
      const { log: enriched, movement } = withRejectMovement(log, actorEmail, projectLedger());
      dispatchAppendTx(toTransactionDocFromRejectLog(enriched, actorEmail));
      setState(prev => ({
        ...prev,
        transactions: {
          ...prev.transactions,
          rejectLogs: [enriched, ...(prev.transactions.rejectLogs || [])]
        }
      }));
      setTimeout(() => {
        syncShiftOeeSnapshot?.({
          dateStr: enriched.date || enriched.timestamp.slice(0, 10),
          shift: enriched.shift,
          lineId: enriched.lineId
        });
      }, 80);
      showToast(
        movement
          ? `Reject mandiri ${enriched.materialName} (${enriched.rejectQtyKg.toFixed(2)} kg) dicatat & stok ${enriched.sourceLocation} dipotong sekali.`
          : `Reject ${enriched.materialName} (${enriched.rejectQtyKg.toFixed(2)} kg) dicatat. Qty sudah termasuk usageQty, stok tidak dipotong dua kali.`
      );
    },
    [dispatchAppendTx, getActiveActorEmail, projectLedger, setState, showToast, syncShiftOeeSnapshot]
  );
}
