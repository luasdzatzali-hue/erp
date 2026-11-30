import React from 'react';
import { Search, X } from 'lucide-react';
import { OnHandArea } from '../../../utils/onHand';

export type OnHandAreaFilter = OnHandArea | 'ALL';
export type OnHandLineFilter = string;

export const AREA_FILTERS: Array<{ id: OnHandAreaFilter; label: string }> = [
  { id: 'ALL', label: 'Semua Area' },
  { id: 'CK', label: 'Central Kitchen' },
  { id: 'WINEROTO', label: 'Wineroto' },
  { id: 'STORAGE_TANK', label: 'Tangki Liquid' }
];

interface StockOnHandToolbarProps {
  materialCount: number;
  totalKg: number;
  lowStockCount: number;
  areaTotals: Record<OnHandArea, number>;
  areaFilter: OnHandAreaFilter;
  onAreaFilterChange: (filter: OnHandAreaFilter) => void;
  lineFilters: Array<{ id: OnHandLineFilter; label: string }>;
  lineFilter: OnHandLineFilter;
  onLineFilterChange: (filter: OnHandLineFilter) => void;
  query: string;
  onQueryChange: (query: string) => void;
}

export const StockOnHandToolbar: React.FC<StockOnHandToolbarProps> = ({
  materialCount,
  totalKg,
  lowStockCount,
  areaTotals,
  areaFilter,
  onAreaFilterChange,
  lineFilters,
  lineFilter,
  onLineFilterChange,
  query,
  onQueryChange
}) => (
  <>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
      <SummaryCard label="Total On-Hand" value={`${totalKg.toFixed(0)} kg`} accent="text-ink-cyan" />
      <SummaryCard label="Material" value={`${materialCount}`} accent="text-ink-primary" />
      <SummaryCard
        label="Perlu Perhatian"
        value={`${lowStockCount}`}
        accent={lowStockCount > 0 ? 'text-ink-rose' : 'text-ink-emerald'}
      />
      <SummaryCard
        label="CK / WNR"
        value={`${areaTotals.CK.toFixed(0)} / ${areaTotals.WINEROTO.toFixed(0)}`}
        accent="text-ink-emerald"
      />
    </div>

    <div className="bg-surface border border-border-subtle rounded-xl p-2.5 space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-[10px] font-mono uppercase text-ink-secondary shrink-0">Lini</span>
        <div className="flex gap-1 overflow-x-auto no-scrollbar">
          {lineFilters.map(filter => (
            <button
              key={filter.id}
              type="button"
              aria-pressed={lineFilter === filter.id}
              onClick={() => onLineFilterChange(filter.id)}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 border transition ${
                lineFilter === filter.id
                  ? 'bg-accent-primary text-accent-primary-foreground border-accent-primary'
                  : 'bg-canvas text-ink-secondary border-border-subtle hover:text-ink-primary'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
        <div className="flex gap-1 overflow-x-auto no-scrollbar">
          {AREA_FILTERS.map(filter => (
            <button
              key={filter.id}
              type="button"
              aria-pressed={areaFilter === filter.id}
              onClick={() => onAreaFilterChange(filter.id)}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 border transition ${
                areaFilter === filter.id
                  ? 'bg-accent-primary text-accent-primary-foreground border-accent-primary'
                  : 'bg-canvas text-ink-secondary border-border-subtle hover:text-ink-primary'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-72 sm:ml-auto">
          <Search className="w-3.5 h-3.5 text-accent-primary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={query}
            onChange={event => onQueryChange(event.target.value)}
            placeholder="Cari material / kode / lini..."
            className="min-h-[44px] w-full bg-canvas border border-border-subtle rounded-lg pl-8 pr-8 py-2 text-xs text-ink-primary placeholder:text-ink-secondary focus:outline-none focus:border-accent-primary"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange('')}
              aria-label="Hapus pencarian"
              className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center text-ink-secondary hover:text-ink-primary"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  </>
);

function SummaryCard({
  label,
  value,
  accent
}: {
  label: string;
  value: string;
  accent: string;
}) {
  return (
    <div className="bg-surface border border-border-subtle rounded-xl p-3 min-h-[44px]">
      <p className="text-[10px] text-ink-secondary">{label}</p>
      <p className={`text-sm font-bold font-mono tabular-nums ${accent}`}>{value}</p>
    </div>
  );
}
