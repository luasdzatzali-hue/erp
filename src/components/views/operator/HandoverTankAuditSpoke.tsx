import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Cylinder,
  History,
  Lock,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck
} from 'lucide-react';
import { useErp } from '../../../context/ErpContext';
import type { TankAuditAndHandoverResult } from '../../../hooks/useProductionTransactions';
import {
  ProductionLine,
  TankAuditReasonCategory,
  WipTank
} from '../../../types';
import { validateTankLineCompatibility } from '../../../utils/bomExplosionEngine';
import { summarizeShiftTankAuditVariance } from '../../../utils/oeeEngine';
import { resolveSkuBomNodes } from '../../../utils/recipeParser';
import { getShiftPeriodInfo, SHIFTS_CONFIG } from '../../../utils/shifts';
import { OperatorSpokeWrapper } from './OperatorSpokeWrapper';

interface HandoverTankAuditSpokeProps {
  selectedLine: ProductionLine | null;
  onBack: () => void;
}

interface TankAuditDraftRow {
  physicalInput: string;
  reasonCategory: TankAuditReasonCategory;
  notes: string;
}

const REASON_OPTIONS: { value: TankAuditReasonCategory; label: string }[] = [
  { value: 'PHYSICAL_OPNAME', label: 'Opname Fisik' },
  { value: 'WALL_RESIDUE', label: 'Sisa Dinding' },
  { value: 'VALVE_LEAK_SPILL', label: 'Bocor / Tumpah' },
  { value: 'SENSOR_DRIFT_DIPSTICK', label: 'Koreksi Dipstick' },
  { value: 'QC_SCRAP_DRAIN', label: 'Drain / Scrap QC' },
  { value: 'CARRYOVER_SURPLUS', label: 'Surplus Carryover' }
];

const CHECKLIST_DEFINITIONS = [
  {
    key: 'dipstickVerified' as const,
    label: 'Level fisik (dipstick / sight-glass) seluruh tangki Holding & Storage telah dicek'
  },
  {
    key: 'valvesCleanVerified' as const,
    label: 'Kondisi valve transfer, pipa penghubung & kebersihan area CIP tangki dalam kondisi aman'
  },
  {
    key: 'shiftRunBriefed' as const,
    label: 'Status batch WIP aktif & rencana target line sudah diserahterimakan ke operator penerus'
  }
];

function buildInitialDrafts(tanks: WipTank[]): Record<string, TankAuditDraftRow> {
  const map: Record<string, TankAuditDraftRow> = {};
  for (const t of tanks) {
    map[t.id] = {
      physicalInput: String(Math.round((Number(t.currentLevelKg) || 0) * 100) / 100),
      reasonCategory: 'PHYSICAL_OPNAME',
      notes: ''
    };
  }
  return map;
}

function clampLevel(val: number, maxCapacity: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(maxCapacity, Math.round(val * 100) / 100));
}

