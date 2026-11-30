import React from 'react';
import {
  ON_HAND_AREA_LABELS,
  ON_HAND_LINE_SOURCE_LABELS,
  OnHandLineSource,
  OnHandRow
} from '../../../utils/onHand';
import { OnHandStatusBadge } from './StockOnHandDetailDrawer';

export interface StockOnHandLineGroupData {
  lineKey: string;
  lineName: string;
  lineSource: OnHandLineSource;
  totalKg: number;
  rows: OnHandRow[];
}

interface StockOnHandLineGroupProps {
  group: StockOnHandLineGroupData;
  onSelect: (materialId: string) => void;
}

function fifoSummary(row: OnHandRow): string {
  const lot = row.fifoNearest;
  if (!lot) return 'Saldo awal / tanpa lot aktif';
  const bin = lot.binCode ? ` · ${lot.binCode}` : '';
  return `${lot.receiptNumber} · ${lot.remainingBags} zak${bin}`;
}

export const StockOnHandLineGroup: React.FC<StockOnHandLineGroupProps> = ({ group, onSelect }) => (
  <section className="border-b border-border-subtle last:border-b-0">
    <div className="px-3 py-2.5 bg-elevated/70 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <h3 className="text-xs font-bold text-ink-primary truncate">{group.lineName}</h3>
        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface border border-border-subtle text-ink-secondary whitespace-nowrap">
          {ON_HAND_LINE_SOURCE_LABELS[group.lineSource]}
        </span>
      </div>
      <span className="font-mono font-bold text-ink-cyan tabular-nums text-xs">
        {group.totalKg.toFixed(2)} kg
      </span>
    </div>

    <table className="hidden md:table w-full text-left text-xs">
      <thead className="text-[10px] font-semibold text-ink-secondary">
        <tr>
          <th className="px-3 py-2">Nama / Kode Material</th>
          <th className="px-3 py-2">Area / Lini</th>
          <th className="px-3 py-2 text-right">Total On-Hand</th>
          <th className="px-3 py-2">Status / Batch FIFO Terdekat</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border-subtle">
        {group.rows.map(row => (
          <tr
            key={row.materialId}
            onClick={() => onSelect(row.materialId)}
            className="min-h-[44px] cursor-pointer hover:bg-elevated/60"
          >
            <td className="px-3 py-2.5">
              <span className="font-semibold text-ink-primary">{row.materialName}</span>
              <span className="block font-mono text-[10px] text-ink-cyan">{row.materialCode}</span>
            </td>
            <td className="px-3 py-2.5 text-ink-secondary">
              {row.areas.map(area => ON_HAND_AREA_LABELS[area.location]).join(' · ') || '-'}
              {row.fifoNearest?.binCode && (
                <span className="block text-[10px] text-ink-secondary">{row.fifoNearest.binCode}</span>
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
      {group.rows.map(row => (
        <button
          key={row.materialId}
          type="button"
          onClick={() => onSelect(row.materialId)}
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
            {row.fifoNearest?.binCode ? ` · ${row.fifoNearest.binCode}` : ''}
          </span>
          <div className="flex items-center justify-between gap-2">
            <OnHandStatusBadge status={row.status} />
            <span className="text-[10px] font-mono text-ink-secondary">{fifoSummary(row)}</span>
          </div>
        </button>
      ))}
    </div>
  </section>
);
