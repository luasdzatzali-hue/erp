import React, { useMemo, useState } from 'react';
import { ArrowRight, Layers, Truck, Warehouse } from 'lucide-react';
import { AppState } from '../../../types';
import {
  buildOnHandRows,
  ON_HAND_AREA_LABELS,
  OnHandArea,
  OnHandRow
} from '../../../utils/onHand';
import {
  OnHandStatusBadge,
  StockOnHandDetailDrawer
} from './StockOnHandDetailDrawer';
import {
  AREA_FILTERS,
  OnHandAreaFilter,
  StockOnHandToolbar
} from './StockOnHandToolbar';

interface StockOnHandViewProps {
  state: AppState;
  onSwitchTab?: (tab: AppState['currentTab']) => void;
}

function fifoSummary(row: OnHandRow): string {
  const lot = row.fifoNearest;
  if (!lot) return 'Saldo awal / tanpa lot aktif';
  return `${lot.receiptNumber} · ${lot.remainingBags} zak`;
}

export const StockOnHandView: React.FC<StockOnHandViewProps> = ({ state, onSwitchTab }) => {
  const [areaFilter, setAreaFilter] = useState<OnHandAreaFilter>('ALL');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const rows = useMemo(() => buildOnHandRows(state), [state]);
  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter(row => {
      const matchesArea =
        areaFilter === 'ALL' || row.areas.some(area => area.location === areaFilter);
      const matchesQuery =
        !needle ||
        row.materialName.toLowerCase().includes(needle) ||
        row.materialCode.toLowerCase().includes(needle) ||
        row.lines.join(' ').toLowerCase().includes(needle);
      return matchesArea && matchesQuery;
    });
  }, [rows, areaFilter, query]);

  const selectedRow = rows.find(row => row.materialId === selectedId) || null;
  const totalKg = filteredRows.reduce((sum, row) => sum + row.totalKg, 0);
  const lowStockCount = filteredRows.filter(row => row.status !== 'AMAN').length;

  const areaTotals = useMemo(() => {
    const totals: Record<OnHandArea, number> = {
      CK: 0,
      WINEROTO: 0,
      STORAGE_TANK: 0
    };
    rows.forEach(row =>
      row.areas.forEach(area => {
        totals[area.location] += area.qtyKg;
      })
    );
    return totals;
  }, [rows]);

  return (
    <div className="max-w-[1440px] mx-auto space-y-3">
      <div className="bg-surface border border-border-subtle rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-xl bg-tint-cyan border border-tint-cyan-border text-ink-cyan">
            <Warehouse className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-ink-primary">Saldo Stok On-Hand</h2>
            <p className="text-[11px] text-ink-secondary">
              Ringkasan per area/lini. Klik baris untuk melihat batch FIFO terdekat.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onSwitchTab?.('penerimaan')}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Truck className="w-3.5 h-3.5" />
            Log Inbound & FIFO
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onSwitchTab?.('pemakaian')}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Layers className="w-3.5 h-3.5" />
            Pemakaian WIP
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <StockOnHandToolbar
        materialCount={filteredRows.length}
        totalKg={totalKg}
        lowStockCount={lowStockCount}
        areaTotals={areaTotals}
        areaFilter={areaFilter}
        onAreaFilterChange={setAreaFilter}
        query={query}
        onQueryChange={setQuery}
      />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_260px] gap-3">
        <section className="bg-surface border border-border-subtle rounded-xl overflow-hidden">
          <table className="hidden md:table w-full text-left text-xs">
            <thead className="bg-elevated text-[11px] font-semibold text-ink-secondary">
              <tr>
                <th className="px-3 py-2.5">Nama / Kode Material</th>
                <th className="px-3 py-2.5">Area / Lini</th>
                <th className="px-3 py-2.5 text-right">Total On-Hand</th>
                <th className="px-3 py-2.5">Status / Batch FIFO Terdekat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {filteredRows.map(row => (
                <tr
                  key={row.materialId}
                  onClick={() => setSelectedId(row.materialId)}
                  className="min-h-[44px] cursor-pointer hover:bg-elevated/60"
                >
                  <td className="px-3 py-2.5">
                    <span className="font-semibold text-ink-primary">{row.materialName}</span>
                    <span className="block font-mono text-[10px] text-ink-cyan">{row.materialCode}</span>
                  </td>
                  <td className="px-3 py-2.5 text-ink-secondary">
                    {row.areas.map(area => ON_HAND_AREA_LABELS[area.location]).join(' · ') || '-'}
                    {row.lines.length > 0 && (
                      <span className="block text-[10px] text-ink-secondary">{row.lines.join(', ')}</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold text-ink-cyan tabular-nums">
                    {row.totalKg.toFixed(2)} kg
                  </td>
                  <td className="px-3 py-2.5">
                    <OnHandStatusBadge status={row.status} />
                    <span className="block text-[10px] font-mono text-ink-secondary">{fifoSummary(row)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="md:hidden divide-y divide-border-subtle">
            {filteredRows.map(row => (
              <button
                key={row.materialId}
                type="button"
                onClick={() => setSelectedId(row.materialId)}
                className="min-h-[44px] w-full text-left px-3 py-3 hover:bg-elevated/60 flex flex-col gap-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink-primary">{row.materialName}</span>
                  <span className="text-xs font-mono font-bold text-ink-cyan tabular-nums">
                    {row.totalKg.toFixed(2)} kg
                  </span>
                </div>
                <span className="font-mono text-[10px] text-ink-secondary">{row.materialCode}</span>
                <span className="text-[10px] text-ink-secondary">
                  {row.areas.map(area => ON_HAND_AREA_LABELS[area.location]).join(' · ') || '-'}
                </span>
                <div className="flex items-center justify-between gap-2">
                  <OnHandStatusBadge status={row.status} />
                  <span className="text-[10px] font-mono text-ink-secondary">{fifoSummary(row)}</span>
                </div>
              </button>
            ))}
          </div>

          {filteredRows.length === 0 && (
            <p className="p-6 text-center text-xs text-ink-secondary">
              Tidak ada material yang cocok dengan filter ini.
            </p>
          )}
        </section>

        <aside className="hidden lg:flex flex-col gap-3">
          <div className="bg-surface border border-border-subtle rounded-xl p-3 space-y-2">
            <h3 className="text-xs font-bold text-ink-primary">Ringkasan Area</h3>
            {AREA_FILTERS.filter(filter => filter.id !== 'ALL').map(filter => (
              <div
                key={filter.id}
                className="flex items-center justify-between text-[11px] text-ink-secondary"
              >
                <span>{filter.label}</span>
                <span className="font-mono font-bold text-ink-primary tabular-nums">
                  {areaTotals[filter.id as OnHandArea].toFixed(1)} kg
                </span>
              </div>
            ))}
          </div>
          <div className="bg-surface border border-border-subtle rounded-xl p-3 space-y-2">
            <h3 className="text-xs font-bold text-ink-primary">Perlu Perhatian</h3>
            {rows
              .filter(row => row.status !== 'AMAN')
              .slice(0, 5)
              .map(row => (
                <button
                  key={row.materialId}
                  type="button"
                  onClick={() => setSelectedId(row.materialId)}
                  className="min-h-[44px] w-full flex items-center justify-between gap-2 text-left text-[11px] hover:bg-elevated/60 rounded-lg px-1"
                >
                  <span className="text-ink-primary truncate">{row.materialName}</span>
                  <span className="font-mono text-ink-rose tabular-nums">{row.totalKg.toFixed(1)} kg</span>
                </button>
              ))}
            {lowStockCount === 0 && (
              <p className="text-[11px] text-ink-emerald">Semua material dalam kondisi aman.</p>
            )}
          </div>
        </aside>
      </div>

      <StockOnHandDetailDrawer
        row={selectedRow}
        onClose={() => setSelectedId(null)}
        onOpenInbound={() => {
          setSelectedId(null);
          onSwitchTab?.('penerimaan');
        }}
        onOpenUsage={() => {
          setSelectedId(null);
          onSwitchTab?.('pemakaian');
        }}
      />
    </div>
  );
};
