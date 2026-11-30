import type { ShiftNumber, StorageLocation } from './index';
import type { StockMovement } from './stockLedger';

export type RejectCategory =
  | 'KEMASAN_RUSAK'
  | 'ADONAN_TERBUANG'
  | 'SETTING_AWAL'
  | 'KONTAMINASI_QC';

export type RejectStationType = 'LINE' | 'CENTRAL_KITCHEN';

export interface MaterialRejectLog {
  id: string;
  timestamp: string;
  date: string;
  shift: ShiftNumber;
  stationType: RejectStationType;
  lineId?: string;
  lineName?: string;
  machineId?: string;
  machineName?: string;
  skuId?: string;
  skuName?: string;
  skuCode?: string;
  wipId?: string;
  wipName?: string;
  materialId: string;
  materialCode?: string;
  materialName: string;
  unit: 'kg' | 'gr';
  rejectQtyInput: number;
  rejectQtyKg: number;
  sourceLocation: StorageLocation;
  equivalentCartonsLoss: number;
  rejectCategory: RejectCategory;
  operatorName: string;
  notes?: string;
  /** Default true: qty sudah termasuk usageQty; movement hanya untuk reject mandiri. */
  includedInUsageQty?: boolean;
  ledger?: { movement: StockMovement };
}
