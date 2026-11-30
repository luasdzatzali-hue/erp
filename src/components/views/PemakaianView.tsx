import React from 'react';
import { AppState, WipProductionBatch } from '../../types';
import { useErp } from '../../context/ErpContext';
import { WipGanttChart } from '../WipGanttChart';
import { PemakaianTelemetryStrip } from './pemakaian/PemakaianTelemetryStrip';
import { PemakaianFormSection } from './pemakaian/PemakaianFormSection';
import { BomVariancePreviewTable } from './pemakaian/BomVariancePreviewTable';
import { WipConsumptionPanel } from './pemakaian/WipConsumptionPanel';
import { PemakaianHistoryList } from './pemakaian/PemakaianHistoryList';
import { PemakaianModals } from './pemakaian/PemakaianModals';
import { PemakaianTabs } from './pemakaian/PemakaianTabs';
import type { PemakaianTab } from './pemakaian/PemakaianTabs';
import { usePemakaianWorkflow } from './pemakaian/usePemakaianWorkflow';

type SubmitReject = ReturnType<typeof useErp>['handleRecordMaterialReject'];

interface PemakaianViewProps {
  state?: AppState;
  onSubmitReject?: SubmitReject;
  onStartWipBatch?: (batchData: Omit<WipProductionBatch, 'id' | 'batchCode' | 'status' | 'startedAt'>) => void;
  onPauseWipBatch?: (batchId: string, reason: string, category?: string) => void;
  onResumeWipBatch?: (batchId: string) => void;
  onCompleteWipBatch?: (batchId: string) => void;
  onCancelWipBatch?: (batchId: string) => void;
  onSwitchTab?: (tab: AppState['currentTab']) => void;
  onOpenStationMonitor?: (station: { type: 'line' | 'ck'; id: string }) => void;
  showToast?: (msg: string, isError?: boolean) => void;
}

