import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CloudOff,
  Cylinder,
  Factory,
  History,
  Layers,
  PackageX,
  PauseCircle,
  Play,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Truck,
  WifiOff,
  Wrench
} from 'lucide-react';
import { useErp } from '../../../context/ErpContext';
import { WipTank } from '../../../types';
import { isSkuActiveForFloor } from '../../../utils/roleAccess';
import { PenerimaanView } from '../PenerimaanView';
import { MinimalTankNode } from '../../scada/MinimalTankNode';
import { TankControlDrawer } from '../../scada/TankControlDrawer';
import { MaterialRejectDrawer } from '../../MaterialRejectDrawer';
import { MaterialQrScannerModal } from '../../MaterialQrScannerModal';
import { MaterialQrLabelModal } from '../../MaterialQrLabelModal';
import { WipBatchPauseModal } from '../../WipBatchPauseModal';
import { PemakaianFormSection } from '../pemakaian/PemakaianFormSection';
import { BomVariancePreviewTable } from '../pemakaian/BomVariancePreviewTable';
import { WipConsumptionPanel } from '../pemakaian/WipConsumptionPanel';
import { PemakaianHistoryList } from '../pemakaian/PemakaianHistoryList';
import { usePemakaianWorkflow } from '../pemakaian/usePemakaianWorkflow';
import { HandoverTankAuditSpoke } from './HandoverTankAuditSpoke';
import { OperatorSpokeWrapper } from './OperatorSpokeWrapper';

/**
 * Operator Hub-and-Spoke View
 * Antarmuka ergonomi sentuh ber-kontras tinggi (dark-mode SCADA) untuk operator lantai produksi.
 * Menampilkan Status Strip + 6 Tombol Aksi Utama (min-h >= 80px, gap-4) dan Spoke layar penuh terisolasi.
 */
