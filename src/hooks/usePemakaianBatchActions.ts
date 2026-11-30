import type { usePemakaianSelection } from './usePemakaianSelection';
import {
  AppState,
  PalletAllocation,
  StorageLocation,
  WipBatchMaterialItem,
  WipProductionBatch
} from '../types';
import { calculateFifoPalletAllocation, getMaterialPalletInventory } from '../utils/storage';

type PemakaianSelection = ReturnType<typeof usePemakaianSelection>;

interface UsePemakaianBatchActionsParams {
  state: AppState;
  selection: PemakaianSelection;
  onStartWipBatch: (
    batchData: Omit<WipProductionBatch, 'id' | 'batchCode' | 'status' | 'startedAt'>
  ) => void;
  showToast: (msg: string, isError?: boolean) => void;
}

export const usePemakaianBatchActions = ({
  state,
  selection,
  onStartWipBatch,
  showToast
}: UsePemakaianBatchActionsParams) => {
  const handleUpdateMaterialRow = (materialId: string, updates: Partial<WipBatchMaterialItem>) => {
    selection.setConfiguredMaterials(prev =>
      prev.map(item => (item.materialId === materialId ? { ...item, ...updates } : item))
    );
  };

  const handleLocationChange = (materialId: string, newLocation: StorageLocation) => {
    const item = selection.configuredMaterials.find(m => m.materialId === materialId);
    if (!item) return;

    const availablePallets = getMaterialPalletInventory(state, materialId, newLocation);
    if (availablePallets.length > 0) {
      const fifoResult = calculateFifoPalletAllocation(availablePallets, item.requiredKg);
      handleUpdateMaterialRow(materialId, {
        sourceLocation: newLocation,
        palletAllocations: fifoResult.allocations,
        actualUsedKg: fifoResult.totalAllocatedKg
      });
    } else {
      handleUpdateMaterialRow(materialId, {
        sourceLocation: newLocation,
        palletAllocations: undefined,
        actualUsedKg: item.requiredKg
      });
    }
  };

  const handleAdjustPalletBags = (materialId: string, palletId: string, targetBags: number) => {
    const item = selection.configuredMaterials.find(m => m.materialId === materialId);
    if (!item) return;

    const availableLots = getMaterialPalletInventory(state, materialId, item.sourceLocation);
    const targetLot = availableLots.find(l => l.palletId === palletId);
    if (!targetLot) return;

    const safeBags = Math.max(0, Math.min(targetLot.remainingBags, Math.round(targetBags)));
    const currentAllocs = item.palletAllocations ? [...item.palletAllocations] : [];
    const existingIndex = currentAllocs.findIndex(a => a.palletId === palletId);

    if (safeBags > 0) {
      const subtotalKg = parseFloat((safeBags * targetLot.weightPerBagKg).toFixed(4));
      const allocObj: PalletAllocation = {
        palletId: targetLot.palletId,
        receiptId: targetLot.receiptId,
        receiptNumber: targetLot.receiptNumber,
        palletLabel: targetLot.palletLabel,
        date: targetLot.date,
        bagsUsed: safeBags,
        weightPerBagKg: targetLot.weightPerBagKg,
        subtotalKg,
        location: targetLot.location
      };
      if (existingIndex >= 0) currentAllocs[existingIndex] = allocObj;
      else currentAllocs.push(allocObj);
    } else if (existingIndex >= 0) {
      currentAllocs.splice(existingIndex, 1);
    }

    const newTotalKg = currentAllocs.reduce((sum, a) => sum + a.subtotalKg, 0);
    handleUpdateMaterialRow(materialId, {
      palletAllocations: currentAllocs,
      actualUsedKg: parseFloat(newTotalKg.toFixed(4))
    });
  };

  const handleResetFifo = (materialId: string) => {
    const item = selection.configuredMaterials.find(m => m.materialId === materialId);
    if (!item) return;
    const availableLots = getMaterialPalletInventory(state, materialId, item.sourceLocation);
    const fifoResult = calculateFifoPalletAllocation(availableLots, item.requiredKg);
    handleUpdateMaterialRow(materialId, {
      palletAllocations: fifoResult.allocations,
      actualUsedKg: fifoResult.totalAllocatedKg
    });
    showToast(`Alokasi ${item.materialName} dikembalikan ke rekomendasi FIFO optimal`);
  };

  const handleStartBatchConfirmed = (
    payload: Omit<WipProductionBatch, 'id' | 'batchCode' | 'status' | 'startedAt'>
  ) => {
    onStartWipBatch(payload);
    selection.setNotes('');
    selection.setVerifiedMaterialsMap({});
    selection.setQrScanFeedback(null);
    selection.setSuggestedWipsFromScan(null);
  };

  const handleQuickSelectFromGantt = ({
    machineId,
    wipId: targetWipId
  }: {
    machineId?: string;
    wipId?: string;
  }) => {
    if (targetWipId) selection.setWipId(targetWipId);
    if (machineId) selection.setSelectedMachineId(machineId);
    selection.setActiveTab('batch-order');
    const mach = machineId ? state.master.machines.find(m => m.id === machineId) : undefined;
    const wip = targetWipId ? state.master.wips.find(w => w.id === targetWipId) : undefined;
    showToast(
      `Jalur dipilih: ${mach ? `${mach.code} (${mach.name})` : 'Mesin'}${wip ? ` · WIP ${wip.name}` : ''}`
    );
  };

  return {
    handleUpdateMaterialRow,
    handleLocationChange,
    handleAdjustPalletBags,
    handleResetFifo,
    handleStartBatchConfirmed,
    handleQuickSelectFromGantt
  };
};
