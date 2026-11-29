import React, { useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Copy,
  Cpu,
  Cylinder,
  Download,
  Edit3,
  FlaskConical,
  Gauge,
  GitBranch,
  Layers,
  Package,
  Plus,
  Rocket,
  RotateCcw,
  Trash2,
  UploadCloud,
  X
} from 'lucide-react';
import {
  AppState,
  BomLifecycleStatus,
  BomNodeLevel,
  BomRoutingNode,
  SKU
} from '../../../types';
import {
  explodeSkuBom,
  getBottleneckCycleTime
} from '../../../utils/bomExplosionEngine';
import {
  migrateLegacySkuBomToRoutingNodes,
  resolveSkuBomNodes
} from '../../../utils/recipeParser';
import { calculateStockBalances } from '../../../utils/storage';
import { BomNodeConfiguratorModal } from '../../BomNodeConfiguratorModal';

interface VisualBomRoutingPanelProps {
  state: AppState;
  skus: SKU[];
  isAdmin: boolean;
  isSuperAdmin?: boolean;
  onSaveSkuBomRouting?: (skuId: string, nodes: BomRoutingNode[], reasonNote?: string) => void;
  onCloneSkuBom?: (sku: SKU) => void;
  onUpdateSkuBomStatus?: (skuId: string, nextStatus: BomLifecycleStatus, reasonNote?: string) => void;
  onOpenBulkImportRouting?: () => void;
  onExportRoutingCsv?: () => void;
  showToast: (msg: string, isError?: boolean) => void;
  openSimulationTrigger?: number;
}

