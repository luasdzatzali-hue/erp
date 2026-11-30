import {
  AppState,
  PalletAllocation,
  ShiftNumber,
  StorageLocation,
  WipBatchMaterialItem
} from '../types';
import {
  calculateFifoPalletAllocation,
  calculateStockBalances,
  getMaterialPalletInventory
} from './storage';

type StockBalances = ReturnType<typeof calculateStockBalances>;

export interface PemakaianShiftStat {
  totalKg: number;
  count: number;
  batchesCount: number;
  operators: string[];
}

export function buildConfiguredMaterials(
  state: AppState,
  wipId: string,
  selectedRecipeId: string,
  stockBalances: StockBalances
): WipBatchMaterialItem[] {
  const activeRecipe = (state.master.recipes || []).find(r => r.id === selectedRecipeId);

  if (activeRecipe && activeRecipe.items && activeRecipe.items.length > 0) {
    return activeRecipe.items.map(it => {
      const mat = state.master.materials.find(m => m.id === it.materialId);
      const bal = mat ? stockBalances[mat.id] : null;
      let defaultLocation: StorageLocation = 'CK';
      if (it.materialType === 'liquid' || mat?.type === 'liquid') {
        defaultLocation = 'STORAGE_TANK';
      } else if (bal && bal.stockWineroto > bal.stockCk) {
        defaultLocation = 'WINEROTO';
      }

      const availablePallets = getMaterialPalletInventory(state, it.materialId, defaultLocation);
      let palletAllocations: PalletAllocation[] | undefined;
      let actualUsedKg = it.amountKg;

      if (availablePallets.length > 0) {
        const fifoResult = calculateFifoPalletAllocation(availablePallets, it.amountKg);
        if (fifoResult.allocations.length > 0) {
          palletAllocations = fifoResult.allocations;
          actualUsedKg = fifoResult.totalAllocatedKg;
        }
      }

      return {
        materialId: it.materialId,
        materialName: it.materialName || mat?.name || 'Material',
        materialCode: it.materialCode || mat?.code || `MAT-${it.materialId.slice(-4)}`,
        materialType: it.materialType || mat?.type || 'bubuk',
        materialSource: mat?.source || 'GDRM',
        packaging: mat?.packaging || '-',
        unit: it.unit,
        recipeAmount: it.amount,
        requiredKg: it.amountKg,
        actualUsedKg,
        sourceLocation: defaultLocation,
        isConsumed: true,
        palletAllocations
      };
    });
  }

  const wipBomEntries = state.master.wipMats.filter(wm => wm.wipId === wipId);
  return wipBomEntries.map(wm => {
    const mat = state.master.materials.find(m => m.id === wm.materialId);
    const bal = mat ? stockBalances[mat.id] : null;
    let defaultLocation: StorageLocation = 'CK';
    if (mat?.type === 'liquid') {
      defaultLocation = 'STORAGE_TANK';
    } else if (bal && bal.stockWineroto > bal.stockCk) {
      defaultLocation = 'WINEROTO';
    }

    const availablePallets = getMaterialPalletInventory(state, wm.materialId, defaultLocation);
    let palletAllocations: PalletAllocation[] | undefined;
    let actualUsedKg = wm.materialKgPerBatch;

    if (availablePallets.length > 0) {
      const fifoResult = calculateFifoPalletAllocation(availablePallets, wm.materialKgPerBatch);
      if (fifoResult.allocations.length > 0) {
        palletAllocations = fifoResult.allocations;
        actualUsedKg = fifoResult.totalAllocatedKg;
      }
    }

    return {
      materialId: wm.materialId,
      materialName: mat?.name || 'Material',
      materialCode: mat?.code || `MAT-${wm.materialId.slice(-4)}`,
      materialType: mat?.type || 'bubuk',
      materialSource: mat?.source || 'GDRM',
      packaging: mat?.packaging || '-',
      unit: 'kg',
      recipeAmount: wm.materialKgPerBatch,
      requiredKg: wm.materialKgPerBatch,
      actualUsedKg,
      sourceLocation: defaultLocation,
      isConsumed: true,
      palletAllocations
    };
  });
}

export function buildShiftStats(state: AppState): Record<ShiftNumber, PemakaianShiftStat> {
  const stats: Record<ShiftNumber, PemakaianShiftStat> = {
    1: { totalKg: 0, count: 0, batchesCount: 0, operators: [] },
    2: { totalKg: 0, count: 0, batchesCount: 0, operators: [] },
    3: { totalKg: 0, count: 0, batchesCount: 0, operators: [] }
  };
  const opSets: Record<ShiftNumber, Set<string>> = { 1: new Set(), 2: new Set(), 3: new Set() };

  state.transactions.usages.forEach(u => {
    const s = (u.shift || 1) as ShiftNumber;
    if (stats[s]) {
      stats[s].totalKg += u.usageQty;
      stats[s].count += 1;
      if (u.operatorName) opSets[s].add(u.operatorName);
    }
  });

  (state.transactions.wipBatches || []).forEach(b => {
    const s = (b.shift || 1) as ShiftNumber;
    if (stats[s]) {
      stats[s].batchesCount += 1;
      if (b.operatorName) opSets[s].add(b.operatorName);
    }
  });

  ([1, 2, 3] as ShiftNumber[]).forEach(s => {
    stats[s].operators = Array.from(opSets[s]);
  });
  return stats;
}
