import {
  BomNodeArea,
  BomNodeLevel,
  BomNodeUnit,
  BomRoutingNode,
  SKU,
  SkuBomRouting,
  WIP,
  WipTank
} from '../types';

export type SkuBomInput = SkuBomRouting | BomRoutingNode[];

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function round3(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 1000) / 1000;
}

function round4(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 10000) / 10000;
}

function clampLossPct(lossPct?: number): number {
  const raw = Number(lossPct);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(99.9, raw);
}

function grossMultiplier(lossPct?: number): number {
  const clamped = clampLossPct(lossPct);
  return 1 / (1 - clamped / 100);
}

export function extractBomNodes(skuBom: SkuBomInput | null | undefined): {
  skuId: string;
  skuCode: string;
  skuName: string;
  nodes: BomRoutingNode[];
} {
  if (!skuBom) {
    return { skuId: '', skuCode: '', skuName: '', nodes: [] };
  }
  if (Array.isArray(skuBom)) {
    const fgNode = skuBom.find(n => n.level === 'FG');
    return {
      skuId: fgNode?.itemId || '',
      skuCode: fgNode?.itemCode || '',
      skuName: fgNode?.itemName || '',
      nodes: skuBom
    };
  }
  return {
    skuId: skuBom.skuId || '',
    skuCode: skuBom.skuCode || '',
    skuName: skuBom.skuName || '',
    nodes: Array.isArray(skuBom.nodes) ? skuBom.nodes : []
  };
}

export interface ExplodedNodeRequirement {
  nodeId: string;
  parentNodeId: string | null;
  level: BomNodeLevel;
  itemId?: string;
  itemCode: string;
  itemName: string;
  area: BomNodeArea;
  machineId?: string;
  machineName?: string;
  supplyTankIds: string[];
  netRequiredQty: number;
  grossRequiredQty: number;
  processLossPct: number;
  processLossQty: number;
  unit: BomNodeUnit;
  batchWeightKg?: number;
  batchCountExact?: number;
  batchCountCeil?: number;
}

export interface ExplodedWipLevel1Requirement {
  key: string;
  itemId?: string;
  itemCode: string;
  itemName: string;
  netQty: number;
  grossQty: number;
  lossQty: number;
  unit: BomNodeUnit;
  machineNames: string[];
  nodeIds: string[];
}

export interface ExplodedWipLevel2Requirement {
  key: string;
  itemId?: string;
  itemCode: string;
  itemName: string;
  netKg: number;
  grossKg: number;
  lossKg: number;
  batchWeightKg: number;
  requiredBatchesExact: number;
  requiredBatchesCeil: number;
  supplyTankIds: string[];
  machineId?: string;
  machineName?: string;
  nodeIds: string[];
}

export interface ExplodedRawMaterialRequirement {
  key: string;
  itemId?: string;
  itemCode: string;
  itemName: string;
  netQty: number;
  grossQty: number;
  lossQty: number;
  unit: BomNodeUnit;
  nodeIds: string[];
}

export interface BomExplosionResult {
  skuId: string;
  skuCode: string;
  skuName: string;
  targetFgQty: number;
  fgGrossQty: number;
  fgLossQty: number;
  nodes: ExplodedNodeRequirement[];
  wipLevel1Requirements: ExplodedWipLevel1Requirement[];
  wipLevel2Requirements: ExplodedWipLevel2Requirement[];
  rawMaterialRequirements: ExplodedRawMaterialRequirement[];
  massBalance: {
    totalWip1GrossKg: number;
    totalWip2GrossKg: number;
    totalRawMaterialNetKg: number;
    totalRawMaterialGrossKg: number;
    totalProcessLossKg: number;
    overallYieldPct: number;
  };
}

export interface ExplodeSkuBomOptions {
  wips?: WIP[];
}

/**
 * Menghitung kebutuhan produksi mundur (backward explosion) multi-level:
 * Finish Goods -> WIP Lv.1 (Line) -> WIP Lv.2 (Central Kitchen kg & batch) -> Raw Material,
 * lengkap dengan kompensasi processLossPct pada setiap level proses.
 */
