import type { useErp } from '../../../context/ErpContext';
import type { AppState } from '../../../types';
import { MaterialQrLabelModal } from '../../MaterialQrLabelModal';
import { MaterialQrScannerModal } from '../../MaterialQrScannerModal';
import { MaterialRejectDrawer } from '../../MaterialRejectDrawer';
import { WipBatchPauseModal } from '../../WipBatchPauseModal';
import type { usePemakaianWorkflow } from './usePemakaianWorkflow';

type Workflow = ReturnType<typeof usePemakaianWorkflow>;
type SubmitReject = ReturnType<typeof useErp>['handleRecordMaterialReject'];

interface PemakaianModalsProps {
  state: AppState;
  wf: Workflow;
  onPauseWipBatch: (batchId: string, reason: string, category?: string) => void;
  onSubmitReject: SubmitReject;
}

export function PemakaianModals({
  state,
  wf,
  onPauseWipBatch,
  onSubmitReject
}: PemakaianModalsProps) {
  const pauseMachineLabel = wf.pauseModalBatch?.targetMachineId
    ? (() => {
        const m = state.master.machines.find(x => x.id === wf.pauseModalBatch?.targetMachineId);
        return m ? `${m.code} - ${m.name}` : wf.pauseModalBatch?.targetMachineName;
      })()
    : wf.pauseModalBatch?.targetMachineName;

  return (
    <>
      <MaterialQrScannerModal
        isOpen={wf.isQrScannerOpen}
        onClose={() => wf.setIsQrScannerOpen(false)}
        materials={state.master.materials}
        title={
          wf.wipId
            ? `Scan QR Bahan Baku (${wf.selectedWipObj?.code || 'WIP'})`
            : 'Scan QR Bahan Baku Produksi'
        }
        subtitle={
          wf.wipId
            ? 'Pindai QR pada kemasan bahan baku untuk memverifikasi kesesuaian resep WIP & lokasi FIFO.'
            : 'Pindai QR bahan baku untuk mengidentifikasi material dan mencari formula WIP terkait.'
        }
        allowContinuous={Boolean(wf.wipId)}
        lastFeedback={wf.qrScanFeedback}
        onScanMatched={wf.handleQrScanMatched}
        onOpenLabelGenerator={() => {
          wf.setIsQrScannerOpen(false);
          wf.setIsQrLabelOpen(true);
        }}
      />

      <MaterialQrLabelModal
        isOpen={wf.isQrLabelOpen}
        onClose={() => wf.setIsQrLabelOpen(false)}
        materials={state.master.materials}
        initialMaterialId={wf.configuredMaterials[0]?.materialId}
      />

      <WipBatchPauseModal
        isOpen={Boolean(wf.pauseModalBatch)}
        batch={wf.pauseModalBatch}
        machineLabel={pauseMachineLabel}
        currentTime={wf.currentTime}
        actorName={
          state.currentAdminUser?.displayName ||
          state.currentSession?.name ||
          wf.pauseModalBatch?.operatorName ||
          'Operator'
        }
        onClose={() => wf.setPauseModalBatch(null)}
        onConfirmPause={(bId, reason, category) => {
          onPauseWipBatch(bId, reason, category);
          wf.setPauseModalBatch(null);
        }}
      />

      <MaterialRejectDrawer
        open={wf.isRejectDrawerOpen}
        onOpenChange={wf.setIsRejectDrawerOpen}
        state={state}
        stationType="CENTRAL_KITCHEN"
        shift={wf.currentLiveShift.shift}
        dateStr={new Date().toISOString().slice(0, 10)}
        machineId={wf.selectedMachineId || undefined}
        machineName={wf.selectedMachObj?.name}
        skuId={wf.skuId || undefined}
        skuName={wf.selectedSkuObj?.name}
        skuCode={wf.selectedSkuObj?.code}
        wipId={wf.wipId || undefined}
        wipName={wf.selectedWipObj?.name}
        recipeId={wf.selectedRecipeId || undefined}
        onSubmitReject={onSubmitReject}
      />
    </>
  );
}
