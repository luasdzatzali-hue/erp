import type { AppState, WipProductionBatch } from '../../../types';
import { usePemakaianBatchActions } from '../../../hooks/usePemakaianBatchActions';
import { usePemakaianQr } from '../../../hooks/usePemakaianQr';
import { usePemakaianSelection } from '../../../hooks/usePemakaianSelection';

export interface UsePemakaianWorkflowParams {
  state: AppState;
  showToast: (msg: string, isError?: boolean) => void;
  onStartWipBatch: (
    batchData: Omit<WipProductionBatch, 'id' | 'batchCode' | 'status' | 'startedAt'>
  ) => void;
}

export const usePemakaianWorkflow = ({
  state,
  showToast,
  onStartWipBatch
}: UsePemakaianWorkflowParams) => {
  const selection = usePemakaianSelection({ state });
  const batchActions = usePemakaianBatchActions({
    state,
    selection,
    onStartWipBatch,
    showToast
  });
  const qr = usePemakaianQr({ state, selection, batchActions, showToast });

  return {
    ...selection,
    ...batchActions,
    ...qr
  };
};