export function explodeSkuBom(
  skuBom: SkuBomInput,
  targetFgQty: number,
  options?: ExplodeSkuBomOptions
): BomExplosionResult {
  const { skuId, skuCode, skuName, nodes } = extractBomNodes(skuBom);
  const safeTargetFg = Math.max(0, Number(targetFgQty) || 0);

  const emptyResult: BomExplosionResult = {
    skuId,
    skuCode,
    skuName,
    targetFgQty: safeTargetFg,
    fgGrossQty: safeTargetFg,
    fgLossQty: 0,
    nodes: [],
    wipLevel1Requirements: [],
    wipLevel2Requirements: [],
    rawMaterialRequirements: [],
    massBalance: {
      totalWip1GrossKg: 0,
      totalWip2GrossKg: 0,
      totalRawMaterialNetKg: 0,
      totalRawMaterialGrossKg: 0,
      totalProcessLossKg: 0,
      overallYieldPct: 100
    }
  };

  if (nodes.length === 0) {
    return emptyResult;
  }

  const nodeById = new Map<string, BomRoutingNode>();
  const childrenByParentId = new Map<string, BomRoutingNode[]>();
  const wipById = new Map((options?.wips || []).map(w => [w.id, w]));
  const wipByCode = new Map(
    (options?.wips || [])
      .filter(w => Boolean(w.code))
      .map(w => [w.code.toLowerCase(), w])
  );

  for (const n of nodes) {
    nodeById.set(n.nodeId, n);
    if (n.parentNodeId) {
      const arr = childrenByParentId.get(n.parentNodeId) || [];
      arr.push(n);
      childrenByParentId.set(n.parentNodeId, arr);
    }
  }

  const rootNodes = nodes.filter(n => n.level === 'FG' || n.parentNodeId === null);
  const primaryFg =
    rootNodes.find(n => n.level === 'FG' && (!skuId || n.itemId === skuId)) ||
    rootNodes.find(n => n.level === 'FG') ||
    rootNodes[0];

  if (!primaryFg) {
    return emptyResult;
  }

  const explodedNodes: ExplodedNodeRequirement[] = [];
  const wip1Agg = new Map<string, ExplodedWipLevel1Requirement>();
  const wip2Agg = new Map<string, ExplodedWipLevel2Requirement>();
  const rawAgg = new Map<string, ExplodedRawMaterialRequirement>();

  const resolveBatchWeightKg = (node: BomRoutingNode, directChildren: BomRoutingNode[]): number => {
    if (node.batchWeightKg && node.batchWeightKg > 0) return node.batchWeightKg;
    const matchedWip =
      (node.itemId ? wipById.get(node.itemId) : undefined) ||
      (node.itemCode ? wipByCode.get(node.itemCode.toLowerCase()) : undefined);
    if (matchedWip && matchedWip.batchWeightKg > 0) return matchedWip.batchWeightKg;
    // Fallback: if unit is 'batch', sum raw material inputs per batch
    if (node.unit === 'batch') {
      const childSum = directChildren.reduce((s, c) => s + Math.max(0, c.quantityPerUnit || 0), 0);
      if (childSum > 0) return childSum;
      const srcSum = (node.inputSources || []).reduce(
        (s, src) => s + Math.max(0, src.quantityPerUnit || 0),
        0
      );
      if (srcSum > 0) return srcSum;
    }
    return 100;
  };

  const recordRawAggregate = (
    key: string,
    itemId: string | undefined,
    itemCode: string,
    itemName: string,
    netQty: number,
    grossQty: number,
    unit: BomNodeUnit,
    nodeId: string
  ) => {
    const lossQty = Math.max(0, grossQty - netQty);
    const existing = rawAgg.get(key);
    if (!existing) {
      rawAgg.set(key, {
        key,
        itemId,
        itemCode,
        itemName,
        netQty: round4(netQty),
        grossQty: round4(grossQty),
        lossQty: round4(lossQty),
        unit,
        nodeIds: [nodeId]
      });
    } else {
      existing.netQty = round4(existing.netQty + netQty);
      existing.grossQty = round4(existing.grossQty + grossQty);
      existing.lossQty = round4(existing.lossQty + lossQty);
      if (!existing.nodeIds.includes(nodeId)) existing.nodeIds.push(nodeId);
    }
  };

  const visitNode = (
    node: BomRoutingNode,
    netRequiredQty: number,
    pathAncestors: Set<string>
  ) => {
    if (pathAncestors.has(node.nodeId)) return;
    const nextPath = new Set(pathAncestors);
    nextPath.add(node.nodeId);

    const lossPct = clampLossPct(node.processLossPct);
    const grossRequiredQty = netRequiredQty * grossMultiplier(lossPct);
    const processLossQty = Math.max(0, grossRequiredQty - netRequiredQty);
    const directChildren = childrenByParentId.get(node.nodeId) || [];

    let batchWeightKg: number | undefined;
    let batchCountExact: number | undefined;
    let batchCountCeil: number | undefined;

    if (node.level === 'WIP_2') {
      batchWeightKg = resolveBatchWeightKg(node, directChildren);
      if (node.unit === 'batch') {
        batchCountExact = round4(grossRequiredQty);
        batchCountCeil = batchCountExact > 0 ? Math.ceil(batchCountExact - 1e-9) : 0;
      } else {
        batchCountExact = batchWeightKg > 0 ? round4(grossRequiredQty / batchWeightKg) : 0;
        batchCountCeil = batchCountExact > 0 ? Math.ceil(batchCountExact - 1e-9) : 0;
      }
    }

    explodedNodes.push({
      nodeId: node.nodeId,
      parentNodeId: node.parentNodeId,
      level: node.level,
      itemId: node.itemId,
      itemCode: node.itemCode,
      itemName: node.itemName,
      area: node.area,
      machineId: node.machineId,
      machineName: node.machineName,
      supplyTankIds: Array.isArray(node.supplyTankIds) ? [...node.supplyTankIds] : [],
      netRequiredQty: round4(netRequiredQty),
      grossRequiredQty: round4(grossRequiredQty),
      processLossPct: lossPct,
      processLossQty: round4(processLossQty),
      unit: node.unit,
      batchWeightKg,
      batchCountExact,
      batchCountCeil
    });

    const aggKey = (node.itemId || node.itemCode || node.itemName || node.nodeId).toLowerCase();

    if (node.level === 'WIP_1') {
      const existing = wip1Agg.get(aggKey);
      if (!existing) {
        wip1Agg.set(aggKey, {
          key: aggKey,
          itemId: node.itemId,
          itemCode: node.itemCode,
          itemName: node.itemName,
          netQty: round4(netRequiredQty),
          grossQty: round4(grossRequiredQty),
          lossQty: round4(processLossQty),
          unit: node.unit,
          machineNames: node.machineName ? [node.machineName] : [],
          nodeIds: [node.nodeId]
        });
      } else {
        existing.netQty = round4(existing.netQty + netRequiredQty);
        existing.grossQty = round4(existing.grossQty + grossRequiredQty);
        existing.lossQty = round4(existing.lossQty + processLossQty);
        if (node.machineName && !existing.machineNames.includes(node.machineName)) {
          existing.machineNames.push(node.machineName);
        }
        if (!existing.nodeIds.includes(node.nodeId)) existing.nodeIds.push(node.nodeId);
      }
    } else if (node.level === 'WIP_2') {
      const bw = batchWeightKg || 100;
      const netKg = node.unit === 'batch' ? netRequiredQty * bw : netRequiredQty;
      const grossKg = node.unit === 'batch' ? grossRequiredQty * bw : grossRequiredQty;
      const lossKg = Math.max(0, grossKg - netKg);
      const existing = wip2Agg.get(aggKey);
      if (!existing) {
        const batchesExact = bw > 0 ? round4(grossKg / bw) : 0;
        wip2Agg.set(aggKey, {
          key: aggKey,
          itemId: node.itemId,
          itemCode: node.itemCode,
          itemName: node.itemName,
          netKg: round4(netKg),
          grossKg: round4(grossKg),
          lossKg: round4(lossKg),
          batchWeightKg: bw,
          requiredBatchesExact: batchesExact,
          requiredBatchesCeil: batchesExact > 0 ? Math.ceil(batchesExact - 1e-9) : 0,
          supplyTankIds: Array.isArray(node.supplyTankIds) ? [...node.supplyTankIds] : [],
          machineId: node.machineId,
          machineName: node.machineName,
          nodeIds: [node.nodeId]
        });
      } else {
        existing.netKg = round4(existing.netKg + netKg);
        existing.grossKg = round4(existing.grossKg + grossKg);
        existing.lossKg = round4(existing.lossKg + lossKg);
        const batchesExact = existing.batchWeightKg > 0 ? round4(existing.grossKg / existing.batchWeightKg) : 0;
        existing.requiredBatchesExact = batchesExact;
        existing.requiredBatchesCeil = batchesExact > 0 ? Math.ceil(batchesExact - 1e-9) : 0;
        (node.supplyTankIds || []).forEach(tid => {
          if (tid && !existing.supplyTankIds.includes(tid)) existing.supplyTankIds.push(tid);
        });
        if (!existing.nodeIds.includes(node.nodeId)) existing.nodeIds.push(node.nodeId);
      }
    } else if (node.level === 'RAW_MATERIAL') {
      recordRawAggregate(
        aggKey,
        node.itemId,
        node.itemCode,
        node.itemName,
        netRequiredQty,
        grossRequiredQty,
        node.unit,
        node.nodeId
      );
    }

    // 1. Traverse all direct child nodes linked by parentNodeId
    const directChildIds = new Set(directChildren.map(c => c.nodeId));
    for (const child of directChildren) {
      const childNet = grossRequiredQty * Math.max(0, Number(child.quantityPerUnit) || 0);
      visitNode(child, childNet, nextPath);
    }

    // 2. Also support shared-node DAG references via inputSources when sourceNodeId isn't already a direct child
    for (const src of node.inputSources || []) {
      if (src.sourceNodeId && directChildIds.has(src.sourceNodeId)) {
        continue;
      }
      if (src.sourceNodeId && nodeById.has(src.sourceNodeId)) {
        const linkedNode = nodeById.get(src.sourceNodeId)!;
        // Skip already-covered tree parent edges if linkedNode has a different parentNodeId that already sits under this node's subtree
        if (!linkedNode.parentNodeId || linkedNode.parentNodeId === node.nodeId) {
          const srcNet = grossRequiredQty * Math.max(0, Number(src.quantityPerUnit) || 0);
          visitNode(linkedNode, srcNet, nextPath);
        }
      } else if (
        directChildren.length === 0 &&
        src.sourceLevel === 'RAW_MATERIAL' &&
        (src.quantityPerUnit || 0) > 0
      ) {
        // Leaf WIP_2 with inline raw material inputSources and no explicit RAW_MATERIAL child nodes
        const srcNet = grossRequiredQty * Math.max(0, Number(src.quantityPerUnit) || 0);
        const rawKey = (src.itemId || src.itemCode || src.itemName).toLowerCase();
        recordRawAggregate(
          rawKey,
          src.itemId,
          src.itemCode,
          src.itemName,
          srcNet,
          srcNet,
          src.unit,
          node.nodeId
        );
      }
    }
  };

  visitNode(primaryFg, safeTargetFg, new Set());

  const fgExploded = explodedNodes[0];
  const fgGrossQty = fgExploded ? fgExploded.grossRequiredQty : safeTargetFg;
  const fgLossQty = fgExploded ? fgExploded.processLossQty : 0;

  const wipLevel1Requirements = Array.from(wip1Agg.values());
  const wipLevel2Requirements = Array.from(wip2Agg.values());
  const rawMaterialRequirements = Array.from(rawAgg.values());

  const totalWip1GrossKg = round3(
    wipLevel1Requirements
      .filter(w => w.unit === 'kg')
      .reduce((s, w) => s + w.grossQty, 0)
  );
  const totalWip2GrossKg = round3(
    wipLevel2Requirements.reduce((s, w) => s + w.grossKg, 0)
  );
  const totalRawMaterialNetKg = round3(
    rawMaterialRequirements
      .filter(r => r.unit === 'kg')
      .reduce((s, r) => s + r.netQty, 0)
  );
  const totalRawMaterialGrossKg = round3(
    rawMaterialRequirements
      .filter(r => r.unit === 'kg')
      .reduce((s, r) => s + r.grossQty, 0)
  );
  const totalProcessLossKg = round3(
    explodedNodes
      .filter(n => n.unit === 'kg')
      .reduce((s, n) => s + n.processLossQty, 0)
  );

  // Also compare theoretical net mass without ANY process loss across levels vs actual gross raw materials
  const theoreticalNoLossExplosion = nodes.some(n => (n.processLossPct || 0) > 0)
    ? computeNoLossRawMassKg(primaryFg, safeTargetFg, childrenByParentId)
    : totalRawMaterialNetKg;
  const overallYieldPct =
    totalRawMaterialGrossKg > 0
      ? round2(Math.min(100, (theoreticalNoLossExplosion / totalRawMaterialGrossKg) * 100))
      : 100;

  return {
    skuId: skuId || primaryFg.itemId || '',
    skuCode: skuCode || primaryFg.itemCode || '',
    skuName: skuName || primaryFg.itemName || '',
    targetFgQty: safeTargetFg,
    fgGrossQty: round4(fgGrossQty),
    fgLossQty: round4(fgLossQty),
    nodes: explodedNodes,
    wipLevel1Requirements,
    wipLevel2Requirements,
    rawMaterialRequirements,
    massBalance: {
      totalWip1GrossKg,
      totalWip2GrossKg,
      totalRawMaterialNetKg,
      totalRawMaterialGrossKg,
      totalProcessLossKg,
      overallYieldPct
    }
  };
}

