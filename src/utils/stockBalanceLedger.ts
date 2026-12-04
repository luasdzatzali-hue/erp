import type { AppState, Material, StockMovement, StorageLocation } from '../types';
import type { MaterialStockBalance } from './storage';

/**
 * Saldo stok dari ledger movement, bukan dari jendela transaksi lokal.
 *
 * Rumus: saldo(area) = initialStock(area) + SUM(kontribusi movement).
 * OPENING dan ADJUST sengaja diabaikan karena keduanya sudah tercermin pada
 * `master.materials.initialStock*` (lihat collectInitialStockAdjustments di
 * transactionLedger.ts), sehingga penyesuaian tidak terhitung dua kali.
 */

export type AreaBalances = Record<StorageLocation, number>;

export function emptyAreaBalances(): AreaBalances {
  return { CK: 0, WINEROTO: 0, STORAGE_TANK: 0 };
}

export function roundKg(value: number): number {
  const rounded = Math.round(value * 10000) / 10000;
  return rounded === 0 ? 0 : rounded;
}

export function movementIdentity(movement: StockMovement): string {
  return movement.idempotencyKey || movement.id;
}

/** Kontribusi satu movement terhadap saldo per area (null = tidak menyentuh saldo). */
export function movementAreaDelta(movement: StockMovement): AreaBalances | null {
  if (movement.type === 'OPENING' || movement.type === 'ADJUST') return null;
  const qty = Math.abs(Number(movement.qtyKgSigned) || 0);
  if (!(qty > 0)) return null;

  const delta = emptyAreaBalances();
  let touched = false;
  if (movement.from?.area) {
    delta[movement.from.area] -= qty;
    touched = true;
  }
  if (movement.to?.area) {
    delta[movement.to.area] += qty;
    touched = true;
  }
  return touched ? delta : null;
}

export function addAreaBalances(target: AreaBalances, delta: AreaBalances): void {
  target.CK = roundKg(target.CK + delta.CK);
  target.WINEROTO = roundKg(target.WINEROTO + delta.WINEROTO);
  target.STORAGE_TANK = roundKg(target.STORAGE_TANK + delta.STORAGE_TANK);
}

export interface MovementIndex {
  sums: Map<string, AreaBalances>;
  keys: Set<string>;
}

export function buildMovementIndex(movements: StockMovement[]): MovementIndex {
  const sums = new Map<string, AreaBalances>();
  const keys = new Set<string>();

  for (const movement of movements) {
    const key = movementIdentity(movement);
    if (keys.has(key)) continue;
    keys.add(key);

    const delta = movementAreaDelta(movement);
    if (!delta) continue;
    const current = sums.get(movement.materialId) || emptyAreaBalances();
    addAreaBalances(current, delta);
    sums.set(movement.materialId, current);
  }

  return { sums, keys };
}

/** Kumpulkan movement yang menempel pada carrier transaksi di state lokal. */
export function collectStateMovements(state: AppState): StockMovement[] {
  const collected: StockMovement[] = [];
  const push = (ledger?: { movement?: StockMovement; movements?: StockMovement[] }) => {
    if (!ledger) return;
    if (ledger.movement) collected.push(ledger.movement);
    (ledger.movements || []).forEach(movement => collected.push(movement));
  };

  (state.transactions.receipts || []).forEach(receipt => push(receipt.ledger));
  (state.transactions.usages || []).forEach(usage => push(usage.ledger));
  (state.transactions.rejectLogs || []).forEach(log => push(log.ledger));
  (state.transactions.stockAdjustments || []).forEach(adjustment => push(adjustment.ledger));
  return collected;
}

function buildRows(
  materials: Material[],
  sums: Map<string, AreaBalances>
): Record<string, MaterialStockBalance> {
  const rows: Record<string, MaterialStockBalance> = {};

  materials.forEach(material => {
    const delta = sums.get(material.id) || emptyAreaBalances();
    const initialCk = Number(material.initialStockCk ?? 0);
    const initialWineroto = Number(material.initialStockWineroto ?? 0);
    const initialTank = Number(material.initialStockTank ?? 0);
    // Clamp per area: data historis bisa membuat area negatif (mis. reject
    // melebihi saldo), dan UI lama tidak pernah menampilkan saldo negatif.
    const stockCk = Math.max(0, roundKg(initialCk + delta.CK));
    const stockWineroto = Math.max(0, roundKg(initialWineroto + delta.WINEROTO));
    const stockTank = Math.max(0, roundKg(initialTank + delta.STORAGE_TANK));
    const totalActual = roundKg(stockCk + stockWineroto + stockTank);

    rows[material.id] = {
      materialId: material.id,
      materialName: material.name,
      materialCode: material.code || `MAT-${material.id.slice(-4)}`,
      type: material.type,
      source: material.source,
      packaging: material.packaging,
      standardWeightKg: material.weightKg,
      initialStockCk: initialCk,
      initialStockWineroto: initialWineroto,
      initialStockTank: initialTank,
      initialStockTotal: roundKg(initialCk + initialWineroto + initialTank),
      stockCk,
      stockWineroto,
      stockTank,
      totalActual,
      minAlert: material.minStockAlert || 50,
      isLowStock: totalActual < (material.minStockAlert || 50)
    };
  });

  return rows;
}

/**
 * Saldo dari indeks movement lengkap + overlay transaksi lokal yang belum
 * masuk indeks. Mengembalikan null bila indeks belum dimuat, agar pemanggil
 * memakai derivasi lama (fail-safe).
 */
export function buildAggregateStockBalances(
  state: AppState,
  index: MovementIndex | null
): Record<string, MaterialStockBalance> | null {
  if (!index) return null;

  const sums = new Map(index.sums);
  const seen = new Set(index.keys);

  for (const movement of collectStateMovements(state)) {
    const key = movementIdentity(movement);
    if (seen.has(key)) continue;
    seen.add(key);

    const delta = movementAreaDelta(movement);
    if (!delta) continue;
    const current = sums.get(movement.materialId) || emptyAreaBalances();
    addAreaBalances(current, delta);
    sums.set(movement.materialId, current);
  }

  return buildRows(state.master.materials, sums);
}
