import { AppState, PalletInventoryLot, StorageLocation } from '../types';
import {
  resolveProductionLineForItem,
  resolveProductionLinesForSkuWip
} from './lineResolver';
import { calculateStockBalances, getMaterialPalletInventory, MaterialStockBalance } from './storage';

export type OnHandArea = Extract<StorageLocation, 'CK' | 'WINEROTO' | 'STORAGE_TANK'>;

export const ON_HAND_AREAS: OnHandArea[] = ['CK', 'WINEROTO', 'STORAGE_TANK'];

export const ON_HAND_AREA_LABELS: Record<OnHandArea, string> = {
  CK: 'Central Kitchen',
  WINEROTO: 'Wineroto',
  STORAGE_TANK: 'Tangki Liquid'
};

const BALANCE_FIELD: Record<OnHandArea, keyof MaterialStockBalance> = {
  CK: 'stockCk',
  WINEROTO: 'stockWineroto',
  STORAGE_TANK: 'stockTank'
};

export interface OnHandFifoLot {
  palletId: string;
  receiptId: string;
  receiptNumber: string;
  date: string;
  label: string;
  location: OnHandArea;
  remainingBags: number;
  remainingKg: number;
  weightPerBagKg: number;
  batchLotNumber?: string;
}

export interface OnHandAreaStock {
  location: OnHandArea;
  qtyKg: number;
  fifoNearest?: OnHandFifoLot;
}

export interface OnHandRow {
  materialId: string;
  materialCode: string;
  materialName: string;
  materialType: string;
  totalKg: number;
  status: 'AMAN' | 'MENIPIS' | 'KOSONG';
  lines: string[];
  areas: OnHandAreaStock[];
  fifoNearest?: OnHandFifoLot;
  fifoLots: OnHandFifoLot[];
}

function toFifoLot(lot: PalletInventoryLot): OnHandFifoLot {
  return {
    palletId: lot.palletId,
    receiptId: lot.receiptId,
    receiptNumber: lot.receiptNumber,
    date: lot.date,
    label: lot.palletLabel,
    location: lot.location as OnHandArea,
    remainingBags: lot.remainingBags,
    remainingKg: lot.remainingKg,
    weightPerBagKg: lot.weightPerBagKg,
    batchLotNumber: lot.batchLotNumber
  };
}

function sortFifoLots(lots: OnHandFifoLot[]): OnHandFifoLot[] {
  return lots.slice().sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    if (byDate !== 0) return byDate;
    const byReceipt = a.receiptNumber.localeCompare(b.receiptNumber);
    if (byReceipt !== 0) return byReceipt;
    return a.palletId.localeCompare(b.palletId);
  });
}

function resolveLinesForMaterial(state: AppState, materialId: string): string[] {
  const wipIds = Array.from(
    new Set(
      state.master.wipMats
        .filter(wm => wm.materialId === materialId)
        .map(wm => wm.wipId)
    )
  );
  const lines = new Set<string>();

  state.master.skuWips
    .filter(sw => wipIds.includes(sw.wipId))
    .slice(0, 8)
    .forEach(sw => {
      resolveProductionLinesForSkuWip(state, sw.skuId, sw.wipId).forEach(line => {
        lines.add(line.lineName);
      });
    });

  if (lines.size === 0 && wipIds.length > 0) {
    lines.add(resolveProductionLineForItem(state, { wipId: wipIds[0] }).lineName);
  }

  return Array.from(lines).slice(0, 3);
}

export function buildOnHandRows(state: AppState): OnHandRow[] {
  const balances = calculateStockBalances(state);

  return state.master.materials
    .map(material => {
      const balance = balances[material.id];
      const areaStocks: OnHandAreaStock[] = ON_HAND_AREAS.map(location => {
        const qtyKg = Number(balance?.[BALANCE_FIELD[location]] ?? 0);
        const fifoNearest = qtyKg > 0
          ? sortFifoLots(
              getMaterialPalletInventory(state, material.id, location)
                .map(toFifoLot)
                .filter(lot => lot.remainingKg > 0)
            )[0]
          : undefined;
        return { location, qtyKg, fifoNearest };
      }).filter(area => area.qtyKg > 0);

      const fifoLots = sortFifoLots(
        areaStocks.flatMap(area =>
          getMaterialPalletInventory(state, material.id, area.location)
            .map(toFifoLot)
            .filter(lot => lot.remainingKg > 0)
        )
      );

      const totalKg = areaStocks.reduce((sum, area) => sum + area.qtyKg, 0);
      const status: OnHandRow['status'] =
        totalKg <= 0 ? 'KOSONG' : balance?.isLowStock ? 'MENIPIS' : 'AMAN';

      return {
        materialId: material.id,
        materialCode: balance?.materialCode || material.code || `MAT-${material.id.slice(-4)}`,
        materialName: material.name,
        materialType: material.type,
        totalKg,
        status,
        lines: resolveLinesForMaterial(state, material.id),
        areas: areaStocks,
        fifoNearest: fifoLots[0],
        fifoLots
      };
    })
    .sort((a, b) => b.totalKg - a.totalKg || a.materialName.localeCompare(b.materialName));
}