function computeNoLossRawMassKg(
  root: BomRoutingNode,
  targetQty: number,
  childrenByParentId: Map<string, BomRoutingNode[]>
): number {
  let sumKg = 0;
  const walk = (node: BomRoutingNode, qty: number, ancestors: Set<string>) => {
    if (ancestors.has(node.nodeId)) return;
    const next = new Set(ancestors);
    next.add(node.nodeId);

    if (node.level === 'RAW_MATERIAL' && node.unit === 'kg') {
      sumKg += qty;
    }
    const children = childrenByParentId.get(node.nodeId) || [];
    if (children.length === 0 && node.level === 'WIP_2') {
      for (const src of node.inputSources || []) {
        if (src.sourceLevel === 'RAW_MATERIAL' && src.unit === 'kg') {
          sumKg += qty * Math.max(0, src.quantityPerUnit || 0);
        }
      }
    }
    for (const child of children) {
      walk(child, qty * Math.max(0, child.quantityPerUnit || 0), next);
    }
  };
  walk(root, targetQty, new Set());
  return round3(sumKg);
}

export interface EvaluatedLineNodeCapacity {
  nodeId: string;
  itemCode: string;
  itemName: string;
  machineId?: string;
  machineName: string;
  level: BomNodeLevel;
  capacityPerHour: number;
  idealCycleTimeSec: number;
  isBottleneck: boolean;
}