export const VisualBomRoutingPanel: React.FC<VisualBomRoutingPanelProps> = ({
  state,
  skus,
  isAdmin,
  isSuperAdmin,
  onSaveSkuBomRouting,
  onCloneSkuBom,
  onUpdateSkuBomStatus,
  onOpenBulkImportRouting,
  onExportRoutingCsv,
  showToast,
  openSimulationTrigger = 0
}) => {
  const canEdit = isSuperAdmin ?? isAdmin;
  const [selectedSkuId, setSelectedSkuId] = useState<string>(
    () => skus[0]?.id || state.master.skus[0]?.id || ''
  );

  // Keep selectedSkuId aligned with available SKUs
  useEffect(() => {
    const pool = skus.length > 0 ? skus : state.master.skus;
    if (pool.length === 0) {
      setSelectedSkuId('');
      return;
    }
    if (!pool.some(s => s.id === selectedSkuId)) {
      setSelectedSkuId(pool[0].id);
    }
  }, [skus, state.master.skus, selectedSkuId]);

  const selectedSku = useMemo(
    () =>
      skus.find(s => s.id === selectedSkuId) ||
      state.master.skus.find(s => s.id === selectedSkuId) ||
      null,
    [skus, state.master.skus, selectedSkuId]
  );

  const routingNodes = useMemo(() => {
    if (!selectedSku) return [];
    return resolveSkuBomNodes(selectedSku.id, state.master);
  }, [selectedSku, state.master]);

  const hasExplicitSavedRouting = useMemo(() => {
    if (!selectedSku) return false;
    return Boolean(
      (selectedSku.bomRoutingNodes && selectedSku.bomRoutingNodes.length > 0) ||
        state.master.bomRoutings?.some(r => r.skuId === selectedSku.id && r.nodes.length > 0)
    );
  }, [selectedSku, state.master.bomRoutings]);

  const bottleneckInfo = useMemo(
    () => getBottleneckCycleTime(routingNodes),
    [routingNodes]
  );

  // Partition nodes for 4-column left-to-right SCADA view
  const fgNode = useMemo(
    () => routingNodes.find(n => n.level === 'FG') || null,
    [routingNodes]
  );
  const wip1Nodes = useMemo(
    () =>
      routingNodes
        .filter(n => n.level === 'WIP_1')
        .sort((a, b) => (a.sequenceOrder || 0) - (b.sequenceOrder || 0)),
    [routingNodes]
  );
  const wip2Nodes = useMemo(
    () =>
      routingNodes
        .filter(n => n.level === 'WIP_2')
        .sort((a, b) => (a.sequenceOrder || 0) - (b.sequenceOrder || 0)),
    [routingNodes]
  );
  const rawNodes = useMemo(
    () => routingNodes.filter(n => n.level === 'RAW_MATERIAL'),
    [routingNodes]
  );

  const tankById = useMemo(
    () => new Map(state.master.tanks.map(t => [t.id, t])),
    [state.master.tanks]
  );
  const materialById = useMemo(
    () => new Map(state.master.materials.map(m => [m.id, m])),
    [state.master.materials]
  );
  const wipById = useMemo(
    () => new Map(state.master.wips.map(w => [w.id, w])),
    [state.master.wips]
  );
  const stockBalances = useMemo(() => calculateStockBalances(state), [state]);

  // Simulation Modal State
  const [isSimModalOpen, setIsSimModalOpen] = useState(false);
  const [simTargetFgQty, setSimTargetFgQty] = useState<string>('1000');

  useEffect(() => {
    if (openSimulationTrigger > 0 && selectedSku) {
      setSimTargetFgQty(String(Math.max(100, (selectedSku.targetHour || 125) * 8)));
      setIsSimModalOpen(true);
    }
  }, [openSimulationTrigger, selectedSku]);

  const handleOpenSimulation = () => {
    if (selectedSku) {
      setSimTargetFgQty(String(Math.max(100, (selectedSku.targetHour || 125) * 8)));
    }
    setIsSimModalOpen(true);
  };

  const parsedSimQty = Math.max(0, parseFloat(simTargetFgQty) || 0);
  const simulationResult = useMemo(() => {
    if (!selectedSku || routingNodes.length === 0) return null;
    return explodeSkuBom(
      {
        skuId: selectedSku.id,
        skuCode: selectedSku.code || selectedSku.id,
        skuName: selectedSku.name,
        targetPerHour: selectedSku.targetHour,
        nodes: routingNodes
      },
      parsedSimQty,
      { wips: state.master.wips }
    );
  }, [selectedSku, routingNodes, parsedSimQty, state.master.wips]);

  // Tank burden analysis for simulation
  const simulatedTankBurdens = useMemo(() => {
    if (!simulationResult) return [];
    const burdenMap = new Map<
      string,
      {
        tankId: string;
        tankCode: string;
        tankName: string;
        capacityKg: number;
        currentLevelKg: number;
        requiredKg: number;
        wipNames: string[];
      }
    >();

    for (const req of simulationResult.wipLevel2Requirements) {
      const targetTankIds = req.supplyTankIds.length > 0 ? req.supplyTankIds : ['__UNASSIGNED__'];
      const splitKg = req.grossKg / targetTankIds.length;
      for (const tid of targetTankIds) {
        const tank = tankById.get(tid);
        const existing = burdenMap.get(tid);
        if (!existing) {
          burdenMap.set(tid, {
            tankId: tid,
            tankCode: tank?.code || (tid === '__UNASSIGNED__' ? 'BELUM DI-BIND' : tid),
            tankName: tank?.name || 'Belum ada Holding Tank ditunjuk',
            capacityKg: tank?.capacityKg || 0,
            currentLevelKg: tank?.currentLevelKg || 0,
            requiredKg: splitKg,
            wipNames: [req.itemName]
          });
        } else {
          existing.requiredKg += splitKg;
          if (!existing.wipNames.includes(req.itemName)) {
            existing.wipNames.push(req.itemName);
          }
        }
      }
    }
    return Array.from(burdenMap.values());
  }, [simulationResult, tankById]);

  // Node Configurator Modal State
  const [nodeModalConfig, setNodeModalConfig] = useState<{
    isOpen: boolean;
    mode: 'ADD' | 'EDIT';
    initialLevel: BomNodeLevel;
    editingNode: BomRoutingNode | null;
  }>({
    isOpen: false,
    mode: 'ADD',
    initialLevel: 'WIP_1',
    editingNode: null
  });

  const openEditNodeModal = (node: BomRoutingNode) => {
    setNodeModalConfig({
      isOpen: true,
      mode: 'EDIT',
      initialLevel: node.level,
      editingNode: node
    });
  };

  const openAddNodeModal = (defaultLevel: BomNodeLevel) => {
    setNodeModalConfig({
      isOpen: true,
      mode: 'ADD',
      initialLevel: defaultLevel,
      editingNode: null
    });
  };

  const handleSaveNodesFromModal = (nextNodes: BomRoutingNode[], reasonNote: string) => {
    if (!selectedSku || !onSaveSkuBomRouting) return;
    if (!canEdit) {
      showToast('Mode Read-Only: Hanya Super Admin yang dapat mengubah routing BOM.', true);
      return;
    }
    onSaveSkuBomRouting(selectedSku.id, nextNodes, reasonNote);
  };

  const handleDeleteNode = (nodeId: string) => {
    if (!selectedSku || !onSaveSkuBomRouting || !canEdit) return;
    const target = routingNodes.find(n => n.nodeId === nodeId);
    if (!target || target.level === 'FG') {
      showToast('Node Finish Goods utama tidak dapat dihapus.', true);
      return;
    }
    const idsToRemove = new Set<string>([nodeId]);
    let added = true;
    while (added) {
      added = false;
      for (const n of routingNodes) {
        if (n.parentNodeId && idsToRemove.has(n.parentNodeId) && !idsToRemove.has(n.nodeId)) {
          idsToRemove.add(n.nodeId);
          added = true;
        }
      }
    }
    const nextNodes = routingNodes
      .filter(n => !idsToRemove.has(n.nodeId))
      .map(n => ({
        ...n,
        inputSources: (n.inputSources || []).filter(
          s => !s.sourceNodeId || !idsToRemove.has(s.sourceNodeId)
        )
      }));

    onSaveSkuBomRouting(
      selectedSku.id,
      nextNodes,
      `Hapus node routing ${target.level} (${target.itemName})`
    );
  };

  const handleResetToLegacy = () => {
    if (!selectedSku || !onSaveSkuBomRouting || !canEdit) return;
    const cleanSku: SKU = { ...selectedSku, bomRoutingNodes: undefined };
    const rebuilt = migrateLegacySkuBomToRoutingNodes(cleanSku, state.master);
    onSaveSkuBomRouting(
      selectedSku.id,
      rebuilt,
      'Sinkronisasi ulang struktur routing BOM dari data Master SKU-WIP-Resep legacy'
    );
  };

  if (!selectedSku) {
    return (
      <div className="p-8 text-center text-xs text-ink-secondary bg-surface border border-border-subtle rounded-2xl">
        Belum ada SKU terdaftar untuk divisualisasikan. Tambahkan SKU terlebih dahulu.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* TOP TOOLBAR: SKU PICKER, BOTTLENECK STATUS, & ACTION BUTTONS */}
      <div className="bg-surface border border-border-subtle rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-brand shrink-0" />
              <label
                htmlFor="visual-bom-sku-select"
                className="text-xs font-bold uppercase tracking-wider text-ink-secondary whitespace-nowrap"
              >
                SKU Routing:
              </label>
            </div>
            <select
              id="visual-bom-sku-select"
              value={selectedSku.id}
              onChange={e => setSelectedSkuId(e.target.value)}
              className="min-w-[240px] max-w-md flex-1 bg-elevated border border-border-strong rounded-xl px-3 py-2 text-xs font-bold text-ink-primary focus:outline-none focus:border-cyan-500"
            >
              {(skus.length > 0 ? skus : state.master.skus).map(s => (
                <option key={s.id} value={s.id}>
                  {s.code ? `[${s.code}] ` : ''}
                  {s.name} ({s.targetHour} ktn/jam)
                </option>
              ))}
            </select>
              {selectedSku && (
                <span
                  className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold border ${
                    (selectedSku.bomStatus || 'ACTIVE') === 'ACTIVE'
                      ? 'bg-tint-emerald border-tint-emerald-border text-ink-emerald'
                      : selectedSku.bomStatus === 'DRAFT'
                      ? 'bg-tint-amber border-tint-amber-border text-ink-amber'
                      : 'bg-elevated border-border-strong text-ink-muted'
                  }`}
                >
                  STATUS: {selectedSku.bomStatus || 'ACTIVE'}
                </span>
              )}
              <span
                className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold border ${
                  hasExplicitSavedRouting
                    ? 'bg-tint-cyan border-tint-cyan-border text-brand'
                    : 'bg-elevated border-border-strong text-ink-secondary'
                }`}
              >
                {hasExplicitSavedRouting ? 'ROUTING TERSIMPAN' : 'AUTO-MIGRASI LEGACY'}
              </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenSimulation}
              className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition active:scale-95"
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>Simulasi BOM Explosion</span>
            </button>
            {onExportRoutingCsv && (
              <button
                type="button"
                onClick={onExportRoutingCsv}
                className="px-2.5 py-2 rounded-xl bg-elevated hover:bg-canvas border border-border-strong text-ink-primary text-xs font-bold flex items-center gap-1.5 transition"
                title="Export Multi-Level Routing BOM ke CSV"
              >
                <Download className="w-3.5 h-3.5 text-ink-emerald" />
                <span>Export CSV</span>
              </button>
            )}
            {canEdit && (
              <>
                {onOpenBulkImportRouting && (
                  <button
                    type="button"
                    onClick={onOpenBulkImportRouting}
                    className="px-2.5 py-2 rounded-xl bg-elevated hover:bg-canvas border border-border-strong text-ink-primary text-xs font-bold flex items-center gap-1.5 transition"
                  >
                    <UploadCloud className="w-3.5 h-3.5 text-brand" />
                    <span>Bulk Import</span>
                  </button>
                )}
                {onCloneSkuBom && selectedSku && (
                  <button
                    type="button"
                    onClick={() => onCloneSkuBom(selectedSku)}
                    className="px-2.5 py-2 rounded-xl bg-elevated hover:bg-canvas border border-border-strong text-ink-primary text-xs font-bold flex items-center gap-1.5 transition"
                  >
                    <Copy className="w-3.5 h-3.5 text-brand" />
                    <span>Clone SKU</span>
                  </button>
                )}
                {onUpdateSkuBomStatus && selectedSku && (
                  <>
                    {(selectedSku.bomStatus || 'ACTIVE') !== 'ACTIVE' ? (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSkuBomStatus(
                            selectedSku.id,
                            'ACTIVE',
                            `Publish BOM "${selectedSku.name}" dari tampilan Visual Routing`
                          )
                        }
                        className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow transition active:scale-95"
                      >
                        <Rocket className="w-3.5 h-3.5" />
                        <span>Publish (ACTIVE)</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSkuBomStatus(
                            selectedSku.id,
                            'ARCHIVED',
                            `Arsipkan BOM "${selectedSku.name}"`
                          )
                        }
                        className="px-2.5 py-2 rounded-xl bg-elevated hover:bg-tint-rose border border-border-strong text-ink-secondary hover:text-ink-rose text-xs font-bold flex items-center gap-1.5 transition"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>Archive</span>
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={() => openAddNodeModal('WIP_1')}
                  className="px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 transition active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Node</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetToLegacy}
                  className="p-2 rounded-xl bg-elevated hover:bg-canvas border border-border-strong text-ink-secondary hover:text-ink-primary text-xs transition"
                  title="Rebuild tree awal dari relasi legacy SKU-WIP-Resep"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* BOTTLENECK TELEMETRY BAR */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 pt-2 border-t border-border-subtle">
          <div className="md:col-span-2 p-3 rounded-xl bg-canvas border border-amber-500/40 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 rounded-lg bg-tint-amber border border-tint-amber-border text-ink-amber shrink-0">
                <Gauge className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-ink-amber">
                  Mesin Bottleneck Line (Penentu 100% OEE Speed)
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-ink-primary truncate">
                  {bottleneckInfo.hasProductionLineNodes
                    ? bottleneckInfo.bottleneckMachineName
                    : 'Belum ada kapasitas mesin line terkonfigurasi'}
                </div>
              </div>
            </div>
            {bottleneckInfo.hasProductionLineNodes && (
              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="text-sm font-extrabold text-ink-amber">
                  {bottleneckInfo.bottleneckCapacityPerHour.toLocaleString('id-ID')} /jam
                </div>
                <div className="text-[10px] text-ink-secondary">
                  Cycle {bottleneckInfo.idealCycleTimeSec.toFixed(2)} dtk/unit
                </div>
              </div>
            )}
          </div>

          <div className="p-3 rounded-xl bg-canvas border border-border-subtle flex items-center justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-ink-secondary">
                Node Routing Aktif
              </div>
              <div className="text-sm font-extrabold font-mono text-ink-primary tabular-nums">
                {wip2Nodes.length} CK · {wip1Nodes.length} Line · {rawNodes.length} Raw
              </div>
            </div>
            <Layers className="w-4 h-4 text-brand shrink-0" />
          </div>

          <div className="p-3 rounded-xl bg-canvas border border-border-subtle flex items-center justify-between">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-ink-secondary">
                Standar Output SKU
              </div>
              <div className="text-sm font-extrabold font-mono text-ink-emerald tabular-nums">
                {selectedSku.targetHour.toLocaleString('id-ID')} ktn/jam
              </div>
            </div>
            <Package className="w-4 h-4 text-ink-emerald shrink-0" />
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 4-COLUMN LEFT-TO-RIGHT VISUAL PROCESS ROUTING & BOM TREE              */}
      {/* [Raw Material + Mesin CK] -> [Holding Tank WIP Lv.2] -> [Mesin Line WIP Lv.1] -> [Finish Goods] */}
      {/* ===================================================================== */}
      <div className="overflow-x-auto pb-2">
        <div className="min-w-[960px] grid grid-cols-12 gap-3 items-stretch">
          {/* KOLOM 1: RAW MATERIAL & MESIN CK */}
          <div className="col-span-3 bg-surface border border-border-subtle rounded-2xl p-3.5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border-subtle">
              <div>
                <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-ink-amber">
                  Tahap 1 · Central Kitchen
                </div>
                <h4 className="text-xs font-extrabold text-ink-primary flex items-center gap-1.5">
                  <FlaskConical className="w-3.5 h-3.5 text-ink-amber" />
                  <span>Raw Material &amp; Mesin CK</span>
                </h4>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openAddNodeModal('RAW_MATERIAL')}
                  className="px-2 py-1 rounded-lg bg-elevated hover:bg-canvas border border-border-strong text-[10px] font-bold text-ink-primary"
                >
                  + Raw
                </button>
              )}
            </div>

            {/* CK Machines bound to WIP_2 */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-ink-secondary">
                Mesin Central Kitchen Terikat
              </div>
              {wip2Nodes.length === 0 ? (
                <div className="p-2.5 rounded-xl bg-canvas border border-border-subtle text-[11px] text-ink-muted">
                  Belum ada WIP Lv.2.
                </div>
              ) : (
                wip2Nodes.map(w2 => (
                  <div
                    key={`ck_${w2.nodeId}`}
                    className="p-2.5 rounded-xl bg-canvas border border-amber-500/30 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono font-bold text-ink-amber truncate">
                        {w2.machineName || 'Mesin CK belum diset'}
                      </div>
                      <div className="text-[11px] font-semibold text-ink-primary truncate">
                        Memproduksi {w2.itemName}
                      </div>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditNodeModal(w2)}
                        className="p-1 rounded bg-elevated hover:bg-accent text-ink-secondary hover:text-ink-primary shrink-0"
                        title="Konfigurasi Mesin CK & Resep"
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Raw Material Nodes */}
            <div className="space-y-1.5 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-ink-secondary">
                Komponen Raw Material ({rawNodes.length})
              </div>
              {rawNodes.length === 0 ? (
                <div className="p-3 rounded-xl bg-canvas border border-border-subtle text-[11px] text-ink-muted">
                  Belum ada node Raw Material. Edit node WIP Lv.2 untuk mengikat Resep atau klik + Raw.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
                  {rawNodes.map(rn => {
                    const parentNode = routingNodes.find(p => p.nodeId === rn.parentNodeId);
                    const matObj = rn.itemId ? materialById.get(rn.itemId) : undefined;
                    return (
                      <div
                        key={rn.nodeId}
                        className="p-2.5 rounded-xl bg-canvas border border-border-subtle hover:border-amber-500/50 transition space-y-1"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="min-w-0">
                            <span className="font-mono text-[10px] font-bold text-brand block truncate">
                              {rn.itemCode}
                            </span>
                            <span className="text-xs font-bold text-ink-primary block truncate">
                              {rn.itemName}
                            </span>
                          </div>
                          {canEdit && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditNodeModal(rn)}
                                className="p-1 rounded bg-elevated hover:bg-accent text-ink-secondary hover:text-ink-primary"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteNode(rn.nodeId)}
                                className="p-1 rounded bg-elevated hover:bg-tint-rose text-ink-secondary hover:text-ink-rose"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-ink-secondary">
                          <span>
                            {rn.quantityPerUnit.toFixed(4)} {rn.unit}/unit
                          </span>
                          <span className={rn.processLossPct ? 'text-ink-amber' : ''}>
                            Loss {rn.processLossPct || 0}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-ink-muted truncate">
                          <span>➔ {parentNode?.itemCode || '-'}</span>
                          {matObj && (
                            <span>Stok: {(stockBalances[matObj.id]?.totalActual ?? 0).toFixed(0)} kg</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* KOLOM 2: HOLDING TANK WIP LV.2 */}
          <div className="col-span-3 bg-surface border border-border-subtle rounded-2xl p-3.5 flex flex-col gap-3 relative">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border-subtle">
              <div>
                <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-brand">
                  Tahap 2 · Buffer WIP Lv.2
                </div>
                <h4 className="text-xs font-extrabold text-ink-primary flex items-center gap-1.5">
                  <Cylinder className="w-3.5 h-3.5 text-brand" />
                  <span>Holding Tank WIP Lv.2</span>
                </h4>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openAddNodeModal('WIP_2')}
                  className="px-2 py-1 rounded-lg bg-elevated hover:bg-canvas border border-border-strong text-[10px] font-bold text-ink-primary"
                >
                  + WIP Lv.2
                </button>
              )}
            </div>

            {wip2Nodes.length === 0 ? (
              <div className="p-4 rounded-xl bg-canvas border border-border-subtle text-xs text-ink-muted text-center">
                Belum ada node WIP Lv.2 (Central Kitchen / Holding Tank).
              </div>
            ) : (
              <div className="space-y-2.5 flex-1">
                {wip2Nodes.map(w2 => {
                  const yieldPct = Math.max(0, 100 - (w2.processLossPct || 0));
                  const linkedTanks = (w2.supplyTankIds || [])
                    .map(tid => tankById.get(tid))
                    .filter((t): t is NonNullable<typeof t> => Boolean(t));
                  const parentNode = routingNodes.find(p => p.nodeId === w2.parentNodeId);

                  return (
                    <div
                      key={w2.nodeId}
                      className="p-3 rounded-xl bg-canvas border border-cyan-500/40 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-tint-cyan border border-tint-cyan-border text-brand">
                              {w2.itemCode}
                            </span>
                            <span className="text-[10px] font-mono text-ink-amber">
                              Loss {w2.processLossPct || 0}% (Yield {yieldPct.toFixed(1)}%)
                            </span>
                          </div>
                          <h5 className="text-xs font-extrabold text-ink-primary mt-1 truncate">
                            {w2.itemName}
                          </h5>
                        </div>
                        {canEdit && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditNodeModal(w2)}
                              className="p-1 rounded bg-elevated hover:bg-accent text-ink-secondary hover:text-ink-primary"
                              title="Edit WIP Lv.2 & Holding Tank"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteNode(w2.nodeId)}
                              className="p-1 rounded bg-elevated hover:bg-tint-rose text-ink-secondary hover:text-ink-rose"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono tabular-nums">
                        <div className="p-1.5 rounded-lg bg-surface border border-border-subtle">
                          <span className="text-ink-secondary block">Rasio ke Parent</span>
                          <strong className="text-ink-primary">
                            {w2.quantityPerUnit} {w2.unit}
                          </strong>
                        </div>
                        <div className="p-1.5 rounded-lg bg-surface border border-border-subtle">
                          <span className="text-ink-secondary block">1 Batch CK</span>
                          <strong className="text-brand">{(w2.batchWeightKg || 100).toFixed(1)} kg</strong>
                        </div>
                      </div>

                      {/* Destination Holding Tanks */}
                      <div className="space-y-1 pt-1 border-t border-border-subtle">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-ink-secondary">
                          Holding Tank Tujuan ({linkedTanks.length})
                        </div>
                        {linkedTanks.length === 0 ? (
                          <div className="px-2 py-1 rounded bg-tint-rose border border-tint-rose-border text-[10px] font-semibold text-ink-rose">
                            Belum terikat Holding Tank (Interlock operator belum aktif)
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {linkedTanks.map(t => (
                              <div
                                key={t.id}
                                className="px-2 py-1.5 rounded-lg bg-surface border border-border-strong flex items-center justify-between gap-2 text-[10px] font-mono"
                              >
                                <span className="font-bold text-brand truncate">
                                  {t.code} · {t.name}
                                </span>
                                <span className="text-ink-secondary shrink-0">
                                  {t.currentLevelKg.toFixed(0)}/{t.capacityKg.toFixed(0)} kg
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="text-[10px] font-mono text-ink-secondary flex items-center gap-1 pt-0.5">
                        <ArrowRight className="w-3 h-3 text-brand shrink-0" />
                        <span className="truncate">Suplai ke: {parentNode?.itemName || '-'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* KOLOM 3: MESIN LINE WIP LV.1 & ASSEMBLY */}
          <div className="col-span-3 bg-surface border border-border-subtle rounded-2xl p-3.5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border-subtle">
              <div>
                <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-ink-emerald">
                  Tahap 3 · Line Produksi
                </div>
                <h4 className="text-xs font-extrabold text-ink-primary flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-ink-emerald" />
                  <span>Mesin Line WIP Lv.1 &amp; Assembly</span>
                </h4>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openAddNodeModal('WIP_1')}
                  className="px-2 py-1 rounded-lg bg-elevated hover:bg-canvas border border-border-strong text-[10px] font-bold text-ink-primary"
                >
                  + WIP Lv.1
                </button>
              )}
            </div>

            {wip1Nodes.length === 0 ? (
              <div className="p-4 rounded-xl bg-canvas border border-border-subtle text-xs text-ink-muted text-center">
                Belum ada node proses Line (WIP Lv.1). Klik "+ WIP Lv.1" untuk mengikat mesin line.
              </div>
            ) : (
              <div className="space-y-2.5 flex-1">
                {wip1Nodes.map(w1 => {
                  const isBottleneck = bottleneckInfo.bottleneckNodeId === w1.nodeId;
                  const yieldPct = Math.max(0, 100 - (w1.processLossPct || 0));
                  const capHr =
                    w1.machineCapacityPerHour ||
                    (w1.idealCycleTimeSec && w1.idealCycleTimeSec > 0 ? 3600 / w1.idealCycleTimeSec : 0);

                  return (
                    <div
                      key={w1.nodeId}
                      className={`p-3 rounded-xl bg-canvas border space-y-2 ${
                        isBottleneck
                          ? 'border-amber-500 ring-1 ring-amber-500/40'
                          : 'border-emerald-500/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-tint-emerald border border-tint-emerald-border text-ink-emerald">
                              #{w1.sequenceOrder || 1} {w1.itemCode}
                            </span>
                            {isBottleneck && (
                              <span className="font-mono text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-amber-500 text-slate-950">
                                BOTTLENECK LINE
                              </span>
                            )}
                          </div>
                          <h5 className="text-xs font-extrabold text-ink-primary mt-1 truncate">
                            {w1.itemName}
                          </h5>
                        </div>
                        {canEdit && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditNodeModal(w1)}
                              className="p-1 rounded bg-elevated hover:bg-accent text-ink-secondary hover:text-ink-primary"
                              title="Edit Mesin Line & Assembly"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteNode(w1.nodeId)}
                              className="p-1 rounded bg-elevated hover:bg-tint-rose text-ink-secondary hover:text-ink-rose"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Bound Machine & Capacity */}
                      <div className="p-2 rounded-lg bg-surface border border-border-subtle space-y-1 text-[10px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-brand truncate">
                            {w1.machineName || 'Pilih Mesin Line'}
                          </span>
                          <span className="font-mono text-ink-amber shrink-0">
                            Loss {w1.processLossPct || 0}% · Yield {yieldPct.toFixed(1)}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between font-mono tabular-nums text-ink-secondary">
                          <span>
                            Konsumsi: <strong className="text-ink-primary">{w1.quantityPerUnit} {w1.unit}/FG</strong>
                          </span>
                          <span>
                            {capHr > 0
                              ? `${capHr.toLocaleString('id-ID')} /jam`
                              : 'Kap. belum diset'}
                          </span>
                        </div>
                        {(w1.changeoverMinutes !== undefined || w1.varianceWarningPct !== undefined) && (
                          <div className="flex items-center justify-between font-mono text-[9px] text-ink-muted pt-0.5 border-t border-border-subtle">
                            <span>CO: {w1.changeoverMinutes ?? 0} mnt</span>
                            <span>
                              Var Tol: {w1.varianceWarningPct ?? 2}% / {w1.varianceCriticalPct ?? 5}%
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Assembly Input Sources */}
                      {(w1.inputSources || []).length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-ink-secondary">
                            Input Assembly:
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {w1.inputSources.map((src, idx) => {
                              const tank = src.tankId ? tankById.get(src.tankId) : undefined;
                              return (
                                <span
                                  key={`${src.itemCode}_${idx}`}
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono border ${
                                    src.sourceLevel === 'WIP_1'
                                      ? 'bg-tint-emerald border-tint-emerald-border text-ink-emerald'
                                      : src.sourceLevel === 'WIP_2'
                                      ? 'bg-tint-cyan border-tint-cyan-border text-brand'
                                      : 'bg-tint-amber border-tint-amber-border text-ink-amber'
                                  }`}
                                >
                                  {src.sourceLevel === 'WIP_1'
                                    ? `← Line: ${src.itemName}`
                                    : src.sourceLevel === 'WIP_2'
                                    ? `← Tank ${tank?.code || src.tankId || ''}: ${src.itemName}`
                                    : `← Raw: ${src.itemName}`}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* KOLOM 4: FINISH GOODS */}
          <div className="col-span-3 bg-surface border border-border-subtle rounded-2xl p-3.5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border-subtle">
              <div>
                <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-ink-emerald">
                  Tahap 4 · Output Akhir
                </div>
                <h4 className="text-xs font-extrabold text-ink-primary flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-ink-emerald" />
                  <span>Finish Goods (FG)</span>
                </h4>
              </div>
            </div>

            {fgNode ? (
              <div
                className={`p-3.5 rounded-xl bg-canvas border space-y-3 ${
                  bottleneckInfo.bottleneckNodeId === fgNode.nodeId
                    ? 'border-amber-500 ring-1 ring-amber-500/40'
                    : 'border-emerald-500/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-tint-emerald border border-tint-emerald-border text-ink-emerald">
                        FG · {fgNode.itemCode}
                      </span>
                      {bottleneckInfo.bottleneckNodeId === fgNode.nodeId && (
                        <span className="font-mono text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-amber-500 text-slate-950">
                          BOTTLENECK LINE
                        </span>
                      )}
                    </div>
                    <h5 className="text-sm font-extrabold text-ink-primary mt-1.5">
                      {fgNode.itemName}
                    </h5>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openEditNodeModal(fgNode)}
                      className="p-1.5 rounded-lg bg-elevated hover:bg-accent text-ink-secondary hover:text-ink-primary shrink-0"
                      title="Edit Parameter FG & Kapasitas Packaging"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono tabular-nums">
                  <div className="p-2 rounded-lg bg-surface border border-border-subtle">
                    <span className="text-[10px] text-ink-secondary block">Kapasitas Line FG</span>
                    <strong className="text-ink-primary">
                      {(fgNode.machineCapacityPerHour || selectedSku.targetHour).toLocaleString('id-ID')} ktn/jam
                    </strong>
                  </div>
                  <div className="p-2 rounded-lg bg-surface border border-border-subtle">
                    <span className="text-[10px] text-ink-secondary block">Process Loss FG</span>
                    <strong className="text-ink-amber">{fgNode.processLossPct || 0}%</strong>
                  </div>
                  <div className="p-2 rounded-lg bg-surface border border-border-subtle col-span-2">
                    <span className="text-[10px] text-ink-secondary block">Mesin Akhir / Flowpack</span>
                    <strong className="text-brand truncate block">
                      {fgNode.machineName || 'Line Packaging Utama'}
                    </strong>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-tint-emerald border border-tint-emerald-border text-[11px] space-y-1">
                  <div className="font-bold text-ink-emerald flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 shrink-0" />
                    <span>Acuan OEE Cycle Time</span>
                  </div>
                  <div className="font-mono text-ink-primary tabular-nums">
                    {bottleneckInfo.hasProductionLineNodes
                      ? `${bottleneckInfo.bottleneckCapacityPerHour} unit/jam · ${bottleneckInfo.idealCycleTimeSec.toFixed(2)} dtk/unit (${bottleneckInfo.bottleneckMachineName})`
                      : `${selectedSku.targetHour} ktn/jam`}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-canvas border border-border-subtle text-xs text-ink-muted">
                Node Finish Goods belum tersedia.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODAL KONFIGURASI NODE ROUTING (DEDICATED COMPONENT - SUPER ADMIN)    */}
      {/* ===================================================================== */}
      <BomNodeConfiguratorModal
        isOpen={nodeModalConfig.isOpen}
        onClose={() => setNodeModalConfig(prev => ({ ...prev, isOpen: false }))}
        mode={nodeModalConfig.mode}
        initialLevel={nodeModalConfig.initialLevel}
        editingNode={nodeModalConfig.editingNode}
        sku={selectedSku}
        routingNodes={routingNodes}
        state={state}
        isSuperAdmin={canEdit}
        onSaveNodes={handleSaveNodesFromModal}
        onDeleteNode={handleDeleteNode}
        showToast={showToast}
      />

      {/* ===================================================================== */}
      {/* MODAL SIMULASI KEBUTUHAN PRODUKSI (BOM EXPLOSION)                     */}
      {/* ===================================================================== */}
      <Dialog.Root open={isSimModalOpen} onOpenChange={setIsSimModalOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50" />
          <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[96vw] max-w-4xl max-h-[90vh] overflow-y-auto bg-surface border border-border-strong rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-border-subtle">
              <div>
                <Dialog.Title className="text-base font-extrabold text-ink-primary flex items-center gap-2">
                  <Calculator className="w-5 h-5 text-ink-amber" />
                  <span>Simulasi Kebutuhan Produksi (Multi-Level BOM Explosion)</span>
                </Dialog.Title>
                <Dialog.Description className="text-xs text-ink-secondary mt-0.5">
                  SKU: <strong>{selectedSku.code ? `[${selectedSku.code}] ` : ''}{selectedSku.name}</strong> · Menghitung kebutuhan batch CK, beban Holding Tank, &amp; bahan baku termasuk kompensasi Process Loss.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  className="p-1.5 rounded-lg bg-elevated hover:bg-canvas text-ink-secondary hover:text-ink-primary"
                >
                  <X className="w-4 h-4" />
                </button>
              </Dialog.Close>
            </div>

            {/* Target FG Input Bar */}
            <div className="p-3.5 rounded-xl bg-canvas border border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-1">
                <label
                  htmlFor="bom-sim-target-fg"
                  className="text-xs font-bold uppercase tracking-wider text-ink-secondary whitespace-nowrap"
                >
                  Target Finish Goods:
                </label>
                <input
                  id="bom-sim-target-fg"
                  type="number"
                  min="1"
                  step="1"
                  value={simTargetFgQty}
                  onChange={e => setSimTargetFgQty(e.target.value)}
                  className="w-36 bg-surface border border-amber-500/60 rounded-xl px-3 py-2 font-mono text-base font-extrabold text-ink-amber tabular-nums focus:outline-none"
                />
                <span className="text-xs font-mono text-ink-secondary">karton / unit</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: '1 Shift (8j)', val: Math.max(100, (selectedSku.targetHour || 100) * 8) },
                  { label: '1 Hari (24j)', val: Math.max(300, (selectedSku.targetHour || 100) * 24) },
                  { label: '1.000 ktn', val: 1000 }
                ].map(p => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setSimTargetFgQty(String(p.val))}
                    className="px-2.5 py-1.5 rounded-lg bg-elevated hover:bg-surface border border-border-strong text-[11px] font-bold text-ink-primary"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {simulationResult && (
              <div className="space-y-4">
                {/* Summary KPI Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-canvas border border-border-subtle">
                    <div className="text-[10px] font-bold uppercase text-ink-secondary">
                      Gross FG (Kompensasi Loss)
                    </div>
                    <div className="text-lg font-extrabold font-mono text-ink-primary tabular-nums">
                      {simulationResult.fgGrossQty.toLocaleString('id-ID')}
                    </div>
                    <div className="text-[10px] font-mono text-ink-amber">
                      Loss FG: +{simulationResult.fgLossQty.toFixed(1)} unit
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-canvas border border-border-subtle">
                    <div className="text-[10px] font-bold uppercase text-ink-secondary">
                      Kebutuhan WIP Lv.2 (CK)
                    </div>
                    <div className="text-lg font-extrabold font-mono text-brand tabular-nums">
                      {simulationResult.massBalance.totalWip2GrossKg.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg
                    </div>
                    <div className="text-[10px] font-mono text-ink-secondary">
                      {simulationResult.wipLevel2Requirements.reduce((s, r) => s + r.requiredBatchesCeil, 0)} batch CK (pembulatan)
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-canvas border border-border-subtle">
                    <div className="text-[10px] font-bold uppercase text-ink-secondary">
                      Total Bahan Baku Gross
                    </div>
                    <div className="text-lg font-extrabold font-mono text-ink-emerald tabular-nums">
                      {simulationResult.massBalance.totalRawMaterialGrossKg.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg
                    </div>
                    <div className="text-[10px] font-mono text-ink-secondary">
                      Netto: {simulationResult.massBalance.totalRawMaterialNetKg.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-canvas border border-border-subtle">
                    <div className="text-[10px] font-bold uppercase text-ink-secondary">
                      Overall Process Yield
                    </div>
                    <div className="text-lg font-extrabold font-mono text-ink-amber tabular-nums">
                      {simulationResult.massBalance.overallYieldPct.toFixed(1)}%
                    </div>
                    <div className="text-[10px] font-mono text-ink-rose">
                      Susut proses: {simulationResult.massBalance.totalProcessLossKg.toFixed(1)} kg
                    </div>
                  </div>
                </div>

                {/* CK Batch & Holding Tank Load */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <h5 className="text-xs font-extrabold uppercase tracking-wider text-ink-secondary">
                      1. Kebutuhan Batch Central Kitchen (WIP Lv.2)
                    </h5>
                    <div className="border border-border-subtle rounded-xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-elevated text-[10px] font-bold uppercase text-ink-secondary">
                          <tr>
                            <th className="py-2 px-3">WIP Lv.2 &amp; Mesin CK</th>
                            <th className="py-2 px-2.5 text-right">Gross (kg)</th>
                            <th className="py-2 px-2.5 text-right">Batch</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle bg-canvas">
                          {simulationResult.wipLevel2Requirements.length === 0 ? (
                            <tr>
                              <td colSpan={3} className="p-3 text-center text-ink-muted">
                                Tidak ada kebutuhan WIP Lv.2.
                              </td>
                            </tr>
                          ) : (
                            simulationResult.wipLevel2Requirements.map(req => (
                              <tr key={req.key}>
                                <td className="py-2 px-3">
                                  <div className="font-bold text-ink-primary">{req.itemName}</div>
                                  <div className="text-[10px] font-mono text-ink-secondary">
                                    {req.machineName || 'Mesin CK'} · {req.batchWeightKg} kg/batch
                                  </div>
                                </td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-brand font-bold">
                                  {req.grossKg.toFixed(1)} kg
                                </td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                                  <span className="font-extrabold text-ink-amber">
                                    {req.requiredBatchesCeil} batch
                                  </span>
                                  <span className="block text-[10px] text-ink-secondary">
                                    ({req.requiredBatchesExact.toFixed(2)})
                                  </span>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h5 className="text-xs font-extrabold uppercase tracking-wider text-ink-secondary">
                      2. Beban Holding Tank WIP Lv.2
                    </h5>
                    <div className="border border-border-subtle rounded-xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-elevated text-[10px] font-bold uppercase text-ink-secondary">
                          <tr>
                            <th className="py-2 px-3">Tangki Holding</th>
                            <th className="py-2 px-2.5 text-right">Beban WIP</th>
                            <th className="py-2 px-2.5 text-right">Siklus / Stok</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle bg-canvas">
                          {simulatedTankBurdens.length === 0 ? (
                            <tr>
                              <td colSpan={3} className="p-3 text-center text-ink-muted">
                                Belum ada tangki ditunjuk.
                              </td>
                            </tr>
                          ) : (
                            simulatedTankBurdens.map(tb => {
                              const cycles =
                                tb.capacityKg > 0 ? tb.requiredKg / tb.capacityKg : 0;
                              return (
                                <tr key={tb.tankId}>
                                  <td className="py-2 px-3">
                                    <div className="font-mono font-bold text-brand">
                                      {tb.tankCode}
                                    </div>
                                    <div className="text-[10px] text-ink-secondary truncate">
                                      {tb.tankName}
                                    </div>
                                  </td>
                                  <td className="py-2 px-2.5 text-right font-mono tabular-nums font-bold text-ink-primary">
                                    {tb.requiredKg.toFixed(1)} kg
                                  </td>
                                  <td className="py-2 px-2.5 text-right font-mono tabular-nums text-[10px]">
                                    <span className="text-ink-amber font-bold block">
                                      {tb.capacityKg > 0 ? `${cycles.toFixed(2)}x kap.` : '-'}
                                    </span>
                                    <span className="text-ink-secondary">
                                      Isi skrg: {tb.currentLevelKg.toFixed(0)}/{tb.capacityKg.toFixed(0)} kg
                                    </span>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                {/* Raw Material Breakdown */}
                <div className="space-y-2">
                  <h5 className="text-xs font-extrabold uppercase tracking-wider text-ink-secondary">
                    3. Rincian Kebutuhan Bahan Baku (Raw Material) &amp; Ketersediaan Stok
                  </h5>
                  <div className="border border-border-subtle rounded-xl overflow-x-auto max-h-60 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-elevated text-[10px] font-bold uppercase text-ink-secondary">
                        <tr>
                          <th className="py-2 px-3">Kode &amp; Bahan Baku</th>
                          <th className="py-2 px-2.5 text-right">Netto</th>
                          <th className="py-2 px-2.5 text-right">Loss</th>
                          <th className="py-2 px-2.5 text-right">Gross Dibutuhkan</th>
                          <th className="py-2 px-2.5 text-right">Stok Gudang</th>
                          <th className="py-2 px-3 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle bg-canvas">
                        {simulationResult.rawMaterialRequirements.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-3 text-center text-ink-muted">
                              Belum ada komponen bahan baku pada struktur routing SKU ini.
                            </td>
                          </tr>
                        ) : (
                          simulationResult.rawMaterialRequirements.map(rm => {
                            const matObj = rm.itemId ? materialById.get(rm.itemId) : undefined;
                            const stockKg = matObj ? stockBalances[matObj.id]?.totalActual ?? 0 : 0;
                            const isEnough = !matObj || stockKg >= rm.grossQty;
                            return (
                              <tr key={rm.key}>
                                <td className="py-2 px-3">
                                  <span className="font-mono text-[10px] text-brand font-bold mr-1.5">
                                    {rm.itemCode}
                                  </span>
                                  <span className="font-semibold text-ink-primary">{rm.itemName}</span>
                                </td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-ink-secondary">
                                  {rm.netQty.toFixed(2)} {rm.unit}
                                </td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-ink-amber">
                                  +{rm.lossQty.toFixed(2)}
                                </td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums font-bold text-ink-primary">
                                  {rm.grossQty.toFixed(2)} {rm.unit}
                                </td>
                                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-ink-secondary">
                                  {matObj ? `${stockKg.toFixed(1)} kg` : '-'}
                                </td>
                                <td className="py-2 px-3 text-center">
                                  {matObj ? (
                                    <span
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                                        isEnough
                                          ? 'bg-tint-emerald border-tint-emerald-border text-ink-emerald'
                                          : 'bg-tint-rose border-tint-rose-border text-ink-rose'
                                      }`}
                                    >
                                      {isEnough ? (
                                        <>
                                          <CheckCircle2 className="w-3 h-3" />
                                          <span>CUKUP</span>
                                        </>
                                      ) : (
                                        <>
                                          <AlertTriangle className="w-3 h-3" />
                                          <span>KURANG {(rm.grossQty - stockKg).toFixed(1)}</span>
                                        </>
                                      )}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] text-ink-muted">-</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
};
