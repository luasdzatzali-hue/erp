import React, { useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  AlertTriangle,
  Clock,
  Cpu,
  Cylinder,
  Factory,
  FlaskConical,
  Gauge,
  Layers,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  X
} from 'lucide-react';
import {
  AppState,
  BomNodeArea,
  BomNodeInputSource,
  BomNodeLevel,
  BomNodeUnit,
  BomRoutingNode,
  SKU
} from '../types';

export type CapacityInputUnit = 'PER_HOUR' | 'PACK_PER_MIN';

interface DirectRawSelection {
  materialId: string;
  quantityPerUnit: string;
  unit: BomNodeUnit;
}

interface Wip2TankSourceSelection {
  wip2NodeId: string;
  tankId: string;
}

export interface BomNodeConfiguratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'ADD' | 'EDIT';
  initialLevel?: BomNodeLevel;
  editingNode?: BomRoutingNode | null;
  sku: SKU;
  routingNodes: BomRoutingNode[];
  state: AppState;
  isSuperAdmin: boolean;
  onSaveNodes: (nextNodes: BomRoutingNode[], reasonNote: string) => void;
  onDeleteNode?: (nodeId: string) => void;
  showToast: (msg: string, isError?: boolean) => void;
}

export const BomNodeConfiguratorModal: React.FC<BomNodeConfiguratorModalProps> = ({
  isOpen,
  onClose,
  mode,
  initialLevel = 'WIP_1',
  editingNode,
  sku,
  routingNodes,
  state,
  isSuperAdmin,
  onSaveNodes,
  onDeleteNode,
  showToast
}) => {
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

  const wipById = useMemo(
    () => new Map(state.master.wips.map(w => [w.id, w])),
    [state.master.wips]
  );
  const materialById = useMemo(
    () => new Map(state.master.materials.map(m => [m.id, m])),
    [state.master.materials]
  );
  const tankById = useMemo(
    () => new Map(state.master.tanks.map(t => [t.id, t])),
    [state.master.tanks]
  );

  const [nodeId, setNodeId] = useState('');
  const [level, setLevel] = useState<BomNodeLevel>('WIP_1');
  const [area, setArea] = useState<BomNodeArea>('PRODUCTION_LINE');
  const [parentNodeId, setParentNodeId] = useState('');
  const [itemId, setItemId] = useState('');
  const [itemCode, setItemCode] = useState('');
  const [itemName, setItemName] = useState('');
  const [machineId, setMachineId] = useState('');
  const [quantityPerUnit, setQuantityPerUnit] = useState('1');
  const [unit, setUnit] = useState<BomNodeUnit>('kg');
  const [batchWeightKg, setBatchWeightKg] = useState('100');
  const [processLossPct, setProcessLossPct] = useState('0');
  const [varianceWarningPct, setVarianceWarningPct] = useState('2.0');
  const [varianceCriticalPct, setVarianceCriticalPct] = useState('5.0');
  const [capacityValue, setCapacityValue] = useState('');
  const [capacityInputUnit, setCapacityInputUnit] = useState<CapacityInputUnit>('PER_HOUR');
  const [changeoverMinutes, setChangeoverMinutes] = useState('20');
  const [supplyTankIds, setSupplyTankIds] = useState<string[]>([]);
  const [prevWip1SourceIds, setPrevWip1SourceIds] = useState<string[]>([]);
  const [wip2TankSelections, setWip2TankSelections] = useState<Wip2TankSourceSelection[]>([]);
  const [rawSourceSelections, setRawSourceSelections] = useState<DirectRawSelection[]>([]);
  const [syncRecipeId, setSyncRecipeId] = useState('');
  const [sequenceOrder, setSequenceOrder] = useState('1');
  const [notes, setNotes] = useState('');
  const [auditReason, setAuditReason] = useState('');

  useEffect(() => {
    if (!isOpen) return;

    if (mode === 'EDIT' && editingNode) {
      const capPerHour =
        editingNode.machineCapacityPerHour && editingNode.machineCapacityPerHour > 0
          ? editingNode.machineCapacityPerHour
          : editingNode.idealCycleTimeSec && editingNode.idealCycleTimeSec > 0
          ? Math.round((3600 / editingNode.idealCycleTimeSec) * 100) / 100
          : 0;

      setNodeId(editingNode.nodeId);
      setLevel(editingNode.level);
      setArea(editingNode.area);
      setParentNodeId(editingNode.parentNodeId || fgNode?.nodeId || '');
      setItemId(editingNode.itemId || '');
      setItemCode(editingNode.itemCode || '');
      setItemName(editingNode.itemName || '');
      setMachineId(editingNode.machineId || '');
      setQuantityPerUnit(String(editingNode.quantityPerUnit ?? 1));
      setUnit(editingNode.unit || 'kg');
      setBatchWeightKg(
        String(
          editingNode.batchWeightKg ||
            (editingNode.itemId ? wipById.get(editingNode.itemId)?.batchWeightKg : undefined) ||
            100
        )
      );
      setProcessLossPct(String(editingNode.processLossPct ?? 0));
      setVarianceWarningPct(String(editingNode.varianceWarningPct ?? 2.0));
      setVarianceCriticalPct(String(editingNode.varianceCriticalPct ?? 5.0));
      setCapacityValue(capPerHour > 0 ? String(capPerHour) : '');
      setCapacityInputUnit('PER_HOUR');
      setChangeoverMinutes(
        editingNode.changeoverMinutes !== undefined ? String(editingNode.changeoverMinutes) : '20'
      );
      setSupplyTankIds([...(editingNode.supplyTankIds || [])]);
      setPrevWip1SourceIds(
        (editingNode.inputSources || [])
          .filter(s => s.sourceLevel === 'WIP_1' && s.sourceNodeId)
          .map(s => s.sourceNodeId!)
      );
      setWip2TankSelections(
        (editingNode.inputSources || [])
          .filter(s => s.sourceLevel === 'WIP_2' && s.sourceNodeId)
          .map(s => ({
            wip2NodeId: s.sourceNodeId!,
            tankId: s.tankId || ''
          }))
      );
      setRawSourceSelections(
        (editingNode.inputSources || [])
          .filter(s => s.sourceLevel === 'RAW_MATERIAL' && s.itemId)
          .map(s => ({
            materialId: s.itemId!,
            quantityPerUnit: String(s.quantityPerUnit || 0),
            unit: s.unit || 'kg'
          }))
      );
      setSyncRecipeId('');
      setSequenceOrder(String(editingNode.sequenceOrder ?? 1));
      setNotes(editingNode.notes || '');
      setAuditReason('');
    } else {
      const targetLevel = initialLevel;
      const newId = `node_${targetLevel.toLowerCase()}_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 6)}`;
      const defaultParent =
        targetLevel === 'FG'
          ? ''
          : targetLevel === 'WIP_1'
          ? fgNode?.nodeId || ''
          : targetLevel === 'WIP_2'
          ? wip1Nodes[0]?.nodeId || fgNode?.nodeId || ''
          : wip2Nodes[0]?.nodeId || wip1Nodes[0]?.nodeId || fgNode?.nodeId || '';

      setNodeId(newId);
      setLevel(targetLevel);
      setArea(
        targetLevel === 'WIP_2' || targetLevel === 'RAW_MATERIAL'
          ? 'CENTRAL_KITCHEN'
          : 'PRODUCTION_LINE'
      );
      setParentNodeId(defaultParent);
      setItemId('');
      setItemCode('');
      setItemName('');
      setMachineId('');
      setQuantityPerUnit('1');
      setUnit(targetLevel === 'FG' ? 'pcs' : 'kg');
      setBatchWeightKg('100');
      setProcessLossPct('0');
      setVarianceWarningPct('2.0');
      setVarianceCriticalPct('5.0');
      setCapacityValue('');
      setCapacityInputUnit('PER_HOUR');
      setChangeoverMinutes('20');
      setSupplyTankIds([]);
      setPrevWip1SourceIds([]);
      setWip2TankSelections([]);
      setRawSourceSelections([]);
      setSyncRecipeId('');
      setSequenceOrder(
        String(
          targetLevel === 'WIP_1'
            ? wip1Nodes.length + 1
            : targetLevel === 'WIP_2'
            ? wip2Nodes.length + 1
            : 1
        )
      );
      setNotes('');
      setAuditReason('');
    }
  }, [isOpen, mode, editingNode, initialLevel, fgNode, wip1Nodes, wip2Nodes, wipById]);

  const previewCapPerHour = useMemo(() => {
    const val = parseFloat(capacityValue);
    if (!Number.isFinite(val) || val <= 0) return 0;
    return capacityInputUnit === 'PACK_PER_MIN' ? val * 60 : val;
  }, [capacityValue, capacityInputUnit]);

  const parsedLoss = Math.min(99, Math.max(0, parseFloat(processLossPct) || 0));
  const parsedWarn = Math.max(0, parseFloat(varianceWarningPct) || 0);
  const parsedCrit = Math.max(parsedWarn, parseFloat(varianceCriticalPct) || 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      showToast('Mode Read-Only: Hanya Super Admin yang dapat menyimpan konfigurasi node BOM.', true);
      return;
    }

    const qtyPerUnit = Math.max(0, parseFloat(quantityPerUnit) || 0);
    const capacityPerHour =
      previewCapPerHour > 0 ? Math.round(previewCapPerHour * 100) / 100 : undefined;
    const idealCycleTimeSec =
      capacityPerHour && capacityPerHour > 0
        ? Math.round((3600 / capacityPerHour) * 1000) / 1000
        : undefined;
    const parsedChangeover = parseFloat(changeoverMinutes);
    const resolvedChangeover =
      Number.isFinite(parsedChangeover) && parsedChangeover >= 0 ? parsedChangeover : undefined;

    const machineObj = state.master.machines.find(m => m.id === machineId);
    const selectedWipObj = itemId ? wipById.get(itemId) : undefined;
    const selectedMatObj = itemId ? materialById.get(itemId) : undefined;

    const resolvedCode =
      itemCode.trim() ||
      selectedWipObj?.code ||
      selectedMatObj?.code ||
      (level === 'FG' ? sku.code || sku.id : nodeId);

    const resolvedName =
      itemName.trim() ||
      selectedWipObj?.name ||
      selectedMatObj?.name ||
      (level === 'FG' ? sku.name : 'Node Proses');

    const builtSources: BomNodeInputSource[] = [];
    if (level === 'WIP_1') {
      for (const prevId of prevWip1SourceIds) {
        const n = routingNodes.find(x => x.nodeId === prevId);
        if (n) {
          builtSources.push({
            sourceNodeId: n.nodeId,
            sourceLevel: 'WIP_1',
            itemId: n.itemId,
            itemCode: n.itemCode,
            itemName: n.itemName,
            quantityPerUnit: n.quantityPerUnit || 1,
            unit: n.unit
          });
        }
      }
      for (const sel of wip2TankSelections) {
        const n = routingNodes.find(x => x.nodeId === sel.wip2NodeId);
        if (n) {
          builtSources.push({
            sourceNodeId: n.nodeId,
            sourceLevel: 'WIP_2',
            itemId: n.itemId,
            itemCode: n.itemCode,
            itemName: n.itemName,
            tankId: sel.tankId || n.supplyTankIds[0],
            quantityPerUnit: 1,
            unit: 'kg'
          });
        }
      }
      for (const rawSel of rawSourceSelections) {
        const m = materialById.get(rawSel.materialId);
        const q = parseFloat(rawSel.quantityPerUnit) || 0;
        if (m && q > 0) {
          builtSources.push({
            sourceLevel: 'RAW_MATERIAL',
            itemId: m.id,
            itemCode: m.code || m.id,
            itemName: m.name,
            quantityPerUnit: q,
            unit: rawSel.unit
          });
        }
      }
    }

    const newNode: BomRoutingNode = {
      nodeId,
      parentNodeId: level === 'FG' ? null : parentNodeId || fgNode?.nodeId || null,
      level,
      itemId: itemId || editingNode?.itemId,
      itemCode: resolvedCode,
      itemName: resolvedName,
      area,
      machineId: machineObj?.id || undefined,
      machineName: machineObj ? `${machineObj.code} · ${machineObj.name}` : undefined,
      idealCycleTimeSec,
      machineCapacityPerHour: capacityPerHour,
      changeoverMinutes: level === 'RAW_MATERIAL' ? undefined : resolvedChangeover,
      supplyTankIds: level === 'WIP_2' || level === 'WIP_1' ? [...supplyTankIds] : [],
      inputSources:
        level === 'WIP_1'
          ? builtSources
          : editingNode?.inputSources || [],
      quantityPerUnit: level === 'FG' ? 1 : qtyPerUnit,
      unit,
      batchWeightKg:
        level === 'WIP_2'
          ? Math.max(0.1, parseFloat(batchWeightKg) || selectedWipObj?.batchWeightKg || 100)
          : undefined,
      processLossPct: parsedLoss,
      varianceWarningPct: parsedWarn,
      varianceCriticalPct: parsedCrit,
      sequenceOrder: parseInt(sequenceOrder, 10) || 1,
      notes: notes.trim() || undefined
    };

    let nextNodes =
      mode === 'ADD'
        ? [...routingNodes, newNode]
        : routingNodes.map(n => (n.nodeId === newNode.nodeId ? newNode : n));

    if (level === 'WIP_2' && syncRecipeId) {
      const recipe = (state.master.recipes || []).find(r => r.id === syncRecipeId);
      if (recipe) {
        const bw = newNode.batchWeightKg || recipe.totalWeightKg || 100;
        const generatedRawNodes: BomRoutingNode[] = recipe.items.map((item, idx) => {
          const mat = materialById.get(item.materialId);
          return {
            nodeId: `node_raw_${newNode.nodeId}_${item.materialId}_${idx}`,
            parentNodeId: newNode.nodeId,
            level: 'RAW_MATERIAL',
            itemId: item.materialId,
            itemCode: item.materialCode || mat?.code || item.materialId,
            itemName: item.materialName || mat?.name || 'Material',
            area: 'CENTRAL_KITCHEN',
            supplyTankIds: [],
            inputSources: [],
            quantityPerUnit: bw > 0 ? Math.round((item.amountKg / bw) * 100000) / 100000 : 0,
            unit: 'kg',
            processLossPct: 0,
            varianceWarningPct: parsedWarn,
            varianceCriticalPct: parsedCrit,
            sequenceOrder: idx + 1
          };
        });
        nextNodes = [
          ...nextNodes.filter(
            n => !(n.parentNodeId === newNode.nodeId && n.level === 'RAW_MATERIAL')
          ),
          ...generatedRawNodes
        ];
      }
    }

    const reason =
      auditReason.trim() ||
      `${mode === 'ADD' ? 'Tambah' : 'Konfigurasi'} node ${level} (${resolvedName})`;
    onSaveNodes(nextNodes, reason);
    onClose();
  };

  return (
    <Dialog.Root open={isOpen} onOpenChange={open => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[96vw] max-w-3xl max-h-[92vh] overflow-y-auto bg-surface border border-border-strong rounded-2xl p-5 shadow-2xl space-y-4">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-border-subtle">
            <div>
              <Dialog.Title className="text-base font-extrabold text-ink-primary flex items-center gap-2">
                <Factory className="w-4 h-4 text-brand" />
                <span>
                  {mode === 'ADD'
                    ? 'Tambah Node Process Routing & BOM'
                    : 'Konfigurasi Node Process Routing & BOM'}
                </span>
              </Dialog.Title>
              <Dialog.Description className="text-xs text-ink-secondary mt-0.5">
                SKU: <strong>{sku.code ? `[${sku.code}] ` : ''}{sku.name}</strong> · Kelola identitas node, mesin produksi, suplai tank/assembly, dan batas toleransi variance.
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

          {!isSuperAdmin && (
            <div className="p-3 rounded-xl bg-tint-amber border border-tint-amber-border text-xs text-ink-amber flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Mode Read-Only: Hanya Super Admin yang dapat mengubah parameter node BOM.</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {/* A. IDENTITAS & LEVEL ITEM */}
            <fieldset disabled={!isSuperAdmin} className="p-3.5 rounded-xl bg-canvas border border-border-subtle space-y-3">
              <legend className="px-1.5 text-[10px] font-extrabold uppercase tracking-wider text-brand flex items-center gap-1">
                <Layers className="w-3.5 h-3.5" />
                <span>A. Identitas &amp; Level Item</span>
              </legend>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block font-bold text-ink-secondary">Level Node</label>
                  <select
                    value={level}
                    disabled={mode === 'EDIT' && level === 'FG'}
                    onChange={e => {
                      const lvl = e.target.value as BomNodeLevel;
                      setLevel(lvl);
                      setArea(lvl === 'WIP_2' || lvl === 'RAW_MATERIAL' ? 'CENTRAL_KITCHEN' : 'PRODUCTION_LINE');
                    }}
                    className="w-full bg-surface border border-border-strong rounded-xl px-3 py-2 text-ink-primary font-semibold"
                  >
                    <option value="WIP_1">WIP Lv.1 (Mesin Line &amp; Assembly)</option>
                    <option value="WIP_2">WIP Lv.2 (Central Kitchen &amp; Tank)</option>
                    <option value="RAW_MATERIAL">Raw Material (Bahan Baku)</option>
                    {level === 'FG' && <option value="FG">Finish Goods (FG)</option>}
                  </select>
                </div>

                {level !== 'FG' && (
                  <div className="space-y-1 sm:col-span-2">
                    <label className="block font-bold text-ink-secondary">Parent Node Tujuan</label>
                    <select
                      value={parentNodeId}
                      onChange={e => setParentNodeId(e.target.value)}
                      className="w-full bg-surface border border-border-strong rounded-xl px-3 py-2 text-ink-primary font-semibold"
                    >
                      {routingNodes
                        .filter(n => n.nodeId !== nodeId && n.level !== 'RAW_MATERIAL')
                        .map(n => (
                          <option key={n.nodeId} value={n.nodeId}>
                            [{n.level}] {n.itemCode} · {n.itemName}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </div>

              {level !== 'FG' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(level === 'WIP_1' || level === 'WIP_2') && (
                    <div className="space-y-1">
                      <label className="block font-bold text-ink-secondary">
                        Tautkan ke Master WIP {level === 'WIP_1' ? '(Opsional)' : ''}
                      </label>
                      <select
                        value={itemId}
                        onChange={e => {
                          const id = e.target.value;
                          setItemId(id);
                          const w = wipById.get(id);
                          if (w) {
                            setItemCode(w.code || w.id);
                            setItemName(level === 'WIP_1' ? `Proses Line: ${w.name}` : w.name);
                            setBatchWeightKg(String(w.batchWeightKg || 100));
                          }
                        }}
                        className="w-full bg-surface border border-border-strong rounded-xl px-3 py-2 text-ink-primary"
                      >
                        <option value="">-- Kustom / Pilih Master WIP --</option>
                        {state.master.wips.map(w => (
                          <option key={w.id} value={w.id}>
                            {w.code} · {w.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {level === 'RAW_MATERIAL' && (
                    <div className="space-y-1">
                      <label className="block font-bold text-ink-secondary">Pilih Raw Material *</label>
                      <select
                        value={itemId}
                        required
                        onChange={e => {
                          const id = e.target.value;
                          setItemId(id);
                          const m = materialById.get(id);
                          if (m) {
                            setItemCode(m.code || m.id);
                            setItemName(m.name);
                          }
                        }}
                        className="w-full bg-surface border border-border-strong rounded-xl px-3 py-2 text-ink-primary"
                      >
                        <option value="">-- Pilih Material --</option>
                        {state.master.materials.map(m => (
                          <option key={m.id} value={m.id}>
                            {m.code} · {m.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1 col-span-1">
                      <label className="block font-bold text-ink-secondary">Kode Node</label>
                      <input
                        type="text"
                        value={itemCode}
                        onChange={e => setItemCode(e.target.value)}
                        placeholder="WIP-OVN"
                        className="w-full bg-surface border border-border-strong rounded-xl px-2.5 py-2 font-mono text-ink-primary"
                      />
                    </div>
                    <div className="space-y-1 col-span-2">
                      <label className="block font-bold text-ink-secondary">Nama Item / Proses *</label>
                      <input
                        type="text"
                        required
                        value={itemName}
                        onChange={e => setItemName(e.target.value)}
                        placeholder="Baking Oven / Cream Spreader"
                        className="w-full bg-surface border border-border-strong rounded-xl px-3 py-2 font-semibold text-ink-primary"
                      />
                    </div>
                  </div>
                </div>
              )}

              {level !== 'FG' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="block font-bold text-ink-secondary">Rasio Qty per 1 Unit Parent</label>
                    <input
                      type="number"
                      step="0.0001"
                      min="0"
                      value={quantityPerUnit}
                      onChange={e => setQuantityPerUnit(e.target.value)}
                      className="w-full bg-surface border border-border-strong rounded-xl px-3 py-2 font-mono font-bold text-ink-primary"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-bold text-ink-secondary">Satuan</label>
                    <select
                      value={unit}
                      onChange={e => setUnit(e.target.value as BomNodeUnit)}
                      className="w-full bg-surface border border-border-strong rounded-xl px-3 py-2 font-mono text-ink-primary"
                    >
                      <option value="kg">kg</option>
                      <option value="batch">batch</option>
                      <option value="pcs">pcs</option>
                    </select>
                  </div>
                  {level === 'WIP_2' ? (
                    <div className="space-y-1">
                      <label className="block font-bold text-ink-secondary">Bobot 1 Batch CK (kg)</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={batchWeightKg}
                        onChange={e => setBatchWeightKg(e.target.value)}
                        className="w-full bg-surface border border-border-strong rounded-xl px-3 py-2 font-mono font-bold text-ink-primary"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <label className="block font-bold text-ink-secondary">Urutan Alur Line</label>
                      <input
                        type="number"
                        min="1"
                        value={sequenceOrder}
                        onChange={e => setSequenceOrder(e.target.value)}
                        className="w-full bg-surface border border-border-strong rounded-xl px-3 py-2 font-mono font-bold text-ink-primary"
                      />
                    </div>
                  )}
                </div>
              )}
            </fieldset>

            {/* B. ROUTING MESIN & AREA */}
            <fieldset disabled={!isSuperAdmin} className="p-3.5 rounded-xl bg-canvas border border-border-subtle space-y-3">
              <legend className="px-1.5 text-[10px] font-extrabold uppercase tracking-wider text-ink-amber flex items-center gap-1">
                <Cpu className="w-3.5 h-3.5" />
                <span>B. Routing Mesin, Area &amp; Parameter Changeover</span>
              </legend>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block font-bold text-ink-secondary">Area Produksi</label>
                  <select
                    value={area}
                    onChange={e => setArea(e.target.value as BomNodeArea)}
                    className="w-full bg-surface border border-border-strong rounded-xl px-3 py-2 text-ink-primary font-semibold"
                  >
                    <option value="PRODUCTION_LINE">PRODUCTION_LINE</option>
                    <option value="CENTRAL_KITCHEN">CENTRAL_KITCHEN</option>
                  </select>
                </div>

                {level !== 'RAW_MATERIAL' && (
                  <div className="space-y-1 sm:col-span-2">
                    <label className="block font-bold text-ink-secondary">
                      Mesin Spesifik ({area === 'CENTRAL_KITCHEN' ? 'Central Kitchen' : 'Line Produksi'})
                    </label>
                    <select
                      value={machineId}
                      onChange={e => setMachineId(e.target.value)}
                      className="w-full bg-surface border border-border-strong rounded-xl px-3 py-2 text-ink-primary"
                    >
                      <option value="">-- Tanpa Mesin Khusus --</option>
                      {state.master.machines.map(m => (
                        <option key={m.id} value={m.id}>
                          {m.code} · {m.name} ({m.line})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {level !== 'RAW_MATERIAL' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1 sm:col-span-2">
                    <label className="block font-bold text-ink-secondary flex items-center gap-1">
                      <Gauge className="w-3.5 h-3.5 text-brand" />
                      <span>Kapasitas Standar Mesin (Penentu Bottleneck OEE)</span>
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={capacityValue}
                        onChange={e => setCapacityValue(e.target.value)}
                        placeholder="Misal: 180 atau 140"
                        className="flex-1 min-w-[120px] bg-surface border border-border-strong rounded-xl px-3 py-2 font-mono font-bold text-ink-primary"
                      />
                      <select
                        value={capacityInputUnit}
                        onChange={e => setCapacityInputUnit(e.target.value as CapacityInputUnit)}
                        className="bg-surface border border-border-strong rounded-xl px-2.5 py-2 font-semibold text-ink-primary"
                      >
                        <option value="PER_HOUR">kg/jam atau ktn/jam</option>
                        <option value="PACK_PER_MIN">pack/menit (×60)</option>
                      </select>
                      {previewCapPerHour > 0 && (
                        <span className="px-2 py-1 rounded-lg bg-tint-cyan border border-tint-cyan-border font-mono text-[10px] font-bold text-brand">
                          {previewCapPerHour.toFixed(1)}/jam · {(3600 / previewCapPerHour).toFixed(2)}s
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block font-bold text-ink-secondary flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-ink-amber" />
                      <span>Standar Changeover (menit)</span>
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={changeoverMinutes}
                      onChange={e => setChangeoverMinutes(e.target.value)}
                      className="w-full bg-surface border border-border-strong rounded-xl px-3 py-2 font-mono font-bold text-ink-primary"
                    />
                  </div>
                </div>
              )}
            </fieldset>

            {/* C. SUPPLY & ASSEMBLY CONFIG */}
            {level === 'WIP_2' && (
              <fieldset disabled={!isSuperAdmin} className="p-3.5 rounded-xl bg-canvas border border-cyan-500/30 space-y-3">
                <legend className="px-1.5 text-[10px] font-extrabold uppercase tracking-wider text-brand flex items-center gap-1">
                  <Cylinder className="w-3.5 h-3.5" />
                  <span>C. Konfigurasi Holding Tank Tujuan &amp; Resep Raw Material</span>
                </legend>
                <div className="space-y-1.5">
                  <label className="block font-bold text-ink-secondary">
                    Multi-Select Holding Tank Tujuan (Interlock Operator &amp; Handover Tangki)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {state.master.tanks.map(t => {
                      const selected = supplyTankIds.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() =>
                            setSupplyTankIds(prev =>
                              selected ? prev.filter(id => id !== t.id) : [...prev, t.id]
                            )
                          }
                          className={`px-2.5 py-1.5 rounded-lg border font-mono text-[11px] font-bold transition ${
                            selected
                              ? 'bg-cyan-600 border-cyan-500 text-white'
                              : 'bg-surface border-border-subtle text-ink-secondary hover:text-ink-primary'
                          }`}
                        >
                          {t.code} · {t.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block font-bold text-ink-secondary">
                    Sinkronkan Komponen Raw Material dari Master Resep (Opsional)
                  </label>
                  <select
                    value={syncRecipeId}
                    onChange={e => setSyncRecipeId(e.target.value)}
                    className="w-full bg-surface border border-border-strong rounded-xl px-3 py-2 text-ink-primary"
                  >
                    <option value="">-- Pertahankan node Raw Material saat ini --</option>
                    {(state.master.recipes || [])
                      .filter(r => !itemId || r.wipId === itemId)
                      .map(r => (
                        <option key={r.id} value={r.id}>
                          {r.recipeCode} · {r.recipeName} ({r.items.length} bahan, {r.totalWeightKg.toFixed(1)} kg)
                        </option>
                      ))}
                  </select>
                </div>
              </fieldset>
            )}

            {level === 'WIP_1' && (
              <fieldset disabled={!isSuperAdmin} className="p-3.5 rounded-xl bg-canvas border border-emerald-500/30 space-y-3">
                <legend className="px-1.5 text-[10px] font-extrabold uppercase tracking-wider text-ink-emerald flex items-center gap-1">
                  <FlaskConical className="w-3.5 h-3.5" />
                  <span>C. Sumber Input Assembly Mesin Line (WIP Lv.1 + Holding Tank WIP Lv.2 + Raw Material)</span>
                </legend>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-ink-secondary block">
                      1. Output Mesin Line Sebelumnya (WIP Lv.1):
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {wip1Nodes
                        .filter(w => w.nodeId !== nodeId)
                        .map(w => {
                          const checked = prevWip1SourceIds.includes(w.nodeId);
                          return (
                            <button
                              key={w.nodeId}
                              type="button"
                              onClick={() =>
                                setPrevWip1SourceIds(prev =>
                                  checked ? prev.filter(id => id !== w.nodeId) : [...prev, w.nodeId]
                                )
                              }
                              className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition ${
                                checked
                                  ? 'bg-emerald-600 border-emerald-500 text-white'
                                  : 'bg-surface border-border-subtle text-ink-secondary'
                              }`}
                            >
                              #{w.sequenceOrder || 1} {w.itemName}
                            </button>
                          );
                        })}
                      {wip1Nodes.filter(w => w.nodeId !== nodeId).length === 0 && (
                        <span className="text-[11px] text-ink-muted">Belum ada mesin WIP Lv.1 lain.</span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold text-ink-secondary block">
                      2. Suplai WIP Lv.2 dari Holding Tank:
                    </span>
                    <div className="space-y-1.5">
                      {wip2Nodes.map(w2 => {
                        const sel = wip2TankSelections.find(s => s.wip2NodeId === w2.nodeId);
                        const checked = Boolean(sel);
                        const candidateTanks =
                          w2.supplyTankIds.length > 0
                            ? w2.supplyTankIds.map(tid => tankById.get(tid)).filter(Boolean)
                            : state.master.tanks;

                        return (
                          <div key={w2.nodeId} className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setWip2TankSelections(prev =>
                                  checked
                                    ? prev.filter(s => s.wip2NodeId !== w2.nodeId)
                                    : [
                                        ...prev,
                                        { wip2NodeId: w2.nodeId, tankId: w2.supplyTankIds[0] || '' }
                                      ]
                                )
                              }
                              className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition shrink-0 ${
                                checked
                                  ? 'bg-cyan-600 border-cyan-500 text-white'
                                  : 'bg-surface border-border-subtle text-ink-secondary'
                              }`}
                            >
                              {w2.itemName}
                            </button>
                            {checked && (
                              <select
                                value={sel?.tankId || ''}
                                onChange={e =>
                                  setWip2TankSelections(prev =>
                                    prev.map(s =>
                                      s.wip2NodeId === w2.nodeId ? { ...s, tankId: e.target.value } : s
                                    )
                                  )
                                }
                                className="flex-1 bg-surface border border-border-strong rounded-lg px-2 py-1 text-[10px] font-mono text-ink-primary"
                              >
                                <option value="">-- Pilih Tangki --</option>
                                {candidateTanks.map(t =>
                                  t ? (
                                    <option key={t.id} value={t.id}>
                                      {t.code} · {t.name}
                                    </option>
                                  ) : null
                                )}
                              </select>
                            )}
                          </div>
                        );
                      })}
                      {wip2Nodes.length === 0 && (
                        <span className="text-[11px] text-ink-muted">Belum ada node WIP Lv.2.</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Direct Raw Material inputs in Line Assembly */}
                <div className="pt-2 border-t border-border-subtle space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-ink-secondary">
                      3. Raw Material Langsung ke Mesin Line (Opsional, misal Topping / Foil / Karton):
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setRawSourceSelections(prev => [
                          ...prev,
                          {
                            materialId: state.master.materials[0]?.id || '',
                            quantityPerUnit: '0.1',
                            unit: 'kg'
                          }
                        ])
                      }
                      className="px-2 py-1 rounded-lg bg-elevated hover:bg-surface border border-border-strong text-[10px] font-bold text-brand flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Tambah Raw Langsung</span>
                    </button>
                  </div>
                  {rawSourceSelections.map((rawSel, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <select
                        value={rawSel.materialId}
                        onChange={e =>
                          setRawSourceSelections(prev =>
                            prev.map((row, i) => (i === idx ? { ...row, materialId: e.target.value } : row))
                          )
                        }
                        className="col-span-6 bg-surface border border-border-strong rounded-lg px-2 py-1.5 text-[11px] text-ink-primary"
                      >
                        <option value="">-- Pilih Material --</option>
                        {state.master.materials.map(m => (
                          <option key={m.id} value={m.id}>
                            {m.code} · {m.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        step="0.0001"
                        min="0"
                        value={rawSel.quantityPerUnit}
                        onChange={e =>
                          setRawSourceSelections(prev =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, quantityPerUnit: e.target.value } : row
                            )
                          )
                        }
                        className="col-span-3 bg-surface border border-border-strong rounded-lg px-2 py-1.5 font-mono text-[11px] text-ink-primary"
                      />
                      <select
                        value={rawSel.unit}
                        onChange={e =>
                          setRawSourceSelections(prev =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, unit: e.target.value as BomNodeUnit } : row
                            )
                          )
                        }
                        className="col-span-2 bg-surface border border-border-strong rounded-lg px-2 py-1.5 font-mono text-[11px] text-ink-primary"
                      >
                        <option value="kg">kg</option>
                        <option value="pcs">pcs</option>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setRawSourceSelections(prev => prev.filter((_, i) => i !== idx))
                        }
                        className="col-span-1 p-1.5 rounded-lg bg-elevated hover:bg-tint-rose text-ink-rose flex justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </fieldset>
            )}

            {/* D. LOSS & VARIANCE TOLERANCE */}
            <fieldset disabled={!isSuperAdmin} className="p-3.5 rounded-xl bg-canvas border border-border-subtle space-y-3">
              <legend className="px-1.5 text-[10px] font-extrabold uppercase tracking-wider text-ink-rose flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>D. Expected Process Loss &amp; Batas Toleransi Variance OEE</span>
              </legend>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block font-bold text-ink-secondary">Process Loss / Yield (%)</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="99"
                      value={processLossPct}
                      onChange={e => setProcessLossPct(e.target.value)}
                      className="flex-1 bg-surface border border-border-strong rounded-xl px-3 py-2 font-mono font-bold text-ink-primary"
                    />
                    <span className="font-mono text-[11px] font-bold text-ink-emerald shrink-0">
                      Yield {(100 - parsedLoss).toFixed(1)}%
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block font-bold text-ink-amber">
                    Toleransi Warning Amber (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={varianceWarningPct}
                    onChange={e => setVarianceWarningPct(e.target.value)}
                    className="w-full bg-surface border border-amber-500/50 rounded-xl px-3 py-2 font-mono font-bold text-ink-amber"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block font-bold text-ink-rose">
                    Toleransi Critical Red (%)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={varianceCriticalPct}
                    onChange={e => setVarianceCriticalPct(e.target.value)}
                    className="w-full bg-surface border border-rose-500/50 rounded-xl px-3 py-2 font-mono font-bold text-ink-rose"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block font-bold text-ink-secondary">Catatan Teknis Node</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                    placeholder="Contoh: Parameter suhu oven zone 1-4 / viskositas"
                    className="w-full bg-surface border border-border-strong rounded-xl px-3 py-2 text-ink-primary"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block font-bold text-ink-secondary">
                    Alasan Audit Perubahan (MASTER_BOM)
                  </label>
                  <input
                    type="text"
                    value={auditReason}
                    onChange={e => setAuditReason(e.target.value)}
                    placeholder="Misal: Kalibrasi baking loss 4.5% & changeover 25 menit"
                    className="w-full bg-surface border border-border-strong rounded-xl px-3 py-2 text-ink-primary"
                  />
                </div>
              </div>
            </fieldset>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-border-subtle">
              <div>
                {isSuperAdmin && mode === 'EDIT' && level !== 'FG' && onDeleteNode && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteNode(nodeId);
                      onClose();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-tint-rose hover:bg-rose-600/30 border border-tint-rose-border text-ink-rose text-xs font-bold flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus Node</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Dialog.Close asChild>
                  <button
                    type="button"
                    className="px-4 py-2 rounded-xl bg-elevated hover:bg-canvas border border-border-strong text-xs font-bold text-ink-secondary"
                  >
                    Tutup
                  </button>
                </Dialog.Close>
                {isSuperAdmin && (
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Simpan &amp; Audit Routing</span>
                  </button>
                )}
              </div>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