export interface BottleneckCycleTimeResult {
  hasProductionLineNodes: boolean;
  bottleneckNodeId: string | null;
  bottleneckMachineId?: string;
  bottleneckMachineName: string;
  bottleneckItemName: string;
  bottleneckCapacityPerHour: number;
  idealCycleTimeSec: number;
  idealCycleTimeMinutes: number;
  evaluatedNodes: EvaluatedLineNodeCapacity[];
}

/**
 * Mencari kapasitas mesin terkecil (bottleneck) di sepanjang jalur PRODUCTION_LINE
 * sebagai acuan 100% Performance Rate di oeeEngine.ts.
 */
export function getBottleneckCycleTime(skuBom: SkuBomInput): BottleneckCycleTimeResult {
  const { nodes } = extractBomNodes(skuBom);

  const candidates: EvaluatedLineNodeCapacity[] = [];
  for (const node of nodes) {
    if (node.area !== 'PRODUCTION_LINE') continue;
    const rawCap = Number(node.machineCapacityPerHour) || 0;
    const rawCycle = Number(node.idealCycleTimeSec) || 0;
    if (rawCap <= 0 && rawCycle <= 0) continue;

    const capacityPerHour = rawCap > 0 ? rawCap : 3600 / rawCycle;
    const idealCycleTimeSec = rawCycle > 0 ? rawCycle : 3600 / capacityPerHour;

    candidates.push({
      nodeId: node.nodeId,
      itemCode: node.itemCode,
      itemName: node.itemName,
      machineId: node.machineId,
      machineName: node.machineName || node.itemName,
      level: node.level,
      capacityPerHour: round3(capacityPerHour),
      idealCycleTimeSec: round4(idealCycleTimeSec),
      isBottleneck: false
    });
  }

  if (candidates.length === 0) {
    return {
      hasProductionLineNodes: false,
      bottleneckNodeId: null,
      bottleneckMachineName: '-',
      bottleneckItemName: '-',
      bottleneckCapacityPerHour: 0,
      idealCycleTimeSec: 0,
      idealCycleTimeMinutes: 0,
      evaluatedNodes: []
    };
  }

  let bottleneckIdx = 0;
  for (let i = 1; i < candidates.length; i++) {
    if (candidates[i].capacityPerHour < candidates[bottleneckIdx].capacityPerHour) {
      bottleneckIdx = i;
    }
  }
  candidates[bottleneckIdx].isBottleneck = true;
  const b = candidates[bottleneckIdx];

  return {
    hasProductionLineNodes: true,
    bottleneckNodeId: b.nodeId,
    bottleneckMachineId: b.machineId,
    bottleneckMachineName: b.machineName,
    bottleneckItemName: b.itemName,
    bottleneckCapacityPerHour: b.capacityPerHour,
    idealCycleTimeSec: b.idealCycleTimeSec,
    idealCycleTimeMinutes: round4(b.idealCycleTimeSec / 60),
    evaluatedNodes: candidates
  };
}

