import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Search, X } from 'lucide-react';
import { AppState, StorageLocation } from '../../../types';
import { buildReconciliationReport } from '../../../utils/reconciliationReport';

type AreaFilter = StorageLocation | 'ALL';

const AREA_FILTERS: Array<{ id: AreaFilter; label: string }> = [
  { id: 'ALL', label: 'Semua Area' },
  { id: 'CK', label: 'Central Kitchen' },
  { id: 'WINEROTO', label: 'Wineroto' },
  { id: 'STORAGE_TANK', label: 'Tangki Liquid' }
];

function formatKg(value: number): string {
  return `${value.toFixed(2)} kg`;
}

interface StockReconciliationPanelProps {
  state: AppState;
}

/**
 * Panel desktop multi-panel: tabel rekonsiliasi di kiri, drill-down movement
 * di kanan. Tidak ada modal bertumpuk dan semua kontrol >= 44px.
 */
export const StockReconciliationPanel: React.FC<StockReconciliationPanelProps> = ({ state }) => {
  const [query, setQuery] = useState('');
  const [areaFilter, setAreaFilter] = useState<AreaFilter>('ALL');
  const [onlyMismatch, setOnlyMismatch] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const report = useMemo(() => buildReconciliationReport(state), [state]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return report.rows.filter(row => {
      if (areaFilter !== 'ALL' && row.area !== areaFilter) return false;
      if (onlyMismatch && row.status !== 'SELISIH') return false;
      if (!needle) return true;
      return (
        row.materialName.toLowerCase().includes(needle) ||
        row.materialCode.toLowerCase().includes(needle) ||
        row.materialId.toLowerCase().includes(needle)
      );
    });
  }, [report.rows, query, areaFilter, onlyMismatch]);

  const selected = useMemo(
    () => rows.find(row => `${row.materialId}::${row.area}::${row.lineId ?? ''}` === selectedKey) ?? null,
    [rows, selectedKey]
  );

  return (
    <section aria-label="Rekonsiliasi stok" className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="bg-surface border border-border-subtle rounded-xl p-3">
          <p className="text-[10px] uppercase tracking-wide text-ink-secondary">Baris Rekonsiliasi</p>
          <p className="text-xl font-semibold text-ink-primary tabular-nums">{report.rows.length}</p>
        </div>
        <div className="bg-surface border border-border-subtle rounded-xl p-3">
          <p className="text-[10px] uppercase tracking-wide text-ink-secondary">Saldo vs Lot · Selisih</p>
          <p
            className={`text-xl font-semibold tabular-nums ${
              report.mismatchCount > 0 ? 'text-ink-rose' : 'text-ink-emerald'
            }`}
          >
            {report.mismatchCount}
          </p>
        </div>
        <div className="bg-surface border border-border-subtle rounded-xl p-3">
          <p className="text-[10px] uppercase tracking-wide text-ink-secondary">Total Delta</p>
          <p className="text-xl font-semibold text-ink-primary tabular-nums">
            {formatKg(report.totalDeltaKg)}
          </p>
        </div>
      </div>

      <div className="bg-surface border border-border-subtle rounded-xl p-2.5 space-y-2">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono uppercase text-ink-secondary shrink-0">Area</span>
          <div className="flex gap-1 overflow-x-auto no-scrollbar">
            {AREA_FILTERS.map(filter => (
              <button
                key={filter.id}
                type="button"
                aria-pressed={areaFilter === filter.id}
                onClick={() => setAreaFilter(filter.id)}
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
        </div>
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
          <label className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-secondary" />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Cari material atau kode…"
              className="w-full min-h-[44px] pl-9 pr-9 rounded-lg bg-canvas border border-border-subtle text-[12px] text-ink-primary placeholder:text-ink-secondary focus:outline-none focus:border-accent-primary"
            />
            {query && (
              <button
                type="button"
                aria-label="Hapus pencarian"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] grid place-items-center rounded-lg text-ink-secondary hover:text-ink-primary"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </label>
          <button
            type="button"
            aria-pressed={onlyMismatch}
            onClick={() => setOnlyMismatch(value => !value)}
            className={`min-h-[44px] px-3 py-2 rounded-lg text-[11px] font-semibold border whitespace-nowrap transition ${
              onlyMismatch
                ? 'bg-ink-rose/15 border-ink-rose/40 text-ink-rose'
                : 'bg-canvas border-border-subtle text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Hanya Selisih ({report.mismatchCount})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)] gap-3">
        <div className="bg-surface border border-border-subtle rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead className="bg-canvas text-ink-secondary uppercase tracking-wide">
                <tr>
                  <th className="text-left px-3 py-2">Material</th>
                  <th className="text-left px-3 py-2">Area / Lini</th>
                  <th className="text-right px-3 py-2">Saldo</th>
                  <th className="text-right px-3 py-2">Lot</th>
                  <th className="text-right px-3 py-2">Delta</th>
                  <th className="text-left px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => {
                  const key = `${row.materialId}::${row.area}::${row.lineId ?? ''}`;
                  const active = key === selectedKey;
                  return (
                    <tr
                      key={key}
                      onClick={() => setSelectedKey(active ? null : key)}
                      tabIndex={0}
                      role="button"
                      aria-pressed={active}
                      onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelectedKey(active ? null : key);
                        }
                      }}
                      className={`cursor-pointer border-t border-border-subtle transition ${
                        active ? 'bg-accent-primary/10' : 'hover:bg-canvas'
                      }`}
                    >
                      <td className="px-3 py-2">
                        <span className="block font-semibold text-ink-primary">{row.materialName}</span>
                        <span className="block font-mono text-[10px] text-ink-secondary">{row.materialCode}</span>
                      </td>
                      <td className="px-3 py-2 text-ink-secondary">
                        {row.area}
                        {row.lineId ? ` · ${row.lineId}` : ''}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-ink-primary">{formatKg(row.balanceKg)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-ink-primary">{formatKg(row.lotKg)}</td>
                      <td
                        className={`px-3 py-2 text-right tabular-nums font-semibold ${
                          row.status === 'SELISIH' ? 'text-ink-rose' : 'text-ink-emerald'
                        }`}
                      >
                        {formatKg(row.deltaKg)}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold ${
                            row.status === 'SELISIH'
                              ? 'bg-ink-rose/15 text-ink-rose'
                              : 'bg-ink-emerald/15 text-ink-emerald'
                          }`}
                        >
                          {row.status === 'SELISIH' ? (
                            <AlertTriangle className="w-3 h-3" />
                          ) : (
                            <CheckCircle2 className="w-3 h-3" />
                          )}
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-ink-secondary">
                      Tidak ada baris yang cocok dengan filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <aside className="bg-surface border border-border-subtle rounded-xl p-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-[12px] font-semibold text-ink-primary">Drill-down Movement</h3>
            {selected && (
              <button
                type="button"
                onClick={() => setSelectedKey(null)}
                aria-label="Tutup drill-down"
                className="min-w-[44px] min-h-[44px] grid place-items-center rounded-lg text-ink-secondary hover:text-ink-primary"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {!selected ? (
            <p className="text-[11px] text-ink-secondary leading-relaxed">
              Pilih baris pada tabel untuk melihat movement yang menyusun saldo dan lot area tersebut.
            </p>
          ) : (
            <div className="space-y-2">
              <p className="text-[11px] text-ink-secondary">
                <span className="font-semibold text-ink-primary">{selected.materialName}</span> · {selected.area}
                {selected.lineId ? ` · ${selected.lineId}` : ''} ·{' '}
                <span className={selected.status === 'SELISIH' ? 'text-ink-rose' : 'text-ink-emerald'}>
                  delta {formatKg(selected.deltaKg)}
                </span>
              </p>
              <div className="max-h-[420px] overflow-y-auto divide-y divide-border-subtle rounded-lg border border-border-subtle">
                {selected.movements.length === 0 ? (
                  <p className="px-3 py-4 text-[11px] text-ink-secondary">Tidak ada movement pada filter ini.</p>
                ) : (
                  selected.movements.map(item => (
                    <div key={item.movementId} className="px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-ink-primary">{item.type}</span>
                        <span
                          className={`text-[11px] tabular-nums ${
                            item.qtyKgSigned >= 0 ? 'text-ink-emerald' : 'text-ink-rose'
                          }`}
                        >
                          {item.qtyKgSigned >= 0 ? '+' : ''}
                          {formatKg(item.qtyKgSigned)}
                        </span>
                      </div>
                      <p className="font-mono text-[10px] text-ink-secondary truncate">{item.movementId}</p>
                      <p className="text-[10px] text-ink-secondary">
                        {item.date} · Shift {item.shift ?? '-'} · {item.fromArea ?? '—'} → {item.toArea ?? '—'}
                      </p>
                      {item.notes && <p className="text-[10px] text-ink-secondary line-clamp-2">{item.notes}</p>}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
};
