import { Activity, Clock, History, Layers, PlayCircle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type PemakaianTab =
  | 'batch-order'
  | 'gantt-schedule'
  | 'batch-history'
  | 'material-history'
  | 'shift-activity';

const TABS: Array<{ id: PemakaianTab; label: string; icon: LucideIcon }> = [
  { id: 'batch-order', label: '1. Perintah Kerja WIP (BOM)', icon: PlayCircle },
  { id: 'gantt-schedule', label: '2. Gantt Chart Produksi WIP', icon: Activity },
  { id: 'batch-history', label: '', icon: Layers },
  { id: 'material-history', label: '4. Log Pemakaian Bahan Baku', icon: History },
  { id: 'shift-activity', label: '5. Log Aktivitas 3 Shift', icon: Clock }
];

interface PemakaianTabsProps {
  activeTab: PemakaianTab;
  onChange: (tab: PemakaianTab) => void;
  batchCount: number;
  showInlineGantt: boolean;
  onToggleInlineGantt: () => void;
}

export function PemakaianTabs({
  activeTab,
  onChange,
  batchCount,
  showInlineGantt,
  onToggleInlineGantt
}: PemakaianTabsProps) {
  return (
    <div className="bg-surface border border-border-subtle p-1.5 rounded-xl flex items-center justify-between gap-2 shadow-sm">
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
        {TABS.map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          const label =
            tab.id === 'batch-history'
              ? `3. Status Batch & Tangki WIP (${batchCount})`
              : tab.label;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange(tab.id)}
              className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition flex items-center gap-1.5 ${
                isActive
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'text-ink-secondary hover:text-ink-primary hover:bg-elevated'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'batch-order' && (
        <button
          type="button"
          onClick={onToggleInlineGantt}
          className={`hidden md:inline-flex min-h-[44px] items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition whitespace-nowrap shrink-0 ${
            showInlineGantt
              ? 'bg-cyan-500/15 border-cyan-500/40 text-brand'
              : 'bg-surface border-border-strong text-ink-secondary hover:text-ink-primary'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>{showInlineGantt ? 'Sembunyikan Gantt' : 'Tampilkan Gantt'}</span>
        </button>
      )}
    </div>
  );
}