export type TankCompatibilityStatus =
  | 'COMPATIBLE'
  | 'TANK_NOT_IN_BOM'
  | 'WIP_MISMATCH'
  | 'TANK_NOT_ASSIGNED_WIP'
  | 'TANK_UNAVAILABLE'
  | 'NO_WIP2_ROUTING';

export interface TankLineCompatibilityOptions {
  tanks?: WipTank[];
  wips?: WIP[];
  currentTankWipId?: string;
  currentTankWipCode?: string;
  currentTankWipName?: string;
}

export interface TankLineCompatibilityResult {
  isCompatible: boolean;
  status: TankCompatibilityStatus;
  tankId: string;
  tankCode?: string;
  tankName?: string;
  actualWipId?: string;
  actualWipCode?: string;
  actualWipName?: string;
  expectedWipNodes: Array<{
    nodeId: string;
    itemId?: string;
    itemCode: string;
    itemName: string;
    supplyTankIds: string[];
  }>;
  matchedWipNode?: {
    nodeId: string;
    itemId?: string;
    itemCode: string;
    itemName: string;
  };
  message: string;
}

/**
 * Memvalidasi apakah isi WIP Lv.2 di dalam Holding/Storage Tank tertentu sesuai
 * dengan spesifikasi routing BOM SKU yang sedang aktif berjalan di Line Produksi.
 */
