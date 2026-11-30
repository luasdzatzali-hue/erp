import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Layers,
  Truck,
  Warehouse,
  X
} from 'lucide-react';
import {
  ON_HAND_AREA_LABELS,
  ON_HAND_LINE_SOURCE_LABELS,
  OnHandRow
} from '../../../utils/onHand';

interface StockOnHandDetailDrawerProps {
  row: OnHandRow | null;
  onClose: () => void;
  onOpenInbound: () => void;
  onOpenUsage: () => void;
}

export const StockOnHandDetailDrawer: React.FC<StockOnHandDetailDrawerProps> = ({
  row,
  onClose,
  onOpenInbound,
  onOpenUsage
}) => {
  if (!row) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Detail stok ${row.materialName}`}
        className="bg-surface border border-border-subtle rounded-t-2xl sm:rounded-2xl shadow-2xl w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto"
      >
        <div className="sticky top-0 z-10 bg-surface border-b border-border-subtle px-4 py-3 flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-mono text-ink-cyan font-bold">{row.materialCode}</p>
            <h3 className="text-sm font-bold text-ink-primary">{row.materialName}</h3>
            <p className="text-[11px] text-ink-secondary">
              {row.materialType} · Total {row.totalKg.toFixed(2)} kg
            </p>
            <p className="text-[11px] text-ink-cyan font-semibold">
              {row.lineName} · {ON_HAND_LINE_SOURCE_LABELS[row.lineSource]}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail stok"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-border-subtle text-ink-secondary hover:text-ink-primary hover:bg-elevated"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {row.areas.map(area => (
              <div
                key={area.location}
                className="bg-canvas border border-border-subtle rounded-xl p-3 min-h-[44px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-ink-secondary flex items-center gap-1.5">
                    <Warehouse className="w-3.5 h-3.5 text-accent-primary" />
                    {ON_HAND_AREA_LABELS[area.location]}
                  </span>
                  <span className="font-mono font-bold text-ink-primary tabular-nums">
                    {area.qtyKg.toFixed(2)} kg
                  </span>
                </div>
                {area.fifoNearest && (
                  <p className="text-[10px] text-ink-secondary mt-1 font-mono">
                    FIFO: {area.fifoNearest.receiptNumber} · {area.fifoNearest.date}
                  </p>
                )}
              </div>
            ))}
            {row.areas.length === 0 && (
              <p className="text-xs text-ink-secondary">Tidak ada stok aktif di area mana pun.</p>
            )}
          </div>

          <div className="bg-canvas border border-border-subtle rounded-xl overflow-hidden">
            <div className="px-3 py-2 border-b border-border-subtle flex items-center justify-between">
              <h4 className="text-xs font-bold text-ink-primary">Riwayat Batch FIFO Tersisa</h4>
              <span className="text-[10px] font-mono text-ink-secondary">
                {row.fifoLots.length} lot
              </span>
            </div>
            {row.fifoLots.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-elevated text-ink-secondary">
                    <tr>
                      <th className="px-3 py-2">No. Penerimaan</th>
                      <th className="px-3 py-2">Lot / Pallet</th>
                      <th className="px-3 py-2">Lini / Bin</th>
                      <th className="px-3 py-2 text-right">Sisa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {row.fifoLots.map(lot => (
                      <tr key={lot.palletId}>
                        <td className="px-3 py-2 font-mono text-ink-primary">
                          {lot.receiptNumber}
                          <span className="block text-[10px] text-ink-secondary">{lot.date}</span>
                        </td>
                        <td className="px-3 py-2 text-ink-primary">
                          {lot.label}
                          <span className="block text-[10px] text-ink-secondary">
                            {ON_HAND_AREA_LABELS[lot.location]}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-ink-secondary">
                          {lot.lineName || 'Belum ditempatkan'}
                          {lot.binCode && (
                            <span className="block font-mono text-[10px]">{lot.binCode}</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-ink-emerald">
                          {lot.remainingBags} zak · {lot.remainingKg.toFixed(2)} kg
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-3 py-4 text-[11px] text-ink-secondary">
                Belum ada lot penerimaan aktif. Sumber saldo berasal dari saldo awal administrator.
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={onOpenInbound}
              className="min-h-[44px] flex-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Truck className="w-3.5 h-3.5" />
              Lihat Log Inbound & FIFO
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onOpenUsage}
              className="min-h-[44px] flex-1 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <Layers className="w-3.5 h-3.5" />
              Buka Pemakaian WIP
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export function OnHandStatusBadge({ status }: { status: OnHandRow['status'] }) {
  if (status === 'KOSONG') {
    return <span className="text-[10px] font-semibold text-ink-secondary">KOSONG</span>;
  }
  if (status === 'MENIPIS') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-tint-rose text-ink-rose border border-tint-rose-border">
        <AlertTriangle className="w-3 h-3" />
        MENIPIS
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-tint-emerald text-ink-emerald border border-tint-emerald-border">
      <CheckCircle2 className="w-3 h-3" />
      AMAN
    </span>
  );
}
