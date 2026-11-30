import { AppState, PalletInventoryLot, StorageLocation } from '../types';
import {
  resolveProductionLineForItem,
  resolveProductionLinesForSkuWip
} from './lineResolver';
import { calculateStockBalances, getMaterialPalletInventory, MaterialStockBalance } from './storage';
import { getLedgerAreaBalances } from './stockLedgerOnHand';

export type OnHandArea = Extract<StorageLocation, 'CK' | 'WINEROTO' | 'STORAGE_TANK'>;

export const ON_HAND_AREAS: OnHandArea[] = ['CK', 'WINEROTO', 'STORAGE_TANK'];

export const ON_HAND_AREA_LABELS: Record<OnHandArea, string> = {
  CK: 'Central Kitchen',
  WINEROTO: 'Wineroto',
  STORAGE_TANK: 'Tangki Liquid'
};

export const UNASSIGNED_LINE_KEY = '__unassigned__';
export const UNASSIGNED_LINE_LABEL = 'Belum ditempatkan';

export type OnHandLineSource = 'RECEIPT' | 'REQUEST' | 'BOM_ESTIMATE' | 'UNASSIGNED';

export const ON_HAND_LINE_SOURCE_LABELS: Record<OnHandLineSource, string> = {
  RECEIPT: 'Dari penerimaan',
  REQUEST: 'Dari permintaan',
  BOM_ESTIMATE: 'Perkiraan BOM',
  UNASSIGNED: 'Belum ditempatkan'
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
  lineId?: string;
  lineName?: string;
  binCode?: string;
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
  lineKey: string;
  lineName: string;
  lineSource: OnHandLineSource;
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
    lineId: lot.lineId,
    lineName: lot.lineName,
    binCode: lot.binCode,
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

function findLineName(state: AppState, lineId?: string): string {
  if (!lineId) return UNASSIGNED_LINE_LABEL;
  return (state.master.productionLines || []).find(line => line.id === lineId)?.name || lineId;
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

interface ResolvedLine {
  lineKey: string;
  lineName: string;
  lineSource: OnHandLineSource;
}

function resolvePrimaryLine(
  state: AppState,
  materialId: string,
  estimatedLines: string[]
): ResolvedLine {
  const receiptLine = (state.transactions.receipts || [])
    .filter(
      r =>
        r.materialId === materialId &&
        (r.status === 'Received' || r.status === 'Discrepancy') &&
        Boolean(r.lineId)
    )
    .sort((a, b) => b.receivedQty - a.receivedQty || b.date.localeCompare(a.date))[0];

  if (receiptLine?.lineId) {
    return {
      lineKey: receiptLine.lineId,
      lineName: receiptLine.lineName || findLineName(state, receiptLine.lineId),
      lineSource: 'RECEIPT'
    };
  }

  const requestLine = (state.transactions.requests || []).find(
    r => r.materialId === materialId && Boolean(r.lineId)
  );
  if (requestLine?.lineId) {
    return {
      lineKey: requestLine.lineId,
      lineName: requestLine.lineName || findLineName(state, requestLine.lineId),
      lineSource: 'REQUEST'
    };
  }

  if (estimatedLines.length > 0) {
    return {
      lineKey: `estimated:${estimatedLines[0]}`,
      lineName: estimatedLines[0],
      lineSource: 'BOM_ESTIMATE'
    };
  }

  return {
    lineKey: UNASSIGNED_LINE_KEY,
    lineName: UNASSIGNED_LINE_LABEL,
    lineSource: 'UNASSIGNED'
  };
}

export function buildOnHandRows(state: AppState): OnHandRow[] {
  const balances = calculateStockBalances(state);
  const ledgerBalances = getLedgerAreaBalances(state);

  return state.master.materials
    .map(material => {
      const balance = balances[material.id];
      const areaStocks: OnHandAreaStock[] = ON_HAND_AREAS.map(location => {
        const qtyKg = ledgerBalances
          ? ledgerBalances.get(`${material.id}::${location}`) ?? 0
          : Number(balance?.[BALANCE_FIELD[location]] ?? 0);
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
      const isLowStock = ledgerBalances
        ? totalKg < (material.minStockAlert || 50)
        : Boolean(balance?.isLowStock);
      const status: OnHandRow['status'] =
        totalKg <= 0 ? 'KOSONG' : isLowStock ? 'MENIPIS' : 'AMAN';
      const estimatedLines = resolveLinesForMaterial(state, material.id);
      const line = resolvePrimaryLine(state, material.id, estimatedLines);

      return {
        materialId: material.id,
        materialCode: balance?.materialCode || material.code || `MAT-${material.id.slice(-4)}`,
        materialName: material.name,
        materialType: material.type,
        totalKg,
        status,
        lineKey: line.lineKey,
        lineName: line.lineName,
        lineSource: line.lineSource,
        lines: estimatedLines,
        areas: areaStocks,
        fifoNearest: fifoLots[0],
        fifoLots
      };
    })
    .sort(
      (a, b) =>
        a.lineName.localeCompare(b.lineName) ||
        b.totalKg - a.totalKg ||
        a.materialName.localeCompare(b.materialName)
    );
}