export function validateTankLineCompatibility(
  tankId: string,
  activeLineSkuBom: SkuBomInput,
  options?: TankLineCompatibilityOptions
): TankLineCompatibilityResult {
  const { skuName, nodes } = extractBomNodes(activeLineSkuBom);
  const tankObj = options?.tanks?.find(t => t.id === tankId || t.code === tankId);
  const resolvedTankId = tankObj?.id || tankId;

  const wip2Nodes = nodes.filter(n => n.level === 'WIP_2');
  const expectedWipNodes = wip2Nodes.map(n => ({
    nodeId: n.nodeId,
    itemId: n.itemId,
    itemCode: n.itemCode,
    itemName: n.itemName,
    supplyTankIds: Array.isArray(n.supplyTankIds) ? n.supplyTankIds : []
  }));

  if (expectedWipNodes.length === 0) {
    return {
      isCompatible: false,
      status: 'NO_WIP2_ROUTING',
      tankId: resolvedTankId,
      tankCode: tankObj?.code,
      tankName: tankObj?.name,
      expectedWipNodes: [],
      message: `Routing BOM SKU "${skuName || '-'}" belum memiliki spesifikasi WIP Lv.2.`
    };
  }

  // Check explicit supplyTankIds on WIP_2 nodes AND inputSources.tankId / supplyTankIds on PRODUCTION_LINE nodes
  const lineReferencedTankIds = new Set<string>();
  const lineSourceWipMatchByTankId = new Map<string, string>();
  for (const n of nodes) {
    if (n.area === 'PRODUCTION_LINE') {
      (n.supplyTankIds || []).forEach(tid => tid && lineReferencedTankIds.add(tid));
      (n.inputSources || []).forEach(src => {
        if (src.tankId && src.sourceLevel === 'WIP_2') {
          lineReferencedTankIds.add(src.tankId);
          if (src.itemCode) lineSourceWipMatchByTankId.set(src.tankId, src.itemCode);
        }
      });
    }
  }

  const tankLinkedWipNodes = expectedWipNodes.filter(w =>
    w.supplyTankIds.includes(resolvedTankId) ||
    (tankObj?.code ? w.supplyTankIds.includes(tankObj.code) : false)
  );

  const isTankListedInBom =
    tankLinkedWipNodes.length > 0 ||
    lineReferencedTankIds.has(resolvedTankId) ||
    (tankObj?.code ? lineReferencedTankIds.has(tankObj.code) : false);

  const actualWipId = options?.currentTankWipId ?? tankObj?.assignedWipId;
  const actualWipObj =
    actualWipId && options?.wips
      ? options.wips.find(w => w.id === actualWipId)
      : undefined;
  const actualWipCode = options?.currentTankWipCode ?? actualWipObj?.code;
  const actualWipName = options?.currentTankWipName ?? actualWipObj?.name;

  const doesWipMatchNode = (wNode: (typeof expectedWipNodes)[number]) => {
    if (actualWipId && wNode.itemId && actualWipId === wNode.itemId) return true;
    if (
      actualWipCode &&
      wNode.itemCode &&
      actualWipCode.trim().toLowerCase() === wNode.itemCode.trim().toLowerCase()
    ) {
      return true;
    }
    if (
      actualWipName &&
      wNode.itemName &&
      actualWipName.trim().toLowerCase() === wNode.itemName.trim().toLowerCase()
    ) {
      return true;
    }
    return false;
  };

  if (!isTankListedInBom) {
    return {
      isCompatible: false,
      status: 'TANK_NOT_IN_BOM',
      tankId: resolvedTankId,
      tankCode: tankObj?.code,
      tankName: tankObj?.name,
      actualWipId,
      actualWipCode,
      actualWipName,
      expectedWipNodes,
      message: `Tangki ${tankObj?.code || resolvedTankId} tidak terdaftar pada routing supplyTankIds BOM SKU "${skuName || '-'}".`
    };
  }

  if (
    tankObj &&
    (tankObj.status === 'CIP' || tankObj.status === 'CLEANING' || tankObj.status === 'MAINTENANCE')
  ) {
    return {
      isCompatible: false,
      status: 'TANK_UNAVAILABLE',
      tankId: resolvedTankId,
      tankCode: tankObj.code,
      tankName: tankObj.name,
      actualWipId,
      actualWipCode,
      actualWipName,
      expectedWipNodes,
      message: `Tangki ${tankObj.code} (${tankObj.name}) sedang berstatus ${tankObj.status} dan tidak dapat menyuplai line.`
    };
  }

  // If caller provided tank/WIP metadata (tanks or currentTankWip*), cross-check contents against expected WIP_2 node
  const hasTankContentInfo = Boolean(
    tankObj || options?.currentTankWipId || options?.currentTankWipCode || options?.currentTankWipName
  );

  if (hasTankContentInfo) {
    if (!actualWipId && !actualWipCode && !actualWipName) {
      return {
        isCompatible: false,
        status: 'TANK_NOT_ASSIGNED_WIP',
        tankId: resolvedTankId,
        tankCode: tankObj?.code,
        tankName: tankObj?.name,
        expectedWipNodes,
        message: `Tangki ${tankObj?.code || resolvedTankId} belum memiliki penetapan WIP Lv.2 (kosong/unassigned).`
      };
    }

    const searchPool = tankLinkedWipNodes.length > 0 ? tankLinkedWipNodes : expectedWipNodes;
    const matchedNode = searchPool.find(doesWipMatchNode);

    if (!matchedNode) {
      const expectedLabels = searchPool.map(w => `${w.itemCode} (${w.itemName})`).join(', ');
      return {
        isCompatible: false,
        status: 'WIP_MISMATCH',
        tankId: resolvedTankId,
        tankCode: tankObj?.code,
        tankName: tankObj?.name,
        actualWipId,
        actualWipCode,
        actualWipName,
        expectedWipNodes,
        message: `Ketidaksesuaian WIP Lv.2 pada tangki ${tankObj?.code || resolvedTankId}: berisi "${actualWipCode || actualWipName || actualWipId}", sedangkan routing BOM membutuhkan ${expectedLabels}.`
      };
    }

    return {
      isCompatible: true,
      status: 'COMPATIBLE',
      tankId: resolvedTankId,
      tankCode: tankObj?.code,
      tankName: tankObj?.name,
      actualWipId,
      actualWipCode,
      actualWipName,
      expectedWipNodes,
      matchedWipNode: {
        nodeId: matchedNode.nodeId,
        itemId: matchedNode.itemId,
        itemCode: matchedNode.itemCode,
        itemName: matchedNode.itemName
      },
      message: `Sesuai BOM: Tangki ${tankObj?.code || resolvedTankId} menyuplai WIP Lv.2 ${matchedNode.itemName}.`
    };
  }

  // Structural check only (2-argument call without live tank inventory context)
  const fallbackNode = tankLinkedWipNodes[0] || expectedWipNodes[0];
  return {
    isCompatible: true,
    status: 'COMPATIBLE',
    tankId: resolvedTankId,
    expectedWipNodes,
    matchedWipNode: fallbackNode
      ? {
          nodeId: fallbackNode.nodeId,
          itemId: fallbackNode.itemId,
          itemCode: fallbackNode.itemCode,
          itemName: fallbackNode.itemName
        }
      : undefined,
    message: `Tangki ${resolvedTankId} valid sebagai penyuplai WIP Lv.2 (${fallbackNode?.itemName || '-'}) dalam routing BOM.`
  };
}

/**
 * Helper terpadu untuk mengambil daftar BomRoutingNode dari SKU (jika tersedia di master.bomRoutings atau sku.bomRoutingNodes).
 */
export function getExplicitBomNodesForSku(
  skuId: string | undefined,
  skus: SKU[],
  bomRoutings?: SkuBomRouting[]
): BomRoutingNode[] {
  if (!skuId) return [];
  const fromRoutingMap = bomRoutings?.find(r => r.skuId === skuId);
  if (fromRoutingMap && Array.isArray(fromRoutingMap.nodes) && fromRoutingMap.nodes.length > 0) {
    return fromRoutingMap.nodes;
  }
  const skuObj = skus.find(s => s.id === skuId);
  if (skuObj?.bomRoutingNodes && skuObj.bomRoutingNodes.length > 0) {
    return skuObj.bomRoutingNodes;
  }
  return [];
}
