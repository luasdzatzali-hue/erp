import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, WipBatchMaterialItem, WipProductionBatch } from '../types';
import { QrScanFeedbackState, SuggestedWipsFromScanState } from '../components/views/pemakaian/utils';
import { buildConfiguredMaterials, buildShiftStats } from '../utils/pemakaianConfig';
import { getCurrentShift } from '../utils/shifts';
import { calculateStockBalances } from '../utils/storage';

interface UsePemakaianSelectionParams {
  state: AppState;
}

export const usePemakaianSelection = ({ state }: UsePemakaianSelectionParams) => {
  const [skuId, setSkuId] = useState('');
  const [wipId, setWipId] = useState('');
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>('');
  const [selectedMachineId, setSelectedMachineId] = useState<string>('');
  const [selectedTargetTankId, setSelectedTargetTankId] = useState<string>('');
  const [operatorName, setOperatorName] = useState('');
  const [notes, setNotes] = useState('');
  const [activeTab, setActiveTab] = useState<
    'batch-order' | 'gantt-schedule' | 'batch-history' | 'material-history' | 'shift-activity'
  >('batch-order');
  const [showInlineGantt, setShowInlineGantt] = useState<boolean>(true);
  const [isBatchOrderFormOpen, setIsBatchOrderFormOpen] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [pauseModalBatch, setPauseModalBatch] = useState<WipProductionBatch | null>(null);
  const [isRejectDrawerOpen, setIsRejectDrawerOpen] = useState(false);
  const [filterShift, setFilterShift] = useState<'all' | '1' | '2' | '3'>('all');
  const [batchDurationMinutes, setBatchDurationMinutes] = useState<string>('30');
  const [currentTime, setCurrentTime] = useState<number>(Date.now());
  const [configuredMaterials, setConfiguredMaterials] = useState<WipBatchMaterialItem[]>([]);
  const [expandedPalletMatId, setExpandedPalletMatId] = useState<string | null>(null);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
  const [isQrLabelOpen, setIsQrLabelOpen] = useState(false);
  const [verifiedMaterialsMap, setVerifiedMaterialsMap] = useState<
    Record<string, { verifiedAt: string; scannedLot?: string }>
  >({});
  const [qrScanFeedback, setQrScanFeedback] = useState<QrScanFeedbackState | null>(null);
  const [suggestedWipsFromScan, setSuggestedWipsFromScan] =
    useState<SuggestedWipsFromScanState | null>(null);
  const pendingAutoVerifyRef = useRef<{ materialId: string; lotNumber?: string } | null>(null);

  const currentLiveShift = getCurrentShift(new Date(currentTime));
  const stockBalances = useMemo(() => calculateStockBalances(state), [state]);

  const linkedWips = state.master.skuWips.filter(sw => sw.skuId === skuId).map(sw => sw.wipId);
  const availableWips =
    skuId && linkedWips.length > 0
      ? state.master.wips.filter(w => linkedWips.includes(w.id))
      : state.master.wips;
  const selectedWipObj = state.master.wips.find(w => w.id === wipId);
  const selectedSkuObj = state.master.skus.find(s => s.id === skuId);
  const selectedMachObj = state.master.machines.find(m => m.id === selectedMachineId);

  const availableRecipesForWip = useMemo(() => {
    if (!wipId) return [];
    return (state.master.recipes || []).filter(r => r.wipId === wipId);
  }, [state.master.recipes, wipId]);

  const activeRecipeObj = useMemo(
    () => availableRecipesForWip.find(r => r.id === selectedRecipeId) || null,
    [availableRecipesForWip, selectedRecipeId]
  );

  const wipBatchesList = state.transactions.wipBatches || [];
  const allActiveBatches = wipBatchesList.filter(
    b => b.status === 'SEDANG_PRODUKSI' || b.status === 'DIJEDA'
  );
  const pausedBatchesCount = allActiveBatches.filter(b => b.status === 'DIJEDA').length;
  const runningBatchesCount = allActiveBatches.filter(b => b.status === 'SEDANG_PRODUKSI').length;

  const shiftStats = useMemo(
    () => buildShiftStats(state),
    [state.transactions.usages, state.transactions.wipBatches]
  );

  const activeBatchTotalKg = allActiveBatches.reduce((sum, b) => sum + (b.batchWeightKg || 0), 0);
  const operationalMachinesCount = state.master.machines.filter(m => m.status === 'OPERATIONAL').length;
  const busyMachineIds = new Set(
    allActiveBatches.map(b => b.targetMachineId).filter((id): id is string => Boolean(id))
  );
  const currentShiftStats = shiftStats[currentLiveShift.shift];

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!wipId) {
      setSelectedRecipeId('');
      return;
    }
    const recipes = (state.master.recipes || []).filter(r => r.wipId === wipId);
    if (recipes.length > 0) {
      const def = recipes.find(r => r.isDefault) || recipes[0];
      setSelectedRecipeId(def.id);
    } else {
      setSelectedRecipeId('');
    }
  }, [wipId, state.master.recipes]);

  useEffect(() => {
    if (!wipId) {
      setConfiguredMaterials([]);
      return;
    }

    const currentWip = state.master.wips.find(w => w.id === wipId);
    setBatchDurationMinutes(
      currentWip?.productionDurationMinutes ? String(currentWip.productionDurationMinutes) : '30'
    );

    const preferredMachId = currentWip?.assignedMachineIds?.[0] || currentWip?.assignedMachineId;
    if (preferredMachId && state.master.machines.some(m => m.id === preferredMachId)) {
      setSelectedMachineId(preferredMachId);
    } else if (!selectedMachineId && state.master.machines.length > 0) {
      setSelectedMachineId(state.master.machines[0].id);
    }

    const preferredTankId = currentWip?.targetTankIds?.[0] || currentWip?.targetTankId;
    if (preferredTankId && state.master.tanks.some(t => t.id === preferredTankId)) {
      setSelectedTargetTankId(preferredTankId);
    } else if (!selectedTargetTankId && state.master.tanks.length > 0) {
      setSelectedTargetTankId(state.master.tanks[0].id);
    }

    setConfiguredMaterials(buildConfiguredMaterials(state, wipId, selectedRecipeId, stockBalances));

    if (pendingAutoVerifyRef.current) {
      const pending = pendingAutoVerifyRef.current;
      setVerifiedMaterialsMap({
        [pending.materialId]: {
          verifiedAt: new Date().toLocaleTimeString('id-ID'),
          scannedLot: pending.lotNumber
        }
      });
      pendingAutoVerifyRef.current = null;
    } else {
      setVerifiedMaterialsMap({});
    }
  }, [
    wipId,
    selectedRecipeId,
    state.master.recipes,
    state.master.wipMats,
    state.master.materials,
    state.transactions.receipts,
    state.transactions.usages
  ]);

  return {
    skuId,
    setSkuId,
    wipId,
    setWipId,
    selectedRecipeId,
    setSelectedRecipeId,
    selectedMachineId,
    setSelectedMachineId,
    selectedTargetTankId,
    setSelectedTargetTankId,
    operatorName,
    setOperatorName,
    notes,
    setNotes,
    activeTab,
    setActiveTab,
    showInlineGantt,
    setShowInlineGantt,
    isBatchOrderFormOpen,
    setIsBatchOrderFormOpen,
    searchTerm,
    setSearchTerm,
    pauseModalBatch,
    setPauseModalBatch,
    isRejectDrawerOpen,
    setIsRejectDrawerOpen,
    filterShift,
    setFilterShift,
    batchDurationMinutes,
    setBatchDurationMinutes,
    currentTime,
    currentLiveShift,
    configuredMaterials,
    setConfiguredMaterials,
    expandedPalletMatId,
    setExpandedPalletMatId,
    isQrScannerOpen,
    setIsQrScannerOpen,
    isQrLabelOpen,
    setIsQrLabelOpen,
    verifiedMaterialsMap,
    setVerifiedMaterialsMap,
    qrScanFeedback,
    setQrScanFeedback,
    suggestedWipsFromScan,
    setSuggestedWipsFromScan,
    pendingAutoVerifyRef,
    stockBalances,
    availableWips,
    selectedWipObj,
    selectedSkuObj,
    selectedMachObj,
    availableRecipesForWip,
    activeRecipeObj,
    wipBatchesList,
    allActiveBatches,
    pausedBatchesCount,
    runningBatchesCount,
    shiftStats,
    activeBatchTotalKg,
    operationalMachinesCount,
    busyMachineIds,
    currentShiftStats
  };
};
