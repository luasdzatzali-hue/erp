import React, { useMemo, useState } from 'react';
import { ArrowRight, Layers, Truck, Warehouse } from 'lucide-react';
import { AppState } from '../../../types';
import {
  buildOnHandRows,
  OnHandArea,
  OnHandRow
} from '../../../utils/onHand';
import { StockOnHandDetailDrawer } from './StockOnHandDetailDrawer';
import {
  AREA_FILTERS,
  OnHandAreaFilter,
  OnHandLineFilter,
  StockOnHandToolbar
} from './StockOnHandToolbar';
import {
  StockOnHandLineGroup,
  StockOnHandLineGroupData
} from './StockOnHandLineGroup';

interface StockOnHandViewProps {
  state: AppState;
  onSwitchTab?: (tab: AppState['currentTab']) => void;
}

export const StockOnHandView: React.FC<StockOnHandViewProps> = ({ state, onSwitchTab }) => {
  const [areaFilter, setAreaFilter] = useState<OnHandAreaFilter>('ALL');
  const [lineFilter, setLineFilter] = useState<OnHandLineFilter>('ALL');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const rows = useMemo(() => buildOnHandRows(state), [state]);
  const filteredRows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter(row => {
      const matchesArea =
        areaFilter === 'ALL' || row.areas.some(area => area.location === areaFilter);
      const matchesLine = lineFilter === 'ALL' || row.lineKey === lineFilter;
      const matchesQuery =
        !needle ||
        row.materialName.toLowerCase().includes(needle) ||
        row.materialCode.toLowerCase().includes(needle) ||
        row.lineName.toLowerCase().includes(needle) ||
        row.lines.join(' ').toLowerCase().includes(needle);
      return matchesArea && matchesLine && matchesQuery;
    });
  }, [rows, areaFilter, lineFilter, query]);

  const lineFilters = useMemo(() => {
    const byKey = new Map<string, string>();
    rows.forEach(row => {
      if (!byKey.has(row.lineKey)) byKey.set(row.lineKey, row.lineName);
    });
    return [
      { id: 'ALL', label: `Semua Lini (${rows.length})` },
      ...Array.from(byKey.entries())
        .map(([id, label]) => ({ id, label }))
        .sort((a, b) => a.label.localeCompare(b.label))
    ];
  }, [rows]);

  const lineGroups = useMemo(() => {
    const groups = new Map<string, StockOnHandLineGroupData>();
    filteredRows.forEach(row => {
      const existing = groups.get(row.lineKey);
      if (existing) {
        existing.rows.push(row);
        existing.totalKg += row.totalKg;
      } else {
        groups.set(row.lineKey, {
          lineKey: row.lineKey,
          lineName: row.lineName,
          lineSource: row.lineSource,
          totalKg: row.totalKg,
          rows: [row]
        });
      }
    });
    return Array.from(groups.values()).sort((a, b) => a.lineName.localeCompare(b.lineName));
  }, [filteredRows]);

  const selectedRow: OnHandRow | null =
    rows.find(row => row.materialId === selectedId) || null;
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
            <h2 className="text-sm font-bold text-ink-primary">Saldo Stok On-Hand per Lini</h2>
            <p className="text-[11px] text-ink-secondary">
              Ringkasan 4 kolom per lini/area. Klik baris untuk melihat batch FIFO &amp; bin fisik.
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
            Log Inbound &amp; FIFO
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
        lineFilters={lineFilters}
        lineFilter={lineFilter}
        onLineFilterChange={setLineFilter}
        query={query}
        onQueryChange={setQuery}
      />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_260px] gap-3">
        <section className="bg-surface border border-border-subtle rounded-xl overflow-hidden">
          {lineGroups.map(group => (
            <StockOnHandLineGroup
              key={group.lineKey}
              group={group}
              onSelect={setSelectedId}
            />
          ))}
          {lineGroups.length === 0 && (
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
                  <span className="font-mono text-ink-rose tabular-nums">
                    {row.totalKg.toFixed(1)} kg
                  </span>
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
