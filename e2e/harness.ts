import { AppState, Material, MaterialRequest, MaterialUsage, PalletAllocation } from '../src/types';
import { getCurrentShift, getShiftPeriodInfo } from '../src/utils/shifts';
import { buildReconciliationReport } from '../src/utils/reconciliationReport';
import { buildOnHandRows } from '../src/utils/onHand';
import {
  calculateFifoPalletAllocation,
  getCleanBlankState,
  getMaterialPalletInventory
} from '../src/utils/storage';
import {
  createReceiptWithLedger,
  createUsageWithLedger,
  projectLedgerFromState
} from '../src/utils/stockMutationPayloads';

const MATERIAL_ID = 'e2e_mat';
const ACTOR = 'e2e@erp.local';
const REQUEST_ID = 'e2e_req_1';
const RECEIVED_QTY = 100;
const USED_QTY = 50;
const FIXED_INSTANT = new Date('2026-11-30T00:30:00Z');
const nowIso = new Date().toISOString();

function element(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Elemen #${id} tidak ditemukan`);
  return node;
}

function blankState(): AppState {
  const state = getCleanBlankState();
  const material: Material = {
    id: MATERIAL_ID,
    name: 'Material E2E',
    code: 'E2E-MAT',
    type: 'bubuk',
    source: 'GDRM',
    packaging: 'zak 25 kg',
    weightKg: 25,
    minStockAlert: 10,
    initialStockCk: 0,
    initialStockWineroto: 0,
    initialStockTank: 0
  };
  state.master.materials = [material];
  return state;
}

let state = blankState();
let message = 'Siap.';

function render(): void {
  const onHand = buildOnHandRows(state).find(row => row.materialId === MATERIAL_ID);
  const report = buildReconciliationReport(state);
  const pendingRequest = state.transactions.requests.find(request => request.id === REQUEST_ID);

  element('status').textContent = message;
  element('timezone').textContent = Intl.DateTimeFormat().resolvedOptions().timeZone;
  element('shift-fixed').textContent = getShiftPeriodInfo(FIXED_INSTANT).shiftKey;
  element('state-summary').textContent = [
    `requests=${state.transactions.requests.length}`,
    `receipts=${state.transactions.receipts.length}`,
    `usages=${state.transactions.usages.length}`
  ].join(';');
  element('last-receipt').textContent = state.transactions.receipts
    .map(receipt => `${receipt.id}/${receipt.receiptNumber}`)
    .join(',') || '-';
  element('last-usage').textContent = state.transactions.usages
    .map(usage => `${usage.usageNumber}/${usage.ledger?.movement.type ?? 'NO_LEDGER'}`)
    .join(',') || '-';
  element('onhand').textContent = onHand
    ? `${onHand.totalKg}|${onHand.status}|${onHand.fifoLots.length}`
    : '0|KOSONG|0';
  element('reconciliation').textContent = `${report.mismatchCount}|${report.totalDeltaKg}`;
  element('btn-receive').toggleAttribute('disabled', !pendingRequest || pendingRequest.status === 'Received');
  element('btn-usage').toggleAttribute('disabled', state.transactions.receipts.length === 0);
}

function createRequest(): void {
  const request: MaterialRequest = {
    id: REQUEST_ID,
    requestNumber: 'REQ-E2E-001',
    date: nowIso.slice(0, 10),
    shift: 1,
    skuId: 'e2e_sku',
    wipId: 'e2e_wip',
    materialId: MATERIAL_ID,
    qty: RECEIVED_QTY,
    batch: 1,
    saldoAwal: 0,
    supplier: 'GDRM',
    status: 'Approved'
  };
  state.transactions.requests = [request];
  message = `Permintaan ${request.requestNumber} disetujui.`;
  render();
}

function receive(): void {
  const request = state.transactions.requests[0];
  if (!request || request.status === 'Received') return;
  const receipt = createReceiptWithLedger(
    {
      requestId: request.id,
      materialId: MATERIAL_ID,
      requestedQty: request.qty,
      receivedQty: RECEIVED_QTY,
      location: 'CK',
      status: 'Received'
    },
    state.transactions.receipts,
    ACTOR,
    nowIso
  );
  if (!receipt) {
    message = 'Penerimaan ditolak (duplikat).';
    render();
    return;
  }
  state.transactions.receipts = [...state.transactions.receipts, receipt];
  state.transactions.requests = state.transactions.requests.map(item =>
    item.id === request.id ? { ...item, status: 'Received' as const } : item
  );
  message = `Barang diterima: ${receipt.receiptNumber}.`;
  render();
}

function retryReceive(): void {
  const request = state.transactions.requests[0];
  const duplicate = createReceiptWithLedger(
    {
      requestId: request?.id,
      materialId: MATERIAL_ID,
      requestedQty: RECEIVED_QTY,
      receivedQty: RECEIVED_QTY,
      location: 'CK',
      status: 'Received'
    },
    state.transactions.receipts,
    ACTOR,
    nowIso
  );
  element('retry-result').textContent = duplicate ? 'DITERIMA' : 'DITOLAK';
  message = duplicate ? 'ERROR: retry menambah penerimaan.' : 'Retry ditolak oleh guard idempotensi.';
  render();
}

function recordUsage(): void {
  const lots = getMaterialPalletInventory(state, MATERIAL_ID, 'CK');
  const allocation = calculateFifoPalletAllocation(lots, USED_QTY);
  if (!allocation.isFullyAllocated) {
    message = 'Alokasi FIFO gagal: stok tidak cukup.';
    render();
    return;
  }
  const allocations: PalletAllocation[] = allocation.allocations;
  const usage: MaterialUsage = createUsageWithLedger(
    {
      date: nowIso.slice(0, 10),
      skuId: 'e2e_sku',
      wipId: 'e2e_wip',
      materialId: MATERIAL_ID,
      qty: USED_QTY,
      batch: 1,
      usageQty: allocation.totalAllocatedKg,
      sourceLocation: 'CK',
      operatorName: 'E2E Operator',
      palletAllocations: allocations
    },
    `USE-E2E-${String(state.transactions.usages.length + 1).padStart(3, '0')}`,
    getCurrentShift().shift,
    ACTOR,
    nowIso,
    projectLedgerFromState(state)
  );
  state.transactions.usages = [...state.transactions.usages, usage];
  message = `Pemakaian ${usage.usageNumber} tercatat (${usage.usageQty} kg).`;
  render();
}

element('btn-request').addEventListener('click', createRequest);
element('btn-receive').addEventListener('click', receive);
element('btn-usage').addEventListener('click', recordUsage);
element('btn-retry').addEventListener('click', retryReceive);
render();