export const OperatorHubView: React.FC = () => {
  const erp = useErp();
  const {
    state,
    showToast,
    activeOperatorSpoke,
    setActiveOperatorSpoke,
    offlineQueueStatus,
    isSyncingCloud,
    cloudQuotaStatus,
    handleSyncOfflineQueueNow,
    liveOeeSummary,
    liveOeeByLineId
  } = erp;
  const isCloudQuotaExceeded = cloudQuotaStatus.isQuotaExceeded;

  const wf = usePemakaianWorkflow({
    state,
    showToast,
    onStartWipBatch: erp.handleStartWipBatch
  });

  // Active production lines
  const productionLines = useMemo(() => {
    const lines = state.master.productionLines || [];
    const active = lines.filter(l => l.isActive !== false);
    return active.length > 0 ? active : lines;
  }, [state.master.productionLines]);

  const activeRuns = useMemo(() => {
    const runs = state.activeSkuRuns || [];
    if (runs.length > 0) return runs;
    return state.activeSkuRun ? [state.activeSkuRun] : [];
  }, [state.activeSkuRuns, state.activeSkuRun]);

  const [selectedLineId, setSelectedLineId] = useState<string>(() => {
    const runningRun = activeRuns.find(r => r.isRunning);
    if (runningRun?.lineId) return runningRun.lineId;
    return productionLines[0]?.id || '';
  });

  useEffect(() => {
    if (!selectedLineId && productionLines.length > 0) {
      const runningRun = activeRuns.find(r => r.isRunning);
      setSelectedLineId(runningRun?.lineId || productionLines[0].id);
    } else if (
      selectedLineId &&
      productionLines.length > 0 &&
      !productionLines.some(l => l.id === selectedLineId)
    ) {
      setSelectedLineId(productionLines[0].id);
    }
  }, [selectedLineId, productionLines, activeRuns]);

  const selectedLine = useMemo(
    () => productionLines.find(l => l.id === selectedLineId) || productionLines[0] || null,
    [productionLines, selectedLineId]
  );

  const selectedLineRun = useMemo(() => {
    if (!selectedLine) return activeRuns.find(r => r.isRunning) || null;
    return (
      activeRuns.find(r => r.lineId === selectedLine.id && r.isRunning) ||
      activeRuns.find(r => r.lineId === selectedLine.id) ||
      null
    );
  }, [activeRuns, selectedLine]);

  const activeFloorSkus = useMemo(
    () => state.master.skus.filter(isSkuActiveForFloor),
    [state.master.skus]
  );

  // Spoke-local UI states
  const [selectedTankForDrawer, setSelectedTankForDrawer] = useState<WipTank | null>(null);
  const [isRejectDrawerOpen, setIsRejectDrawerOpen] = useState(false);
  const [downtimeFallbackSkuId, setDowntimeFallbackSkuId] = useState<string>(
    () => state.master.skus.find(isSkuActiveForFloor)?.id || state.master.skus[0]?.id || ''
  );

  // Sync shift filter strictly to current live shift when entering History Spoke
  const activeShiftStr = String(wf.currentLiveShift.shift) as '1' | '2' | '3';
  const [historyShiftFilter, setHistoryShiftFilter] = useState<'all' | '1' | '2' | '3'>(activeShiftStr);
  useEffect(() => {
    if (activeOperatorSpoke === 'shift-history') {
      setHistoryShiftFilter(activeShiftStr);
    }
  }, [activeOperatorSpoke, activeShiftStr]);

  // Keep drawer tank synced with live state updates
  const liveSelectedTank = useMemo(() => {
    if (!selectedTankForDrawer) return null;
    return state.master.tanks.find(t => t.id === selectedTankForDrawer.id) || selectedTankForDrawer;
  }, [selectedTankForDrawer, state.master.tanks]);

  // Shift Target vs Aktual metrics (scoped to selected line if available, else plant-wide)
  const lineShiftMetrics = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const activeShift = wf.currentLiveShift.shift;
    const oeeLine = selectedLine ? liveOeeByLineId[selectedLine.id] : undefined;

    const loggedCartonsTodayShift = (state.transactions.cartonProductions || [])
      .filter(c => {
        const dateMatch = c.timestamp.slice(0, 10) === todayStr;
        const shiftMatch = !c.shift || c.shift === activeShift;
        const lineMatch = !selectedLine || !c.lineId || c.lineId === selectedLine.id;
        return dateMatch && shiftMatch && lineMatch;
      })
      .reduce((sum, c) => sum + (c.cartonsProduced || 0), 0);

    const runProduced = selectedLineRun?.cartonsProducedTotal || 0;
    const actualCartons = Math.max(
      oeeLine?.totalOutputCartons || 0,
      loggedCartonsTodayShift,
      runProduced
    );

    const plannedFromRun = selectedLineRun?.plannedCartons || 0;
    const targetHourly =
      selectedLineRun?.targetPerHour ||
      (selectedLineRun?.skuId
        ? state.master.skus.find(s => s.id === selectedLineRun.skuId)?.targetHour || 0
        : 0);
    const targetCartons =
      plannedFromRun > 0
        ? plannedFromRun
        : targetHourly > 0
        ? Math.round(targetHourly * 8)
        : oeeLine?.totalOutputCartons || 0;

    const progressPct =
      targetCartons > 0 ? Math.min(150, Math.round((actualCartons / targetCartons) * 100)) : 0;

    return {
      actualCartons,
      targetCartons,
      progressPct,
      oeePct: oeeLine?.oeeScore ?? liveOeeSummary.oeeScore
    };
  }, [
    wf.currentLiveShift.shift,
    selectedLine,
    selectedLineRun,
    liveOeeByLineId,
    liveOeeSummary.oeeScore,
    state.transactions.cartonProductions,
    state.master.skus
  ]);

  // Operational summary counters for cards
  const lowTanksCount = useMemo(() => {
    return state.master.tanks.filter(t => {
      const threshold = t.minAlertKg ?? (t.capacityKg > 0 ? t.capacityKg * 0.2 : 0);
      return t.status !== 'CIP' && t.status !== 'CLEANING' && t.currentLevelKg <= threshold;
    }).length;
  }, [state.master.tanks]);

  const activeChangeoversCount = useMemo(
    () => state.master.machines.filter(m => Boolean(m.activeChangeover)).length,
    [state.master.machines]
  );

  const activeShiftRejectCount = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    return (state.transactions.rejectLogs || []).filter(
      r => r.date === todayStr && r.shift === wf.currentLiveShift.shift
    ).length;
  }, [state.transactions.rejectLogs, wf.currentLiveShift.shift]);

  const totalTankStockKg = useMemo(
    () =>
      state.master.tanks.reduce((sum, t) => sum + (Number(t.currentLevelKg) || 0), 0),
    [state.master.tanks]
  );

  // Direct Hub Trigger 1: Scan QR Material -> opens MaterialQrScannerModal and routes scan match into pemakaian-input spoke
  const handleTriggerHubQrScan = () => {
    erp.openQrScannerModal({
      title: 'Scan QR Bahan Baku Produksi',
      subtitle:
        'Pindai QR pada kemasan bahan baku untuk identifikasi cepat & otomatis membuka form takaran WIP.',
      allowContinuous: false,
      lastFeedback: wf.qrScanFeedback,
      onScanMatched: result => {
        wf.handleQrScanMatched(result);
        erp.closeQrScannerModal();
        setActiveOperatorSpoke('pemakaian-input');
      },
      onOpenLabelGenerator: () => {
        erp.closeQrScannerModal();
        erp.openQrLabelModal();
      }
    });
  };

  // Direct Hub Trigger 5: Input Reject Produksi
  const handleTriggerRejectInput = () => {
    setIsRejectDrawerOpen(true);
  };

  // Helper to launch Six Big Losses modal from Downtime/Changeover Spoke
  const handleOpenLineStopSbl = () => {
    const fallbackSku =
      state.master.skus.find(s => s.id === (selectedLineRun?.skuId || downtimeFallbackSkuId)) ||
      activeFloorSkus[0] ||
      state.master.skus[0];
    if (!fallbackSku) {
      showToast('Master SKU belum tersedia untuk pencatatan Line Stop.', true);
      return;
    }

    erp.openSixBigLossesModal({
      lineId: selectedLine?.id,
      lineName: selectedLine ? `${selectedLine.code} - ${selectedLine.name}` : undefined,
      skuId: fallbackSku.id,
      skuName: selectedLineRun?.skuName || fallbackSku.name,
      skuCode: selectedLineRun?.skuCode || fallbackSku.code,
      startedAt: selectedLineRun?.startedAt,
      cartonsProducedDuringRun: selectedLineRun?.cartonsProducedTotal || 0,
      onConfirmStop: stopData => {
        erp.handleStopSkuProduction(stopData);
        showToast(`Downtime SBL tercatat untuk ${stopData.lineName || stopData.skuName}`);
      }
    });
  };

  // Shared Reject Drawer & Local Workflow Modals
  const rejectDrawerNode = (
    <MaterialRejectDrawer
      open={isRejectDrawerOpen}
      onOpenChange={setIsRejectDrawerOpen}
      state={state}
      stationType={selectedLine ? 'LINE' : 'CENTRAL_KITCHEN'}
      shift={wf.currentLiveShift.shift}
      dateStr={new Date().toISOString().slice(0, 10)}
      lineId={selectedLine?.id}
      lineName={selectedLine ? `${selectedLine.code} - ${selectedLine.name}` : undefined}
      machineId={wf.selectedMachineId || undefined}
      machineName={wf.selectedMachObj?.name}
      skuId={selectedLineRun?.skuId || wf.skuId || undefined}
      skuName={selectedLineRun?.skuName || wf.selectedSkuObj?.name}
      skuCode={selectedLineRun?.skuCode || wf.selectedSkuObj?.code}
      wipId={wf.wipId || undefined}
      wipName={wf.selectedWipObj?.name}
      recipeId={wf.selectedRecipeId || undefined}
      onSubmitReject={erp.handleRecordMaterialReject}
    />
  );

  const localPemakaianModals = (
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
        machineLabel={
          wf.pauseModalBatch?.targetMachineId
            ? (() => {
                const m = state.master.machines.find(
                  x => x.id === wf.pauseModalBatch?.targetMachineId
                );
                return m ? `${m.code} - ${m.name}` : wf.pauseModalBatch?.targetMachineName;
              })()
            : wf.pauseModalBatch?.targetMachineName
        }
        currentTime={wf.currentTime}
        actorName={
          state.currentAdminUser?.displayName ||
          state.currentSession?.name ||
          wf.pauseModalBatch?.operatorName ||
          'Operator'
        }
        onClose={() => wf.setPauseModalBatch(null)}
        onConfirmPause={(bId, reason, category) => {
          erp.handlePauseWipBatch(bId, reason, category);
          wf.setPauseModalBatch(null);
        }}
      />
    </>
  );

  // ============================================================================
  // SPOKE 2: INPUT PEMAKAIAN BAHAN & BOM VARIANCE PREVIEW
  // ============================================================================
  if (activeOperatorSpoke === 'pemakaian-input') {
    return (
      <>
        <OperatorSpokeWrapper
          title="Input Pemakaian Bahan & Batch WIP"
          subtitle="Formulasi resep WIP, verifikasi scan QR Poka-Yoke, dan preview variance BOM real-time"
          badgeText={`Shift ${wf.currentLiveShift.shift}`}
          onBack={() => setActiveOperatorSpoke(null)}
          rightAction={
            <button
              type="button"
              onClick={() => wf.setIsQrScannerOpen(true)}
              className="min-h-[44px] px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap shrink-0"
            >
              <QrCode className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Scan QR</span>
            </button>
          }
        >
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
            onOpenRejectDrawer={() => setIsRejectDrawerOpen(true)}
            onOpenPauseModal={b => wf.setPauseModalBatch(b)}
            onStartBatchConfirmed={wf.handleStartBatchConfirmed}
            onResumeWipBatch={erp.handleResumeWipBatch}
            onCompleteWipBatch={erp.handleCompleteWipBatch}
            onCancelWipBatch={erp.handleCancelWipBatch}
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
        </OperatorSpokeWrapper>
        {localPemakaianModals}
        {rejectDrawerNode}
      </>
    );
  }

  // ============================================================================
  // SPOKE 3: MONITOR & BATCH TANGKI WIP
  // ============================================================================
  if (activeOperatorSpoke === 'wip-tanks') {
    const effectiveRole = erp.getEffectiveRoleForState(state);
    return (
      <>
        <OperatorSpokeWrapper
          title="Monitor & Batch Tangki WIP"
          subtitle="Pantau level tangki adonan/krim, transfer antar-tangki, dan selesaikan/jeda batch berjalan"
          badgeText={`${state.master.tanks.length} Tangki · ${wf.allActiveBatches.length} Batch Aktif`}
          onBack={() => setActiveOperatorSpoke(null)}
          rightAction={
            <button
              type="button"
              onClick={() => erp.openInterTankTransferModal()}
              className="min-h-[44px] px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap shrink-0"
            >
              <ArrowRightLeft className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Transfer Antar-Tangki</span>
            </button>
          }
        >
          {/* Visual Tank Telemetry Grid */}
          <section className="bg-surface border border-border-subtle rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-ink-primary flex items-center gap-2">
                  <Cylinder className="w-4 h-4 text-brand" />
                  <span>Status Tangki Holding &amp; Storage WIP</span>
                </h3>
                <p className="text-xs text-ink-secondary">
                  Ketuk kartu tangki untuk top-up level, status CIP, atau transfer isi tangki.
                </p>
              </div>
              <span className="font-mono text-xs text-ink-secondary tabular-nums shrink-0">
                {lowTanksCount > 0 ? `${lowTanksCount} Tangki Rendah` : 'Level Aman'}
              </span>
            </div>

            {state.master.tanks.length === 0 ? (
              <div className="p-6 text-center rounded-xl bg-canvas border border-border-subtle text-xs text-ink-secondary">
                Belum ada tangki WIP terdaftar di Master Tangki.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {state.master.tanks.map(tank => {
                  const linkedWip = state.master.wips.find(w => w.id === tank.assignedWipId);
                  return (
                    <div
                      key={tank.id}
                      onClick={() => setSelectedTankForDrawer(tank)}
                      className="cursor-pointer rounded-xl transition active:scale-[0.99]"
                    >
                      <MinimalTankNode
                        tank={tank}
                        wip={linkedWip}
                        isSelected={liveSelectedTank?.id === tank.id}
                        onOpenSettings={t => setSelectedTankForDrawer(t)}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Active WIP Consumption & Batch Pipeline */}
          <WipConsumptionPanel
            section="active-pipeline"
            currentTime={wf.currentTime}
            searchTerm={wf.searchTerm}
            setSearchTerm={wf.setSearchTerm}
            filterShift={wf.filterShift}
            setFilterShift={wf.setFilterShift}
            onOpenPauseModal={b => wf.setPauseModalBatch(b)}
            onResumeWipBatch={erp.handleResumeWipBatch}
            onCompleteWipBatch={erp.handleCompleteWipBatch}
            onOpenStationMonitor={erp.handleOpenStationMonitor}
          />
        </OperatorSpokeWrapper>

        <TankControlDrawer
          open={Boolean(liveSelectedTank)}
          onOpenChange={open => {
            if (!open) setSelectedTankForDrawer(null);
          }}
          tank={liveSelectedTank}
          state={state}
          isAdmin={effectiveRole.isAdmin}
          isManagement={effectiveRole.isManagement}
          onUpdateTankItem={erp.handleUpdateTankItem}
          onTopUpTank={erp.handleTopUpTank}
          onTransferTanks={erp.handleTransferBetweenTanks}
          showToast={showToast}
        />
        {localPemakaianModals}
        {rejectDrawerNode}
      </>
    );
  }

  // ============================================================================
  // SPOKE 4: CATAT DOWNTIME / CHANGEOVER (OEE & SBL LAUNCHER)
  // ============================================================================
  if (activeOperatorSpoke === 'downtime-changeover') {
    const runningBatches = wf.allActiveBatches.filter(b => b.status === 'SEDANG_PRODUKSI');
    const pausedBatches = wf.allActiveBatches.filter(b => b.status === 'DIJEDA');

    return (
      <>
        <OperatorSpokeWrapper
          title="Catat Downtime & Changeover"
          subtitle="Pencatatan cepat Six Big Losses (SBL), changeover mesin CK, dan jeda batch WIP"
          badgeText={selectedLine ? `${selectedLine.code}` : 'Semua Lini'}
          onBack={() => setActiveOperatorSpoke(null)}
        >
          {/* Section A: Line Stop / Six Big Losses (SBL) */}
          <section className="bg-surface border border-border-subtle rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-ink-primary flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-ink-rose" />
                  <span>Catat Line Stop / Six Big Losses (OEE)</span>
                </h3>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Pilih lini dan SKU terkait untuk mencatat breakdown mesin, setup, atau minor stop.
                </p>
              </div>
              {!selectedLineRun && activeFloorSkus.length > 0 && (
                <select
                  value={downtimeFallbackSkuId}
                  onChange={e => setDowntimeFallbackSkuId(e.target.value)}
                  aria-label="Pilih SKU untuk Downtime Line"
                  className="min-h-[44px] px-3 rounded-xl bg-canvas border border-border-strong text-xs font-semibold text-ink-primary"
                >
                  {activeFloorSkus.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.code ? `[${s.code}] ` : ''}
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <button
              type="button"
              onClick={handleOpenLineStopSbl}
              className="w-full min-h-[84px] px-5 py-4 rounded-xl bg-tint-rose hover:bg-rose-600/25 border border-tint-rose-border text-left flex items-center justify-between gap-4 transition active:scale-[0.99]"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-ink-rose shrink-0">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm sm:text-base font-extrabold text-ink-primary truncate">
                    Buka Form Six Big Losses (Line Stop)
                  </div>
                  <div className="text-xs text-ink-secondary truncate mt-0.5">
                    {selectedLine ? `${selectedLine.code} (${selectedLine.name})` : 'Lini Aktif'} ·{' '}
                    {selectedLineRun ? selectedLineRun.skuName : 'Pilih SKU dari master'}
                  </div>
                </div>
              </div>
              <span className="px-3 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold whitespace-nowrap shrink-0">
                Catat Stop
              </span>
            </button>
          </section>

          {/* Section B: Machine Changeover (CK & Prep) */}
          <section className="bg-surface border border-border-subtle rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-ink-primary flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-ink-amber" />
                  <span>Changeover &amp; Sanitasi Mesin</span>
                </h3>
                <p className="text-xs text-ink-secondary mt-0.5">
                  Ketuk mesin untuk memulai, menyelesaikan, atau membatalkan changeover.
                </p>
              </div>
              <button
                type="button"
                onClick={() => erp.openMachineChangeoverHistoryModal(null)}
                className="min-h-[40px] px-3 rounded-lg bg-elevated hover:bg-canvas border border-border-subtle text-xs font-semibold text-ink-primary whitespace-nowrap shrink-0"
              >
                Riwayat Changeover
              </button>
            </div>

            {state.master.machines.length === 0 ? (
              <div className="p-5 text-center rounded-xl bg-canvas border border-border-subtle text-xs text-ink-secondary">
                Belum ada mesin terdaftar di Master Mesin.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {state.master.machines.map(machine => {
                  const isChanging = Boolean(machine.activeChangeover);
                  return (
                    <button
                      key={machine.id}
                      type="button"
                      onClick={() => erp.openMachineChangeoverModal(machine)}
                      className={`min-h-[84px] p-4 rounded-xl border text-left flex flex-col justify-between gap-2 transition active:scale-[0.98] ${
                        isChanging
                          ? 'bg-tint-amber border-tint-amber-border'
                          : 'bg-canvas hover:bg-elevated border-border-subtle hover:border-amber-500/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="font-mono text-xs font-bold text-brand">
                          {machine.code}
                        </span>
                        <span
                          className={`text-[11px] font-bold ${
                            isChanging ? 'text-ink-amber' : 'text-ink-emerald'
                          }`}
                        >
                          {isChanging ? 'CHANGEOVER AKTIF' : machine.status}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-ink-primary truncate w-full">
                        {machine.name}
                      </div>
                      <div className="text-[11px] text-ink-secondary truncate w-full">
                        {isChanging && machine.activeChangeover
                          ? `Target: ${machine.activeChangeover.toWipName}`
                          : 'Ketuk untuk mulai / cek changeover'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Section C: Active / Paused WIP Batches Quick Pause / Resume */}
          <section className="bg-surface border border-border-subtle rounded-2xl p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-ink-primary flex items-center gap-2">
                <PauseCircle className="w-4 h-4 text-brand" />
                <span>Jeda / Lanjutkan Batch WIP Berjalan</span>
              </h3>
              <p className="text-xs text-ink-secondary mt-0.5">
                Hentikan sementara batch mixing atau lanjutkan batch yang sedang dijeda.
              </p>
            </div>

            {runningBatches.length === 0 && pausedBatches.length === 0 ? (
              <div className="p-5 text-center rounded-xl bg-canvas border border-border-subtle text-xs text-ink-secondary">
                Tidak ada batch WIP yang sedang berjalan atau dijeda saat ini.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {runningBatches.map(batch => (
                  <div
                    key={batch.id}
                    className="p-4 rounded-xl bg-canvas border border-border-subtle flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-brand truncate">
                        {batch.batchCode} · {batch.targetMachineName || 'Mesin CK'}
                      </div>
                      <div className="text-sm font-bold text-ink-primary truncate mt-0.5">
                        {batch.wipName}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        erp.openWipBatchPauseModal({
                          batch,
                          machineLabel: batch.targetMachineName,
                          onConfirmPause: (bId, reason, category) =>
                            erp.handlePauseWipBatch(bId, reason, category)
                        })
                      }
                      className="min-h-[48px] px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap shrink-0"
                    >
                      <PauseCircle className="w-4 h-4 shrink-0" />
                      <span>Jeda Batch</span>
                    </button>
                  </div>
                ))}

                {pausedBatches.map(batch => (
                  <div
                    key={batch.id}
                    className="p-4 rounded-xl bg-tint-amber border border-tint-amber-border flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-ink-amber truncate">
                        DIJEDA · {batch.batchCode}
                      </div>
                      <div className="text-sm font-bold text-ink-primary truncate mt-0.5">
                        {batch.wipName}
                      </div>
                      {batch.pauseReason && (
                        <div className="text-[11px] text-ink-secondary truncate">
                          {batch.pauseReason}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => erp.handleResumeWipBatch(batch.id)}
                      className="min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap shrink-0"
                    >
                      <Play className="w-4 h-4 shrink-0" />
                      <span>Lanjutkan</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </OperatorSpokeWrapper>
        {localPemakaianModals}
        {rejectDrawerNode}
      </>
    );
  }

  // ============================================================================
  // SPOKE 8: TERIMA MATERIAL (EXPRESS INBOUND)
  // ============================================================================
  if (activeOperatorSpoke === 'express-inbound') {
    return (
      <OperatorSpokeWrapper
        title="Terima Material (Inbound)"
        subtitle="Penerimaan kilat material kedatangan dan slip permintaan per line produksi"
        badgeText={selectedLine ? `${selectedLine.code}` : 'Semua Area'}
        onBack={() => setActiveOperatorSpoke(null)}
      >
        <PenerimaanView
          state={state}
          onReceiveMaterial={erp.handleReceiveMaterial}
          onOpenStockAdjustment={erp.handleOpenStockAdjustment}
          showToast={showToast}
        />
      </OperatorSpokeWrapper>
    );
  }

  // ============================================================================
  // SPOKE 7: HANDOVER SHIFT & AUDIT FISIK TANGKI WIP
  // ============================================================================
  if (activeOperatorSpoke === 'handover-tank-audit') {
    return (
      <HandoverTankAuditSpoke
        selectedLine={selectedLine}
        onBack={() => setActiveOperatorSpoke(null)}
      />
    );
  }

  // ============================================================================
  // SPOKE 6: RIWAYAT INPUT SHIFT INI (TERFILTER SHIFT AKTIF)
  // ============================================================================
  if (activeOperatorSpoke === 'shift-history') {
    return (
      <>
        <OperatorSpokeWrapper
          title={`Riwayat Input Shift ${wf.currentLiveShift.shift}`}
          subtitle={`Transaksi pemakaian bahan & aktivitas shift aktif (${wf.currentLiveShift.timeRange})`}
          badgeText={`${wf.currentShiftStats.count} Input · ${wf.currentShiftStats.totalKg.toFixed(1)} kg`}
          onBack={() => setActiveOperatorSpoke(null)}
        >
          <div className="bg-surface border border-border-subtle rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-ink-primary font-semibold">
              <Clock className="w-4 h-4 text-ink-emerald shrink-0" />
              <span>
                Filter Aktif: Shift {wf.currentLiveShift.shift} ({wf.currentLiveShift.timeRange})
              </span>
            </div>
            <span className="font-mono text-ink-secondary tabular-nums">
              {wf.currentShiftStats.batchesCount} Batch WIP ·{' '}
              {wf.currentShiftStats.totalKg.toFixed(2)} kg Pemakaian
            </span>
          </div>

          <PemakaianHistoryList
            mode="material-history"
            searchTerm={wf.searchTerm}
            setSearchTerm={wf.setSearchTerm}
            filterShift={historyShiftFilter}
            setFilterShift={() => setHistoryShiftFilter(activeShiftStr)}
            currentTime={wf.currentTime}
            currentLiveShift={wf.currentLiveShift}
            shiftStats={wf.shiftStats}
            onOpenRejectDrawer={() => setIsRejectDrawerOpen(true)}
          />
        </OperatorSpokeWrapper>
        {rejectDrawerNode}
      </>
    );
  }

  // ============================================================================
  // HUB UTAMA OPERATOR (STATUS STRIP + 6 TOMBOL AKSI GRID BESAR)
  // ============================================================================
  return (
    <>
      <div className="max-w-[1200px] mx-auto space-y-5 pb-8">
        {/* TOP OPERATOR STATUS STRIP */}
        <section
          aria-label="Status Produksi Shift Berjalan"
          className="bg-surface border border-border-subtle rounded-2xl p-4 sm:p-5 shadow-sm space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {/* 1. Shift Aktif */}
            <div className="p-3.5 rounded-xl bg-canvas border border-border-subtle flex flex-col justify-between gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
                Shift Aktif
              </span>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xl font-extrabold text-ink-emerald font-mono tabular-nums">
                  SHIFT {wf.currentLiveShift.shift}
                </span>
                <span className="text-xs font-mono text-ink-secondary tabular-nums">
                  {wf.currentLiveShift.timeRange}
                </span>
              </div>
              <div className="text-xs text-ink-secondary truncate">
                {state.currentSession?.name || state.currentAdminUser?.displayName || 'Operator Lini'}
              </div>
            </div>

            {/* 2. Line Terpilih (Interactive Touch Selector) */}
            <div className="p-3.5 rounded-xl bg-canvas border border-border-subtle flex flex-col justify-between gap-1.5">
              <label
                htmlFor="operator-hub-line-select"
                className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary flex items-center gap-1.5"
              >
                <Factory className="w-3.5 h-3.5 text-brand" />
                <span>Line Terpilih</span>
              </label>
              {productionLines.length > 0 ? (
                <select
                  id="operator-hub-line-select"
                  value={selectedLine?.id || ''}
                  onChange={e => setSelectedLineId(e.target.value)}
                  className="min-h-[40px] w-full px-2.5 rounded-lg bg-surface border border-border-strong text-sm font-bold text-ink-primary focus:outline-none focus:border-cyan-500"
                >
                  {productionLines.map(line => (
                    <option key={line.id} value={line.id}>
                      {line.code} — {line.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="text-sm font-bold text-ink-primary">Central Kitchen / Umum</div>
              )}
              <div className="text-xs text-ink-secondary truncate">
                {selectedLineRun?.isRunning
                  ? `Jalan: ${selectedLineRun.skuName}`
                  : selectedLineRun
                  ? `Status: ${selectedLineRun.completionStatus || 'Berhenti'}`
                  : 'Standby · Belum ada SKU aktif'}
              </div>
            </div>

            {/* 3. Status Koneksi / Offline Queue */}
            <div className="p-3.5 rounded-xl bg-canvas border border-border-subtle flex flex-col justify-between gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
                Koneksi &amp; Antrean
              </span>
              {!offlineQueueStatus.isOnline ? (
                <div className="flex items-center gap-2 text-ink-amber">
                  <WifiOff className="w-4 h-4 shrink-0" />
                  <span className="text-sm font-extrabold font-mono tabular-nums">
                    OFFLINE · {offlineQueueStatus.pendingCount} ANTREAN
                  </span>
                </div>
              ) : offlineQueueStatus.pendingCount > 0 ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold text-ink-amber font-mono tabular-nums flex items-center gap-1.5">
                    <CloudOff className="w-4 h-4 shrink-0" />
                    <span>{offlineQueueStatus.pendingCount} PENDING</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleSyncOfflineQueueNow()}
                    disabled={offlineQueueStatus.isFlushing || isSyncingCloud}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 transition active:scale-95"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${
                        offlineQueueStatus.isFlushing || isSyncingCloud ? 'animate-spin' : ''
                      }`}
                    />
                    <span>Sync Now</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-ink-emerald">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="text-sm font-extrabold font-mono">
                    {isCloudQuotaExceeded ? 'KUOTA LOKAL AMAN' : 'ONLINE SYNCED'}
                  </span>
                </div>
              )}
              <div className="text-xs text-ink-secondary truncate">
                {offlineQueueStatus.isOnline
                  ? 'Input tersimpan otomatis ke Cloud'
                  : 'Antrean FIFO lokal aktif · aman 24/7'}
              </div>
            </div>

            {/* 4. Target vs Aktual Shift Berjalan */}
            <div className="p-3.5 rounded-xl bg-canvas border border-border-subtle flex flex-col justify-between gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
                  Target vs Aktual
                </span>
                <span className="font-mono text-xs font-bold text-brand tabular-nums">
                  OEE {lineShiftMetrics.oeePct.toFixed(1)}%
                </span>
              </div>
              <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                <span className="text-xl font-extrabold text-ink-primary">
                  {lineShiftMetrics.actualCartons.toLocaleString('id-ID')}
                </span>
                <span className="text-xs text-ink-secondary">
                  /{' '}
                  {lineShiftMetrics.targetCartons > 0
                    ? `${lineShiftMetrics.targetCartons.toLocaleString('id-ID')} ktn`
                    : 'Target belum diset'}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-elevated overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    lineShiftMetrics.progressPct >= 90
                      ? 'bg-emerald-500'
                      : lineShiftMetrics.progressPct >= 60
                      ? 'bg-cyan-500'
                      : 'bg-amber-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(4, lineShiftMetrics.progressPct))}%` }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* HUB GRID: 6 ERGONOMIC SPOKE BUTTONS (2 cols phone, 3 cols tablet/desktop, gap-4 = 16px, min-h >= 80px) */}
        <section aria-label="Menu Utama Operator Lantai Produksi">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h1 className="text-base sm:text-lg font-extrabold text-ink-primary tracking-tight">
                Menu Aksi Operator Produksi
              </h1>
              <p className="text-xs text-ink-secondary">
                Pilih satu tugas untuk membuka tampilan layar penuh bebas gangguan.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {/* 1. Scan QR Material */}
            <button
              type="button"
              onClick={handleTriggerHubQrScan}
              className="min-h-[132px] p-4 sm:p-5 rounded-2xl bg-surface hover:bg-elevated border border-border-subtle hover:border-cyan-500 text-left flex flex-col justify-between gap-3 shadow-sm transition active:scale-[0.98] group"
            >
              <div className="flex items-center justify-between w-full">
                <div className="w-12 h-12 rounded-xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center text-brand group-hover:bg-cyan-600 group-hover:text-white transition shrink-0">
                  <QrCode className="w-6 h-6" />
                </div>
                <span className="font-mono text-[11px] font-bold text-brand">01</span>
              </div>
              <div>
                <div className="text-sm sm:text-base font-extrabold text-ink-primary leading-snug">
                  Scan QR Material
                </div>
                <div className="text-xs text-ink-secondary mt-1 line-clamp-2">
                  Pindai barcode/QR bahan baku &amp; validasi resep FIFO
                </div>
              </div>
            </button>

            {/* 2. Input Pemakaian Bahan */}
            <button
              type="button"
              onClick={() => setActiveOperatorSpoke('pemakaian-input')}
              className="min-h-[132px] p-4 sm:p-5 rounded-2xl bg-surface hover:bg-elevated border border-border-subtle hover:border-emerald-500 text-left flex flex-col justify-between gap-3 shadow-sm transition active:scale-[0.98] group"
            >
              <div className="flex items-center justify-between w-full">
                <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-ink-emerald group-hover:bg-emerald-600 group-hover:text-white transition shrink-0">
                  <Layers className="w-6 h-6" />
                </div>
                <span className="font-mono text-[11px] font-bold text-ink-emerald">02</span>
              </div>
              <div>
                <div className="text-sm sm:text-base font-extrabold text-ink-primary leading-snug">
                  Input Pemakaian Bahan
                </div>
                <div className="text-xs text-ink-secondary mt-1 line-clamp-2">
                  Tuang bahan sesuai BOM &amp; cek variance real-time
                </div>
              </div>
            </button>

            {/* 3. Monitor & Batch Tangki WIP */}
            <button
              type="button"
              onClick={() => setActiveOperatorSpoke('wip-tanks')}
              className="min-h-[132px] p-4 sm:p-5 rounded-2xl bg-surface hover:bg-elevated border border-border-subtle hover:border-cyan-500 text-left flex flex-col justify-between gap-3 shadow-sm transition active:scale-[0.98] group"
            >
              <div className="flex items-center justify-between w-full">
                <div className="w-12 h-12 rounded-xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center text-brand group-hover:bg-cyan-600 group-hover:text-white transition shrink-0">
                  <Cylinder className="w-6 h-6" />
                </div>
                <span className="font-mono text-[11px] font-bold text-ink-secondary tabular-nums">
                  {wf.allActiveBatches.length} Batch
                </span>
              </div>
              <div>
                <div className="text-sm sm:text-base font-extrabold text-ink-primary leading-snug">
                  Monitor &amp; Batch Tangki WIP
                </div>
                <div className="text-xs text-ink-secondary mt-1 line-clamp-2">
                  Level tangki adonan/krim, transfer &amp; status batch
                </div>
              </div>
            </button>

            {/* 4. Catat Downtime / Changeover */}
            <button
              type="button"
              onClick={() => setActiveOperatorSpoke('downtime-changeover')}
              className="min-h-[132px] p-4 sm:p-5 rounded-2xl bg-surface hover:bg-elevated border border-border-subtle hover:border-amber-500 text-left flex flex-col justify-between gap-3 shadow-sm transition active:scale-[0.98] group"
            >
              <div className="flex items-center justify-between w-full">
                <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-ink-amber group-hover:bg-amber-600 group-hover:text-white transition shrink-0">
                  <Activity className="w-6 h-6" />
                </div>
                <span className="font-mono text-[11px] font-bold text-ink-amber tabular-nums">
                  {activeChangeoversCount + wf.pausedBatchesCount > 0
                    ? `${activeChangeoversCount + wf.pausedBatchesCount} Aktif`
                    : '04'}
                </span>
              </div>
              <div>
                <div className="text-sm sm:text-base font-extrabold text-ink-primary leading-snug">
                  Catat Downtime / Changeover
                </div>
                <div className="text-xs text-ink-secondary mt-1 line-clamp-2">
                  Form Six Big Losses, changeover mesin &amp; jeda batch
                </div>
              </div>
            </button>

            {/* 5. Input Reject Produksi */}
            <button
              type="button"
              onClick={handleTriggerRejectInput}
              className="min-h-[132px] p-4 sm:p-5 rounded-2xl bg-surface hover:bg-elevated border border-border-subtle hover:border-rose-500 text-left flex flex-col justify-between gap-3 shadow-sm transition active:scale-[0.98] group"
            >
              <div className="flex items-center justify-between w-full">
                <div className="w-12 h-12 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-ink-rose group-hover:bg-rose-600 group-hover:text-white transition shrink-0">
                  <PackageX className="w-6 h-6" />
                </div>
                <span className="font-mono text-[11px] font-bold text-ink-rose tabular-nums">
                  {activeShiftRejectCount > 0 ? `${activeShiftRejectCount} Log` : '05'}
                </span>
              </div>
              <div>
                <div className="text-sm sm:text-base font-extrabold text-ink-primary leading-snug">
                  Input Reject Produksi
                </div>
                <div className="text-xs text-ink-secondary mt-1 line-clamp-2">
                  Catat bahan rusak, adonan terbuang &amp; temuan QC
                </div>
              </div>
            </button>

            {/* 6. Riwayat Input Shift Ini */}
            <button
              type="button"
              onClick={() => setActiveOperatorSpoke('shift-history')}
              className="min-h-[132px] p-4 sm:p-5 rounded-2xl bg-surface hover:bg-elevated border border-border-subtle hover:border-cyan-500 text-left flex flex-col justify-between gap-3 shadow-sm transition active:scale-[0.98] group"
            >
              <div className="flex items-center justify-between w-full">
                <div className="w-12 h-12 rounded-xl bg-elevated border border-border-strong flex items-center justify-center text-ink-primary group-hover:bg-cyan-600 group-hover:text-white transition shrink-0">
                  <History className="w-6 h-6" />
                </div>
                <span className="font-mono text-[11px] font-bold text-ink-secondary tabular-nums">
                  {wf.currentShiftStats.count} Input
                </span>
              </div>
              <div>
                <div className="text-sm sm:text-base font-extrabold text-ink-primary leading-snug">
                  Riwayat Input Shift Ini
                </div>
                <div className="text-xs text-ink-secondary mt-1 line-clamp-2">
                  Lihat log pemakaian Shift {wf.currentLiveShift.shift} (
                  {wf.currentShiftStats.totalKg.toFixed(1)} kg)
                </div>
              </div>
            </button>

            {/* 8. Terima Material (Inbound Express) */}
            <button
              type="button"
              onClick={() => setActiveOperatorSpoke('express-inbound')}
              className="min-h-[132px] p-4 sm:p-5 rounded-2xl bg-surface hover:bg-elevated border border-border-subtle hover:border-emerald-500 text-left flex flex-col justify-between gap-3 shadow-sm transition active:scale-[0.98] group"
            >
              <div className="flex items-center justify-between w-full">
                <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-ink-emerald group-hover:bg-emerald-600 group-hover:text-white transition shrink-0">
                  <Truck className="w-6 h-6" />
                </div>
                <span className="font-mono text-[11px] font-bold text-ink-emerald tabular-nums">
                  {state.transactions.requests.filter(r => r.status === 'Pending' || r.status === 'Approved').length > 0
                    ? `${state.transactions.requests.filter(r => r.status === 'Pending' || r.status === 'Approved').length} Pending`
                    : '08'}
                </span>
              </div>
              <div>
                <div className="text-sm sm:text-base font-extrabold text-ink-primary leading-snug">
                  Terima Material (Inbound)
                </div>
                <div className="text-xs text-ink-secondary mt-1 line-clamp-2">
                  Penerimaan kilat kemasan &amp; 1-tap terima slip permintaan
                </div>
              </div>
            </button>

            {/* 7. Handover & Audit Fisik Tangki WIP (Full-width Hub CTA preserving grid balance) */}
            <button
              type="button"
              onClick={() => setActiveOperatorSpoke('handover-tank-audit')}
              className="col-span-2 md:col-span-3 min-h-[104px] p-4 sm:p-5 rounded-2xl bg-surface hover:bg-elevated border border-border-subtle hover:border-emerald-500 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm transition active:scale-[0.99] group"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-ink-emerald group-hover:bg-emerald-600 group-hover:text-white transition shrink-0">
                  <ClipboardCheck className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-ink-emerald">07</span>
                    <span className="text-sm sm:text-base font-extrabold text-ink-primary truncate">
                      Handover &amp; Audit Fisik Tangki WIP
                    </span>
                  </div>
                  <div className="text-xs text-ink-secondary mt-1 line-clamp-2">
                    Opname level dipstick tangki WIP, serah terima Shift {wf.currentLiveShift.shift}, sinkronisasi Reduced Yield OEE &amp; Audit Trail
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                <div className="text-left sm:text-right font-mono text-xs tabular-nums">
                  <div className="font-extrabold text-ink-primary">
                    {totalTankStockKg.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg ·{' '}
                    {state.master.tanks.length} Tangki
                  </div>
                  <div className="text-[11px] text-ink-secondary">
                    {state.lastShiftHandover
                      ? `Handover terakhir: S${state.lastShiftHandover.fromShift}→S${state.lastShiftHandover.toShift}`
                      : 'Belum ada handover shift'}
                  </div>
                </div>
                <span className="px-3.5 py-2.5 rounded-xl bg-emerald-600 group-hover:bg-emerald-500 text-white text-xs font-extrabold whitespace-nowrap transition">
                  Mulai Audit
                </span>
              </div>
            </button>
          </div>
        </section>
      </div>

      {localPemakaianModals}
      {rejectDrawerNode}
    </>
  );
};