export const PemakaianView: React.FC<PemakaianViewProps> = props => {
  const erp = useErp();
  const state = props.state ?? erp.state;
  const onSubmitReject = props.onSubmitReject ?? erp.handleRecordMaterialReject;
  const onStartWipBatch = props.onStartWipBatch ?? erp.handleStartWipBatch;
  const onPauseWipBatch = props.onPauseWipBatch ?? erp.handlePauseWipBatch;
  const onResumeWipBatch = props.onResumeWipBatch ?? erp.handleResumeWipBatch;
  const onCompleteWipBatch = props.onCompleteWipBatch ?? erp.handleCompleteWipBatch;
  const onCancelWipBatch = props.onCancelWipBatch ?? erp.handleCancelWipBatch;
  const onSwitchTab = props.onSwitchTab ?? erp.handleSwitchTab;
  const onOpenStationMonitor = props.onOpenStationMonitor ?? erp.handleOpenStationMonitor;
  const showToast = props.showToast ?? erp.showToast;

  const wf = usePemakaianWorkflow({ state, showToast, onStartWipBatch });

  return (
    <div className="max-w-[1440px] mx-auto space-y-4">
      <PemakaianTelemetryStrip
        state={state}
        currentTime={wf.currentTime}
        currentLiveShift={wf.currentLiveShift}
        allActiveBatches={wf.allActiveBatches}
        runningBatchesCount={wf.runningBatchesCount}
        pausedBatchesCount={wf.pausedBatchesCount}
        activeBatchTotalKg={wf.activeBatchTotalKg}
        operationalMachinesCount={wf.operationalMachinesCount}
        busyMachineIds={wf.busyMachineIds}
        currentShiftStats={wf.currentShiftStats}
        onSwitchTab={onSwitchTab}
        onOpenStationMonitor={onOpenStationMonitor}
      />

      <WipConsumptionPanel
        section="active-pipeline"
        currentTime={wf.currentTime}
        searchTerm={wf.searchTerm}
        setSearchTerm={wf.setSearchTerm}
        filterShift={wf.filterShift}
        setFilterShift={wf.setFilterShift}
        onOpenPauseModal={b => wf.setPauseModalBatch(b)}
        onResumeWipBatch={onResumeWipBatch}
        onCompleteWipBatch={onCompleteWipBatch}
        onOpenStationMonitor={onOpenStationMonitor}
      />

      <PemakaianTabs
        activeTab={wf.activeTab as PemakaianTab}
        onChange={tab => wf.setActiveTab(tab)}
        batchCount={wf.wipBatchesList.length}
        showInlineGantt={wf.showInlineGantt}
        onToggleInlineGantt={() => wf.setShowInlineGantt(v => !v)}
      />

      {wf.activeTab === 'gantt-schedule' && (
        <WipGanttChart
          state={state}
          currentTime={wf.currentTime}
          compact={false}
          onPauseWipBatch={b => wf.setPauseModalBatch(b)}
          onResumeWipBatch={onResumeWipBatch}
          onCompleteWipBatch={onCompleteWipBatch}
          onCancelWipBatch={onCancelWipBatch}
          onQuickSelectLane={wf.handleQuickSelectFromGantt}
        />
      )}

      {wf.activeTab === 'batch-order' && (
        <div className="space-y-4">
          {wf.showInlineGantt && (
            <WipGanttChart
              state={state}
              currentTime={wf.currentTime}
              compact={true}
              onExpandFullView={() => wf.setActiveTab('gantt-schedule')}
              onPauseWipBatch={b => wf.setPauseModalBatch(b)}
              onResumeWipBatch={onResumeWipBatch}
              onCompleteWipBatch={onCompleteWipBatch}
              onCancelWipBatch={onCancelWipBatch}
              onQuickSelectLane={wf.handleQuickSelectFromGantt}
            />
          )}

          <PemakaianFormSection
            skuId={wf.skuId}
            setSkuId={wf.setSkuId}
            wipId={wf.wipId}
            setWipId={wf.setWipId}
            selectedRecipeId={wf.selectedRecipeId}
            setSelectedRecipeId={wf.setSelectedRecipeId}
            selectedMachineId={wf.selectedMachineId}
            setSelectedMachineId={wf.setSelectedMachineId}
            selectedTargetTankId={wf.selectedTargetTankId}
            setSelectedTargetTankId={wf.setSelectedTargetTankId}
            operatorName={wf.operatorName}
            setOperatorName={wf.setOperatorName}
            notes={wf.notes}
            setNotes={wf.setNotes}
            batchDurationMinutes={wf.batchDurationMinutes}
            setBatchDurationMinutes={wf.setBatchDurationMinutes}
            availableWips={wf.availableWips}
            selectedWipObj={wf.selectedWipObj}
            availableRecipesForWip={wf.availableRecipesForWip}
            activeRecipeObj={wf.activeRecipeObj}
            configuredMaterials={wf.configuredMaterials}
            stockBalances={wf.stockBalances}
            isBatchOrderFormOpen={wf.isBatchOrderFormOpen}
            setIsBatchOrderFormOpen={wf.setIsBatchOrderFormOpen}
            suggestedWipsFromScan={wf.suggestedWipsFromScan}
            setSuggestedWipsFromScan={wf.setSuggestedWipsFromScan}
            pendingAutoVerifyRef={wf.pendingAutoVerifyRef}
            currentTime={wf.currentTime}
            currentLiveShift={wf.currentLiveShift}
            onOpenQrScanner={() => wf.setIsQrScannerOpen(true)}
            onOpenQrLabel={() => wf.setIsQrLabelOpen(true)}
            onOpenRejectDrawer={() => wf.setIsRejectDrawerOpen(true)}
            onOpenPauseModal={b => wf.setPauseModalBatch(b)}
            onStartBatchConfirmed={wf.handleStartBatchConfirmed}
            onResumeWipBatch={onResumeWipBatch}
            onCompleteWipBatch={onCompleteWipBatch}
            onCancelWipBatch={onCancelWipBatch}
          >
            <BomVariancePreviewTable
              selectedWipObj={wf.selectedWipObj}
              activeRecipeObj={wf.activeRecipeObj}
              configuredMaterials={wf.configuredMaterials}
              stockBalances={wf.stockBalances}
              verifiedMaterialsMap={wf.verifiedMaterialsMap}
              expandedPalletMatId={wf.expandedPalletMatId}
              setExpandedPalletMatId={wf.setExpandedPalletMatId}
              onOpenQrScanner={() => wf.setIsQrScannerOpen(true)}
              onLocationChange={wf.handleLocationChange}
              onUpdateMaterialRow={wf.handleUpdateMaterialRow}
              onAdjustPalletBags={wf.handleAdjustPalletBags}
              onResetFifo={wf.handleResetFifo}
            />
          </PemakaianFormSection>
        </div>
      )}

      {wf.activeTab === 'batch-history' && (
        <WipConsumptionPanel
          section="batch-history"
          currentTime={wf.currentTime}
          searchTerm={wf.searchTerm}
          setSearchTerm={wf.setSearchTerm}
          filterShift={wf.filterShift}
          setFilterShift={wf.setFilterShift}
          onOpenPauseModal={b => wf.setPauseModalBatch(b)}
          onResumeWipBatch={onResumeWipBatch}
          onCompleteWipBatch={onCompleteWipBatch}
          onOpenStationMonitor={onOpenStationMonitor}
        />
      )}

      {(wf.activeTab === 'material-history' || wf.activeTab === 'shift-activity') && (
        <PemakaianHistoryList
          mode={wf.activeTab}
          searchTerm={wf.searchTerm}
          setSearchTerm={wf.setSearchTerm}
          filterShift={wf.filterShift}
          setFilterShift={wf.setFilterShift}
          currentTime={wf.currentTime}
          currentLiveShift={wf.currentLiveShift}
          shiftStats={wf.shiftStats}
          onOpenRejectDrawer={() => wf.setIsRejectDrawerOpen(true)}
        />
      )}

      <PemakaianModals
        state={state}
        wf={wf}
        onPauseWipBatch={onPauseWipBatch}
        onSubmitReject={onSubmitReject}
      />
    </div>
  );
};