export const HandoverTankAuditSpoke: React.FC<HandoverTankAuditSpokeProps> = ({
  selectedLine,
  onBack
}) => {
  const {
    state,
    liveOeeSummary,
    liveOeeByLineId,
    handleTankPhysicalAuditAndHandover,
    getEffectiveRoleForState,
    showToast
  } = useErp();

  const effectiveRole = getEffectiveRoleForState(state);
  const isReadOnly = effectiveRole.isManagement;
  const currentPeriod = useMemo(() => getShiftPeriodInfo(new Date()), []);
  const currentShiftCfg = SHIFTS_CONFIG[currentPeriod.shift];
  const nextShiftCfg = SHIFTS_CONFIG[currentPeriod.nextShift];

  const [filterMode, setFilterMode] = useState<'ALL' | 'HOLDING_TANK' | 'STORAGE_TANK' | 'VARIANCE'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [draftByTankId, setDraftByTankId] = useState<Record<string, TankAuditDraftRow>>(() =>
    buildInitialDrafts(state.master.tanks)
  );

  // Sync newly added tanks into draft map without overwriting active edits on existing tanks
  useEffect(() => {
    setDraftByTankId(prev => {
      let changed = false;
      const next = { ...prev };
      for (const tank of state.master.tanks) {
        if (!next[tank.id]) {
          changed = true;
          next[tank.id] = {
            physicalInput: String(Math.round((Number(tank.currentLevelKg) || 0) * 100) / 100),
            reasonCategory: 'PHYSICAL_OPNAME',
            notes: ''
          };
        }
      }
      return changed ? next : prev;
    });
  }, [state.master.tanks]);

  const [outgoingOperatorName, setOutgoingOperatorName] = useState<string>(
    () =>
      state.currentSession?.name ||
      state.currentAdminUser?.displayName ||
      'Operator Shift Aktif'
  );
  const [incomingOperatorName, setIncomingOperatorName] = useState<string>('');
  const [handoverNotes, setHandoverNotes] = useState<string>('');
  const [checklistState, setChecklistState] = useState({
    dipstickVerified: true,
    valvesCleanVerified: true,
    shiftRunBriefed: false
  });
  const [lastResult, setLastResult] = useState<TankAuditAndHandoverResult | null>(null);

  const activeRunningLines = useMemo(() => {
    const runs = state.activeSkuRuns || (state.activeSkuRun ? [state.activeSkuRun] : []);
    return runs.filter(r => r.isRunning);
  }, [state.activeSkuRuns, state.activeSkuRun]);

  // Registered active operators prioritized by nextShift for quick-pick
  const incomingOperatorCandidates = useMemo(() => {
    const activeOps = (state.registeredOperators || []).filter(o => o.status === 'ACTIVE');
    return [...activeOps].sort((a, b) => {
      const aMatch = a.assignedShift === currentPeriod.nextShift ? 0 : 1;
      const bMatch = b.assignedShift === currentPeriod.nextShift ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return a.name.localeCompare(b.name);
    });
  }, [state.registeredOperators, currentPeriod.nextShift]);

  const wipById = useMemo(
    () => new Map(state.master.wips.map(w => [w.id, w])),
    [state.master.wips]
  );

  const targetLineSkuRun = useMemo(() => {
    const runs = state.activeSkuRuns || (state.activeSkuRun ? [state.activeSkuRun] : []);
    if (selectedLine?.id) {
      const exactRunning = runs.find(r => r.lineId === selectedLine.id && r.isRunning && r.skuId);
      if (exactRunning) return exactRunning;
      const exactRun = runs.find(r => r.lineId === selectedLine.id && r.skuId);
      if (exactRun) return exactRun;
    }
    return activeRunningLines.find(r => r.skuId) || runs.find(r => r.skuId) || null;
  }, [state.activeSkuRuns, state.activeSkuRun, selectedLine?.id, activeRunningLines]);

  const activeLineBomNodes = useMemo(() => {
    if (!targetLineSkuRun?.skuId) return [];
    return resolveSkuBomNodes(targetLineSkuRun.skuId, state.master);
  }, [targetLineSkuRun?.skuId, state.master]);

  const computedTankRows = useMemo(() => {
    return state.master.tanks.map(tank => {
      const draft = draftByTankId[tank.id] || {
        physicalInput: String(tank.currentLevelKg || 0),
        reasonCategory: 'PHYSICAL_OPNAME' as TankAuditReasonCategory,
        notes: ''
      };
      const parsedRaw = parseFloat(draft.physicalInput);
      const isValidNumber = draft.physicalInput.trim() !== '' && Number.isFinite(parsedRaw);
      const isOutOfRange = isValidNumber && (parsedRaw < 0 || parsedRaw > tank.capacityKg);
      const physicalKg = isValidNumber ? clampLevel(parsedRaw, tank.capacityKg) : tank.currentLevelKg;
      const systemKg = Math.round((Number(tank.currentLevelKg) || 0) * 1000) / 1000;
      const deltaKg = Math.round((physicalKg - systemKg) * 1000) / 1000;
      const fillPct = tank.capacityKg > 0 ? Math.min(100, Math.round((physicalKg / tank.capacityKg) * 100)) : 0;
      const bomCompatibility =
        activeLineBomNodes.length > 0
          ? validateTankLineCompatibility(tank.id, activeLineBomNodes, {
              tanks: state.master.tanks,
              wips: state.master.wips
            })
          : null;

      return {
        tank,
        wip: tank.assignedWipId ? wipById.get(tank.assignedWipId) : undefined,
        draft,
        isValidNumber,
        isOutOfRange,
        physicalKg,
        systemKg,
        deltaKg,
        fillPct,
        bomCompatibility
      };
    });
  }, [state.master.tanks, state.master.wips, draftByTankId, wipById, activeLineBomNodes]);

  const filteredTankRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return computedTankRows.filter(row => {
      if (filterMode === 'HOLDING_TANK' && row.tank.type !== 'HOLDING_TANK') return false;
      if (filterMode === 'STORAGE_TANK' && row.tank.type !== 'STORAGE_TANK') return false;
      if (filterMode === 'VARIANCE' && Math.abs(row.deltaKg) < 0.001) return false;
      if (!q) return true;
      return (
        row.tank.code.toLowerCase().includes(q) ||
        row.tank.name.toLowerCase().includes(q) ||
        (row.wip?.name || '').toLowerCase().includes(q) ||
        (row.wip?.code || '').toLowerCase().includes(q)
      );
    });
  }, [computedTankRows, filterMode, searchQuery]);

  const formTotals = useMemo(() => {
    let totalSystemKg = 0;
    let totalPhysicalKg = 0;
    let shrinkageKg = 0;
    let surplusKg = 0;
    let varianceCount = 0;
    let invalidCount = 0;

    for (const row of computedTankRows) {
      if (!row.isValidNumber || row.isOutOfRange) invalidCount++;
      totalSystemKg += row.systemKg;
      totalPhysicalKg += row.physicalKg;
      if (Math.abs(row.deltaKg) >= 0.001) {
        varianceCount++;
        if (row.deltaKg < 0) shrinkageKg += Math.abs(row.deltaKg);
        else surplusKg += row.deltaKg;
      }
    }

    return {
      totalSystemKg: Math.round(totalSystemKg * 100) / 100,
      totalPhysicalKg: Math.round(totalPhysicalKg * 100) / 100,
      netVarianceKg: Math.round((totalPhysicalKg - totalSystemKg) * 100) / 100,
      shrinkageKg: Math.round(shrinkageKg * 100) / 100,
      surplusKg: Math.round(surplusKg * 100) / 100,
      varianceCount,
      invalidCount
    };
  }, [computedTankRows]);

  const recordedShiftAuditSummary = useMemo(
    () =>
      summarizeShiftTankAuditVariance(
        state,
        currentPeriod.operationalDate,
        currentPeriod.shift,
        selectedLine?.id
      ),
    [state, currentPeriod.operationalDate, currentPeriod.shift, selectedLine?.id]
  );

  const scopedOee = selectedLine ? liveOeeByLineId[selectedLine.id] : undefined;
  const activeOeePct = scopedOee?.oeeScore ?? liveOeeSummary.oeeScore;
  const activeQualityPct = scopedOee?.quality ?? liveOeeSummary.quality;
  const currentReducedYieldKg =
    scopedOee?.sixBigLossesBreakdown.reducedYield.lossKg ??
    liveOeeSummary.sixBigLossesBreakdown.reducedYield.lossKg;
  const stdBomKgPerCarton = scopedOee?.standardBomKgPerCarton || 0.5;
  const pendingEquivCartonsLoss =
    formTotals.shrinkageKg > 0 && stdBomKgPerCarton > 0
      ? Math.round((formTotals.shrinkageKg / stdBomKgPerCarton) * 10) / 10
      : 0;

  const recentCalibrationLogs = useMemo(
    () =>
      (state.transactions.tankLogs || [])
        .filter(tl => tl.type === 'CALIBRATION')
        .slice(0, 8),
    [state.transactions.tankLogs]
  );

  const recentHandoverAuditLogs = useMemo(
    () =>
      (state.auditLogs || [])
        .filter(a => a.module === 'SHIFT_HANDOVER')
        .slice(0, 6),
    [state.auditLogs]
  );

  const updateTankDraft = (tankId: string, patch: Partial<TankAuditDraftRow>) => {
    setDraftByTankId(prev => {
      const existing = prev[tankId] || {
        physicalInput: '0',
        reasonCategory: 'PHYSICAL_OPNAME' as TankAuditReasonCategory,
        notes: ''
      };
      return {
        ...prev,
        [tankId]: {
          ...existing,
          ...patch
        }
      };
    });
  };

  const handleAdjustTankLevel = (tank: WipTank, nextVal: number) => {
    const clamped = clampLevel(nextVal, tank.capacityKg);
    const delta = clamped - tank.currentLevelKg;
    setDraftByTankId(prev => {
      const existing = prev[tank.id] || {
        physicalInput: String(clamped),
        reasonCategory: 'PHYSICAL_OPNAME' as TankAuditReasonCategory,
        notes: ''
      };
      let nextReason = existing.reasonCategory;
      if (delta > 0.001 && existing.reasonCategory === 'PHYSICAL_OPNAME') {
        nextReason = 'CARRYOVER_SURPLUS';
      } else if (delta < -0.001 && existing.reasonCategory === 'CARRYOVER_SURPLUS') {
        nextReason = 'WALL_RESIDUE';
      }
      return {
        ...prev,
        [tank.id]: {
          ...existing,
          physicalInput: String(clamped),
          reasonCategory: nextReason
        }
      };
    });
  };

  const handleResetAllToSystem = () => {
    setDraftByTankId(buildInitialDrafts(state.master.tanks));
    showToast('Semua input level fisik dikembalikan sesuai saldo sistem.');
  };

  const handleSubmit = (executeShiftHandover: boolean) => {
    if (isReadOnly) {
      showToast('Akun Management bersifat Read-Only.', true);
      return;
    }
    if (formTotals.invalidCount > 0) {
      showToast('Periksa kembali angka level fisik tangki yang melebihi kapasitas atau tidak valid.', true);
      return;
    }

    const checklistSummary = CHECKLIST_DEFINITIONS.filter(c => checklistState[c.key]).map(
      c => c.label
    );

    const result = handleTankPhysicalAuditAndHandover({
      dateStr: currentPeriod.operationalDate,
      shift: currentPeriod.shift,
      lineId: selectedLine?.id,
      outgoingOperatorName,
      incomingOperatorName: incomingOperatorName.trim(),
      executeShiftHandover,
      checklistItems: checklistSummary,
      handoverNotes: handoverNotes.trim(),
      tankAudits: computedTankRows.map(r => ({
        tankId: r.tank.id,
        physicalLevelKg: r.physicalKg,
        reasonCategory: r.draft.reasonCategory,
        notes: r.draft.notes
      }))
    });

    setLastResult(result);

    if (result.success) {
      // Sync baseline system levels into draft inputs so delta becomes 0 immediately
      setDraftByTankId(prev => {
        const next: Record<string, TankAuditDraftRow> = {};
        for (const row of computedTankRows) {
          next[row.tank.id] = {
            physicalInput: String(row.physicalKg),
            reasonCategory: prev[row.tank.id]?.reasonCategory || 'PHYSICAL_OPNAME',
            notes: ''
          };
        }
        return next;
      });
      if (executeShiftHandover) {
        setHandoverNotes('');
      }
    }
  };

  return (
    <OperatorSpokeWrapper
      title="Handover & Audit Fisik Tangki WIP"
      subtitle="Opname level aktual tangki adonan/krim, serah terima shift & sinkronisasi Reduced Yield OEE"
      badgeText={`${currentShiftCfg.shortLabel} → ${nextShiftCfg.shortLabel}`}
      onBack={onBack}
      rightAction={
        <button
          type="button"
          onClick={handleResetAllToSystem}
          disabled={isReadOnly}
          className="min-h-[44px] px-3 rounded-xl bg-elevated hover:bg-canvas border border-border-strong text-xs font-bold text-ink-primary disabled:opacity-50 transition active:scale-95 whitespace-nowrap shrink-0"
        >
          Samakan ke Sistem
        </button>
      }
    >
      {isReadOnly && (
        <div className="p-4 rounded-xl bg-tint-amber border border-tint-amber-border flex items-center gap-3 text-xs text-ink-amber">
          <Lock className="w-5 h-5 shrink-0" />
          <span>
            Mode pratinjau Read-Only (Management): Anda dapat melihat status tangki dan riwayat audit, tetapi perubahan stok &amp; handover shift dinonaktifkan.
          </span>
        </div>
      )}

      {lastResult && (
        <div
          className={`p-4 rounded-xl border flex items-start justify-between gap-3 text-xs sm:text-sm ${
            lastResult.success
              ? 'bg-tint-emerald border-tint-emerald-border text-ink-emerald'
              : 'bg-tint-rose border-tint-rose-border text-ink-rose'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {lastResult.success ? (
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-bold">{lastResult.message}</div>
              {lastResult.success && (
                <div className="text-xs opacity-90 mt-0.5 font-mono tabular-nums">
                  {lastResult.auditedCount} tangki diaudit · {lastResult.varianceCount} log kalibrasi dikirim ke Audit Trail &amp; OEE Snapshot
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLastResult(null)}
            className="text-xs font-bold underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* KPI STRIP: SYSTEM VS PHYSICAL & OEE REDUCED YIELD LINK */}
      <section
        aria-label="Ringkasan Audit Tangki & Dampak OEE"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
      >
        <div className="p-4 rounded-2xl bg-surface border border-border-subtle space-y-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary flex items-center gap-1.5">
            <Scale className="w-3.5 h-3.5 text-brand" />
            <span>Total Sistem vs Fisik</span>
          </span>
          <div className="flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-xl font-extrabold text-ink-primary">
              {formTotals.totalPhysicalKg.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg
            </span>
            <span className="text-xs text-ink-secondary">
              / {formTotals.totalSystemKg.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg
            </span>
          </div>
          <div className="text-xs font-mono tabular-nums text-ink-secondary">
            {state.master.tanks.length} tangki terdaftar · {formTotals.varianceCount} berbeda
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-surface border border-border-subtle space-y-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-ink-amber" />
            <span>Selisih Input (Susut / Surplus)</span>
          </span>
          <div
            className={`text-xl font-extrabold font-mono tabular-nums ${
              formTotals.netVarianceKg < -0.001
                ? 'text-ink-rose'
                : formTotals.netVarianceKg > 0.001
                ? 'text-ink-emerald'
                : 'text-ink-primary'
            }`}
          >
            {formTotals.netVarianceKg >= 0 ? '+' : ''}
            {formTotals.netVarianceKg.toFixed(2)} kg
          </div>
          <div className="text-xs text-ink-secondary font-mono tabular-nums">
            Susut: -{formTotals.shrinkageKg.toFixed(2)} kg · Surplus: +{formTotals.surplusKg.toFixed(2)} kg
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-surface border border-border-subtle space-y-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-ink-emerald" />
            <span>Dampak Quality &amp; OEE</span>
          </span>
          <div className="flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-xl font-extrabold text-brand">
              Quality {activeQualityPct.toFixed(1)}%
            </span>
            <span className="text-xs text-ink-secondary">
              (OEE {activeOeePct.toFixed(1)}%)
            </span>
          </div>
          <div className="text-xs text-ink-secondary font-mono tabular-nums">
            {formTotals.shrinkageKg > 0
              ? `Susut baru ≈ -${pendingEquivCartonsLoss} ktn Reduced Yield`
              : `Reduced Yield shift: ${currentReducedYieldKg.toFixed(1)} kg (Audit: ${recordedShiftAuditSummary.totalShrinkageKg.toFixed(1)} kg)`}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-surface border border-border-subtle space-y-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary flex items-center gap-1.5">
            <ClipboardCheck className="w-3.5 h-3.5 text-brand" />
            <span>Transisi Handover Shift</span>
          </span>
          <div className="flex items-center gap-2 text-lg font-extrabold font-mono text-ink-primary">
            <span className="text-ink-emerald">S{currentPeriod.shift}</span>
            <ArrowRight className="w-4 h-4 text-ink-secondary" />
            <span className="text-brand">S{currentPeriod.nextShift}</span>
          </div>
          <div className="text-xs text-ink-secondary truncate">
            {activeRunningLines.length > 0
              ? `${activeRunningLines.length} line aktif akan diteruskan`
              : state.lastShiftHandover
              ? `Terakhir: S${state.lastShiftHandover.fromShift}→S${state.lastShiftHandover.toShift} (${state.lastShiftHandover.incomingOperatorName || '-'})`
              : 'Belum ada handover shift tercatat'}
          </div>
        </div>
      </section>

      {/* SECTION A: AUDIT FISIK LEVEL TANGKI WIP */}
      <section className="bg-surface border border-border-subtle rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-ink-primary flex items-center gap-2">
              <Cylinder className="w-4 h-4 text-brand" />
              <span>1. Audit Fisik Level Tangki WIP (Dipstick / Load-Cell)</span>
            </h3>
            <p className="text-xs text-ink-secondary mt-0.5">
              Masukkan berat aktual setiap tangki. Selisih negatif (susut) otomatis masuk ke kategori Reduced Yield pada perhitungan OEE Shift.
            </p>
            {targetLineSkuRun && (
              <div className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-tint-cyan border border-tint-cyan-border text-[11px] font-mono text-brand">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  Interlock BOM Aktif ({targetLineSkuRun.lineName || 'Line'}):{' '}
                  <strong>{targetLineSkuRun.skuName}</strong>
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'ALL', label: `Semua (${computedTankRows.length})` },
                {
                  id: 'HOLDING_TANK',
                  label: `Holding (${computedTankRows.filter(r => r.tank.type === 'HOLDING_TANK').length})`
                },
                {
                  id: 'STORAGE_TANK',
                  label: `Storage (${computedTankRows.filter(r => r.tank.type === 'STORAGE_TANK').length})`
                },
                { id: 'VARIANCE', label: `Selisih (${formTotals.varianceCount})` }
              ] as const
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border transition ${
                  filterMode === tab.id
                    ? 'bg-cyan-600 border-cyan-500 text-white'
                    : 'bg-canvas border-border-subtle text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-ink-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Cari kode tangki, nama tangki, atau nama WIP adonan/krim..."
            className="min-h-[48px] w-full pl-10 pr-4 rounded-xl bg-canvas border border-border-strong text-sm text-ink-primary placeholder:text-ink-secondary focus:outline-none focus:border-cyan-500"
          />
        </div>

        {filteredTankRows.length === 0 ? (
          <div className="p-6 text-center rounded-xl bg-canvas border border-border-subtle text-xs text-ink-secondary">
            Tidak ada tangki WIP yang sesuai filter saat ini.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredTankRows.map(row => {
              const { tank, wip, draft, deltaKg, fillPct, isOutOfRange, isValidNumber } = row;
              const hasVariance = Math.abs(deltaKg) >= 0.001;
              const isShrinkage = deltaKg <= -0.001;
              const isSurplus = deltaKg >= 0.001;

              return (
                <div
                  key={tank.id}
                  className={`p-4 rounded-2xl border space-y-3 transition ${
                    isOutOfRange || !isValidNumber
                      ? 'bg-tint-rose border-rose-500'
                      : isShrinkage
                      ? 'bg-canvas border-amber-500/70'
                      : isSurplus
                      ? 'bg-canvas border-cyan-500/70'
                      : 'bg-canvas border-border-subtle'
                  }`}
                >
                  {/* Tank Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded-md bg-elevated border border-border-strong text-brand">
                          {tank.code}
                        </span>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
                          {tank.type === 'HOLDING_TANK' ? 'Holding Tank' : 'Storage Tank'}
                        </span>
                        <span className="text-[11px] font-mono text-ink-secondary">
                          Kap. {tank.capacityKg.toLocaleString('id-ID')} kg
                        </span>
                      </div>
                      <h4 className="text-sm sm:text-base font-extrabold text-ink-primary truncate mt-1">
                        {tank.name}
                      </h4>
                      <div className="text-xs text-ink-secondary truncate">
                        WIP: {wip ? `${wip.code} · ${wip.name}` : 'Belum terikat WIP'}
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-lg font-mono text-xs font-extrabold tabular-nums whitespace-nowrap shrink-0 border ${
                        isShrinkage
                          ? 'bg-tint-rose border-tint-rose-border text-ink-rose'
                          : isSurplus
                          ? 'bg-tint-emerald border-tint-emerald-border text-ink-emerald'
                          : 'bg-elevated border-border-subtle text-ink-secondary'
                      }`}
                    >
                      {hasVariance
                        ? `${deltaKg > 0 ? '+' : ''}${deltaKg.toFixed(2)} kg`
                        : 'SESUAI'}
                    </span>
                  </div>

                  {/* BOM Line Tank Compatibility Interlock Badge */}
                  {row.bomCompatibility && (
                    <div
                      className={`px-2.5 py-1.5 rounded-xl border text-[11px] flex items-center justify-between gap-2 ${
                        row.bomCompatibility.isCompatible
                          ? 'bg-tint-emerald border-tint-emerald-border text-ink-emerald'
                          : 'bg-tint-rose border-tint-rose-border text-ink-rose'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {row.bomCompatibility.isCompatible ? (
                          <ShieldCheck className="w-4 h-4 shrink-0" />
                        ) : (
                          <ShieldAlert className="w-4 h-4 shrink-0" />
                        )}
                        <span className="font-mono font-extrabold whitespace-nowrap">
                          {row.bomCompatibility.isCompatible
                            ? 'SESUAI BOM LINE'
                            : 'PERINGATAN: SKU TIDAK COCOK'}
                        </span>
                      </div>
                      <span className="text-[10px] opacity-90 truncate" title={row.bomCompatibility.message}>
                        {row.bomCompatibility.isCompatible
                          ? row.bomCompatibility.matchedWipNode?.itemName || 'Tervalidasi'
                          : row.bomCompatibility.message}
                      </span>
                    </div>
                  )}

                  {/* Progress & Comparison */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-ink-secondary">
                        Saldo Sistem:{' '}
                        <strong className="text-ink-primary">{row.systemKg.toFixed(2)} kg</strong>
                      </span>
                      <span className="text-ink-secondary">Isi Fisik: {fillPct}%</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-elevated overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isShrinkage
                            ? 'bg-amber-500'
                            : isSurplus
                            ? 'bg-cyan-500'
                            : 'bg-emerald-500'
                        }`}
                        style={{ width: `${Math.max(2, fillPct)}%` }}
                      />
                    </div>
                  </div>

                  {/* Numeric Input & Touch Quick Nudges */}
                  <div className="space-y-2">
                    <label
                      htmlFor={`tank-audit-input-${tank.id}`}
                      className="block text-[11px] font-bold uppercase tracking-wider text-ink-secondary"
                    >
                      Level Fisik Aktual (kg)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id={`tank-audit-input-${tank.id}`}
                        type="number"
                        step="0.1"
                        min={0}
                        max={tank.capacityKg}
                        disabled={isReadOnly}
                        value={draft.physicalInput}
                        onChange={e => updateTankDraft(tank.id, { physicalInput: e.target.value })}
                        className="min-h-[48px] flex-1 px-3.5 rounded-xl bg-surface border border-border-strong font-mono text-base font-extrabold text-ink-primary tabular-nums focus:outline-none focus:border-cyan-500 disabled:opacity-60"
                      />
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onClick={() => handleAdjustTankLevel(tank, tank.currentLevelKg)}
                        className="min-h-[48px] px-3 rounded-xl bg-elevated hover:bg-surface border border-border-strong text-xs font-bold text-ink-primary disabled:opacity-50 whitespace-nowrap shrink-0 transition active:scale-95"
                      >
                        Sesuai
                      </button>
                    </div>

                    <div className="grid grid-cols-5 gap-1.5">
                      {[
                        { label: '-10', val: row.physicalKg - 10 },
                        { label: '-1', val: row.physicalKg - 1 },
                        { label: '+1', val: row.physicalKg + 1 },
                        { label: '+10', val: row.physicalKg + 10 },
                        { label: '0 kg', val: 0 }
                      ].map(btn => (
                        <button
                          key={btn.label}
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => handleAdjustTankLevel(tank, btn.val)}
                          className="min-h-[40px] rounded-lg bg-elevated hover:bg-surface border border-border-subtle font-mono text-xs font-bold text-ink-primary disabled:opacity-50 transition active:scale-95"
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>

                    {isOutOfRange && (
                      <p className="text-xs font-semibold text-ink-rose">
                        Nilai harus berada di antara 0 kg dan {tank.capacityKg} kg.
                      </p>
                    )}
                  </div>

                  {/* Variance Reason Selector & Notes (shown automatically when variance exists) */}
                  {hasVariance && (
                    <div className="pt-2 border-t border-border-subtle space-y-2.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-ink-amber">
                        {isShrinkage
                          ? 'Penyebab Susut Fisik (Diteruskan ke Reduced Yield OEE)'
                          : 'Alasan Penambahan / Surplus Fisik'}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {REASON_OPTIONS.map(opt => (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={isReadOnly}
                            onClick={() => updateTankDraft(tank.id, { reasonCategory: opt.value })}
                            className={`min-h-[36px] px-2.5 rounded-lg text-[11px] font-bold border transition ${
                              draft.reasonCategory === opt.value
                                ? 'bg-amber-600 border-amber-500 text-white'
                                : 'bg-surface border-border-subtle text-ink-secondary hover:text-ink-primary'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={draft.notes}
                        onChange={e => updateTankDraft(tank.id, { notes: e.target.value })}
                        placeholder="Catatan temuan fisik tangki (opsional)..."
                        className="min-h-[44px] w-full px-3 rounded-xl bg-surface border border-border-subtle text-xs text-ink-primary placeholder:text-ink-secondary focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* SECTION B: FORM HANDOVER SHIFT & TANDA TERIMA */}
      <section className="bg-surface border border-border-subtle rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-ink-primary flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-ink-emerald" />
              <span>2. Serah Terima Shift ({currentShiftCfg.shortLabel} → {nextShiftCfg.shortLabel})</span>
            </h3>
            <p className="text-xs text-ink-secondary mt-0.5">
              Catat operator pengirim &amp; penerima shift. Eksekusi handover otomatis meneruskan line yang masih berjalan ke Shift {currentPeriod.nextShift}.
            </p>
          </div>
          <span className="font-mono text-xs font-bold text-brand tabular-nums shrink-0">
            {activeRunningLines.length} Line Aktif Berjalan
          </span>
        </div>

        {/* Active Lines Carrying Over */}
        {activeRunningLines.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {activeRunningLines.map(run => (
              <div
                key={run.id || `${run.lineId}_${run.skuId}`}
                className="p-3 rounded-xl bg-canvas border border-border-subtle flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-mono text-xs font-bold text-ink-emerald truncate">
                    {run.lineName || run.lineId || 'Line'} · Shift {run.shift}
                  </div>
                  <div className="text-xs font-bold text-ink-primary truncate">{run.skuName}</div>
                </div>
                <div className="text-right font-mono text-xs font-extrabold text-ink-primary tabular-nums shrink-0">
                  {(run.cartonsProducedTotal || 0).toLocaleString('id-ID')} ktn
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Operator Inputs */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="handover-outgoing-operator"
              className="block text-xs font-bold uppercase tracking-wider text-ink-secondary"
            >
              Operator Pengirim (Shift {currentPeriod.shift})
            </label>
            <input
              id="handover-outgoing-operator"
              type="text"
              disabled={isReadOnly}
              value={outgoingOperatorName}
              onChange={e => setOutgoingOperatorName(e.target.value)}
              placeholder="Nama operator selesai shift"
              className="min-h-[48px] w-full px-3.5 rounded-xl bg-canvas border border-border-strong text-sm font-semibold text-ink-primary focus:outline-none focus:border-cyan-500 disabled:opacity-60"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="handover-incoming-operator"
              className="block text-xs font-bold uppercase tracking-wider text-ink-secondary"
            >
              Operator Penerima (Shift {currentPeriod.nextShift})
            </label>
            <input
              id="handover-incoming-operator"
              type="text"
              disabled={isReadOnly}
              value={incomingOperatorName}
              onChange={e => setIncomingOperatorName(e.target.value)}
              placeholder={`Pilih atau ketik nama operator Shift ${currentPeriod.nextShift}`}
              className="min-h-[48px] w-full px-3.5 rounded-xl bg-canvas border border-border-strong text-sm font-semibold text-ink-primary focus:outline-none focus:border-cyan-500 disabled:opacity-60"
            />
            {incomingOperatorCandidates.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {incomingOperatorCandidates.slice(0, 8).map(op => (
                  <button
                    key={op.id}
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => setIncomingOperatorName(op.name)}
                    className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold border transition ${
                      incomingOperatorName === op.name
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : 'bg-canvas border-border-subtle text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {op.name} (S{op.assignedShift})
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Touch Ergonomic Checklist */}
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
            Checklist Verifikasi Handover Lapangan
          </div>
          <div className="grid grid-cols-1 gap-2.5">
            {CHECKLIST_DEFINITIONS.map(item => {
              const checked = checklistState[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  disabled={isReadOnly}
                  onClick={() =>
                    setChecklistState(prev => ({ ...prev, [item.key]: !prev[item.key] }))
                  }
                  className={`min-h-[52px] px-4 py-3 rounded-xl border text-left flex items-center gap-3 transition active:scale-[0.99] ${
                    checked
                      ? 'bg-tint-emerald border-tint-emerald-border text-ink-primary'
                      : 'bg-canvas border-border-subtle text-ink-secondary hover:border-border-strong'
                  }`}
                >
                  <div
                    className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${
                      checked
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : 'bg-surface border-border-strong'
                    }`}
                  >
                    {checked && <CheckCircle2 className="w-4 h-4" />}
                  </div>
                  <span className="text-xs sm:text-sm font-semibold leading-snug">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="handover-notes"
            className="block text-xs font-bold uppercase tracking-wider text-ink-secondary"
          >
            Catatan Serah Terima &amp; Kondisi Line / Tangki
          </label>
          <input
            id="handover-notes"
            type="text"
            disabled={isReadOnly}
            value={handoverNotes}
            onChange={e => setHandoverNotes(e.target.value)}
            placeholder="Contoh: HT-01 baru selesai transfer batch ke-4, mesin pengisian stabil 95% speed."
            className="min-h-[48px] w-full px-3.5 rounded-xl bg-canvas border border-border-strong text-sm text-ink-primary placeholder:text-ink-secondary focus:outline-none focus:border-cyan-500 disabled:opacity-60"
          />
        </div>

        {/* Dual Touch Primary Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            disabled={isReadOnly || formTotals.invalidCount > 0}
            onClick={() => handleSubmit(false)}
            className="min-h-[56px] px-5 py-3 rounded-xl bg-elevated hover:bg-cyan-600/20 border border-border-strong hover:border-cyan-500 text-ink-primary font-extrabold text-sm flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-50"
          >
            <Scale className="w-5 h-5 text-brand shrink-0" />
            <span>Simpan Audit Fisik Tangki Saja</span>
          </button>

          <button
            type="button"
            disabled={isReadOnly || formTotals.invalidCount > 0}
            onClick={() => handleSubmit(true)}
            className="min-h-[56px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition active:scale-[0.98] disabled:opacity-50"
          >
            <ShieldCheck className="w-5 h-5 shrink-0" />
            <span>Audit Fisik &amp; Eksekusi Handover Shift</span>
          </button>
        </div>
      </section>

      {/* SECTION C: RIWAYAT AUDIT TANGKI & AUDIT TRAIL HANDOVER */}
      <section className="bg-surface border border-border-subtle rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm sm:text-base font-extrabold text-ink-primary flex items-center gap-2">
            <History className="w-4 h-4 text-brand" />
            <span>Riwayat Kalibrasi Tangki &amp; Audit Trail Handover</span>
          </h3>
          <span className="font-mono text-xs text-ink-secondary tabular-nums">
            {recentCalibrationLogs.length} Kalibrasi · {recentHandoverAuditLogs.length} Audit
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Calibration Tank Logs */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
              Log Selisih Fisik Tangki (CALIBRATION → OEE Reduced Yield)
            </div>
            {recentCalibrationLogs.length === 0 ? (
              <div className="p-4 rounded-xl bg-canvas border border-border-subtle text-xs text-ink-secondary">
                Belum ada riwayat kalibrasi fisik tangki WIP.
              </div>
            ) : (
              <div className="space-y-2">
                {recentCalibrationLogs.map(log => {
                  const isNeg = log.amountKg < 0;
                  return (
                    <div
                      key={log.id}
                      className="p-3 rounded-xl bg-canvas border border-border-subtle flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-mono font-bold text-brand truncate">
                          {log.tankCode} · {log.tankName}
                          {log.shift ? ` · Shift ${log.shift}` : ''}
                        </div>
                        <div className="text-ink-secondary truncate">
                          {log.previousLevelKg.toFixed(1)} → {log.newLevelKg.toFixed(1)} kg ·{' '}
                          {log.operatorName || 'Operator'}
                          {log.incomingOperatorName ? ` → ${log.incomingOperatorName}` : ''}
                        </div>
                        {log.notes && (
                          <div className="text-[11px] text-ink-secondary truncate">{log.notes}</div>
                        )}
                      </div>
                      <span
                        className={`font-mono font-extrabold tabular-nums shrink-0 ${
                          isNeg ? 'text-ink-rose' : 'text-ink-emerald'
                        }`}
                      >
                        {log.amountKg >= 0 ? '+' : ''}
                        {log.amountKg.toFixed(2)} kg
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Audit Trail SHIFT_HANDOVER */}
          <div className="space-y-2">
            <div className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
              Audit Trail Handover &amp; Opname Tangki
            </div>
            {recentHandoverAuditLogs.length === 0 ? (
              <div className="p-4 rounded-xl bg-canvas border border-border-subtle text-xs text-ink-secondary">
                Belum ada entri audit trail modul SHIFT_HANDOVER.
              </div>
            ) : (
              <div className="space-y-2">
                {recentHandoverAuditLogs.map(entry => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-xl bg-canvas border border-border-subtle space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-ink-primary truncate">
                        {entry.targetLabel || entry.targetId}
                      </span>
                      <span className="font-mono text-[11px] text-ink-secondary tabular-nums shrink-0">
                        {new Date(entry.timestamp).toLocaleTimeString('id-ID', {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </span>
                    </div>
                    <div className="text-[11px] text-ink-secondary">
                      {entry.userName} ({entry.role}) · {entry.action}
                    </div>
                    {entry.reasonNote && (
                      <div className="text-[11px] text-ink-emerald truncate">{entry.reasonNote}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </OperatorSpokeWrapper>
  );
};
