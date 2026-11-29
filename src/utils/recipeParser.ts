import {
  AppState,
  BomNodeInputSource,
  BomRoutingNode,
  Material,
  MaterialType,
  ProductionMachine,
  SKU,
  SkuBomRouting,
  WIP,
  WipMaterial,
  WipRecipe,
  WipRecipeItem,
  WipTank
} from '../types';
import { getAllTanksForWip } from './skuTankHelper';

export interface RecipeParseResult {
  valid: WipRecipe[];
  errors: string[];
}

export const SAMPLE_RECIPE_CSV_TEMPLATE = `Kode Resep,Nama Resep,Target WIP,Kode Material,Nama Material,Jenis Material,Takaran,Satuan,Resep Utama,Keterangan
REC-WIP01-01,Resep Standar Original,WIP Adonan Utama,MAT-01,Tepung Terigu Segitiga,bubuk,25,kg,Ya,Formulasi utama adonan biskuit
REC-WIP01-01,Resep Standar Original,WIP Adonan Utama,MAT-02,Gula Pasir Kristal,padat,15,kg,Ya,Gula pasir halus
REC-WIP01-01,Resep Standar Original,WIP Adonan Utama,MAT-03,Minyak Sawit Refined,liquid,5,kg,Ya,Minyak nabati
REC-WIP02-01,Resep Sirup Karamel,WIP Sirup Glukosa,MAT-04,Sirup Glukosa High-Brix,liquid,40,kg,Ya,Karamelisasi suhu 105C
REC-WIP02-01,Resep Sirup Karamel,WIP Sirup Glukosa,MAT-05,Pewarna Karamel Bubuk,bubuk,250,gr,Ya,Pewarna makanan food grade`;

export const SAMPLE_RECIPE_JSON_TEMPLATE = JSON.stringify(
  [
    {
      recipeCode: "REC-WIP01-01",
      recipeName: "Resep Standar Original",
      wip: "WIP Adonan Utama",
      description: "Formulasi utama adonan biskuit",
      isDefault: true,
      items: [
        {
          materialCode: "MAT-01",
          materialName: "Tepung Terigu Segitiga",
          materialType: "bubuk",
          amount: 25,
          unit: "kg"
        },
        {
          materialCode: "MAT-02",
          materialName: "Gula Pasir Kristal",
          materialType: "padat",
          amount: 15,
          unit: "kg"
        },
        {
          materialCode: "MAT-03",
          materialName: "Minyak Sawit Refined",
          materialType: "liquid",
          amount: 5,
          unit: "kg"
        }
      ]
    },
    {
      recipeCode: "REC-WIP02-01",
      recipeName: "Resep Sirup Karamel",
      wip: "WIP Sirup Glukosa",
      description: "Karamelisasi suhu 105C",
      isDefault: true,
      items: [
        {
          materialCode: "MAT-04",
          materialName: "Sirup Glukosa High-Brix",
          materialType: "liquid",
          amount: 40,
          unit: "kg"
        },
        {
          materialCode: "MAT-05",
          materialName: "Pewarna Karamel Bubuk",
          materialType: "bubuk",
          amount: 250,
          unit: "gr"
        }
      ]
    }
  ],
  null,
  2
);

import {
  findHeaderRowIndex,
  normalizeHeaderName,
  parseBomNumber,
  prepareDelimitedLines,
  splitDelimitedRow,
  stripUtf8Bom
} from './bomCsvHelper';

export function parseRecipeFile(
  content: string,
  availableWips: WIP[],
  availableMaterials: Material[]
): RecipeParseResult {
  const errors: string[] = [];
  const valid: WipRecipe[] = [];

  const trimmed = stripUtf8Bom(content).trim();
  if (!trimmed) {
    return { valid: [], errors: ['Konten file kosong'] };
  }

  // 1. ATTEMPT JSON PARSING
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      let rawList: any[] = [];

      if (Array.isArray(parsed)) {
        rawList = parsed;
      } else if (parsed.recipes && Array.isArray(parsed.recipes)) {
        rawList = parsed.recipes;
      } else if (parsed.master?.recipes && Array.isArray(parsed.master.recipes)) {
        rawList = parsed.master.recipes;
      } else if (parsed.data?.recipes && Array.isArray(parsed.data.recipes)) {
        rawList = parsed.data.recipes;
      } else if (Array.isArray(parsed.data)) {
        rawList = parsed.data;
      } else {
        errors.push('Format JSON tidak dikenali: tidak menemukan array resep');
      }

      rawList.forEach((r, idx) => {
        const recipeCode = (r.recipeCode || r.code || `REC-${idx + 1}`).toString().trim().toUpperCase();
        const recipeName = (r.recipeName || r.name || `Resep ${recipeCode}`).toString().trim();
        const desc = r.description || r.notes || r.keterangan || undefined;
        const isDefault = Boolean(r.isDefault || r.default || r.is_default);

        // Match target WIP
        let targetWip = availableWips.find(
          w =>
            w.id === r.wipId ||
            (w.code && w.code.toLowerCase() === (r.wipCode || r.wip || '').toString().toLowerCase()) ||
            w.name.toLowerCase() === (r.wipName || r.wip || '').toString().toLowerCase()
        );

        if (!targetWip && availableWips.length > 0) {
          const searchStr = (r.wip || r.wipName || '').toString().toLowerCase();
          if (searchStr) {
            targetWip = availableWips.find(w => w.name.toLowerCase().includes(searchStr));
          }
        }

        const resolvedWipId = targetWip?.id || availableWips[0]?.id || `wip_auto_${idx}`;

        const rawItems: any[] = Array.isArray(r.items) ? r.items : [];
        const parsedItems: WipRecipeItem[] = [];

        rawItems.forEach((it, itIdx) => {
          const matQueryCode = (it.materialCode || it.code || '').toString().trim().toLowerCase();
          const matQueryName = (it.materialName || it.name || '').toString().trim().toLowerCase();

          let matMatch = availableMaterials.find(
            m =>
              (m.code && m.code.toLowerCase() === matQueryCode) ||
              m.name.toLowerCase() === matQueryName ||
              m.id === it.materialId
          );

          if (!matMatch && matQueryName) {
            matMatch = availableMaterials.find(m => m.name.toLowerCase().includes(matQueryName));
          }

          const resolvedMatId = matMatch?.id || it.materialId || `mat_auto_${idx}_${itIdx}`;
          const resolvedMatName = matMatch?.name || it.materialName || it.name || `Material ${itIdx + 1}`;
          const resolvedMatCode = matMatch?.code || it.materialCode || it.code || undefined;
          const resolvedMatType: MaterialType = (
            it.materialType || it.type || matMatch?.type || 'bubuk'
          ).toString().toLowerCase() as MaterialType;

          const amountVal = parseBomNumber(it.amount ?? it.qty ?? it.takaran) || 0;
          const unitVal: 'kg' | 'gr' = (it.unit || it.satuan || 'kg').toString().toLowerCase().includes('gr') ? 'gr' : 'kg';
          const amountInKg = unitVal === 'gr' ? amountVal / 1000 : amountVal;

          if (amountVal > 0) {
            parsedItems.push({
              id: `ri_imp_${Date.now()}_${idx}_${itIdx}`,
              materialId: resolvedMatId,
              materialName: resolvedMatName,
              materialCode: resolvedMatCode,
              materialType: ['padat', 'bubuk', 'liquid'].includes(resolvedMatType) ? resolvedMatType : 'bubuk',
              amount: amountVal,
              unit: unitVal,
              amountKg: amountInKg
            });
          }
        });

        const totalWeight = parsedItems.reduce((acc, cur) => acc + cur.amountKg, 0);

        valid.push({
          id: `rec_imp_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 7)}`,
          wipId: resolvedWipId,
          recipeCode,
          recipeName,
          description: desc,
          isDefault,
          totalWeightKg: totalWeight,
          items: parsedItems,
          createdAt: new Date().toISOString()
        });
      });

      if (valid.length > 0) {
        return { valid, errors };
      }
    } catch (e: any) {
      errors.push(`Gagal mem-parse JSON: ${e.message}`);
    }
  }

  // 2. ATTEMPT CSV / TSV PARSING
  const { lines, delimiter } = prepareDelimitedLines(trimmed);

  if (lines.length < 2) {
    errors.push('File CSV/Excel harus memiliki minimal 1 baris header dan 1 baris data');
    return { valid, errors };
  }

  const { headerIndex, isHeaderDetected } = findHeaderRowIndex(lines, delimiter, [
    'kodere',
    'recipecode',
    'namare',
    'recipename',
    'wip',
    'material',
    'bahan',
    'takaran',
    'amount',
    'qty',
    'satuan'
  ]);

  const headerRowIdx = isHeaderDetected ? headerIndex : 0;
  const header = splitDelimitedRow(lines[headerRowIdx], delimiter).map(normalizeHeaderName);

  // Locate column indices
  const colRecipeCode = header.findIndex(h => h.includes('kodere') || h.includes('recipecode') || h === 'code' || h === 'kode');
  const colRecipeName = header.findIndex(h => h.includes('namare') || h.includes('recipename') || h === 'name' || h === 'nama');
  const colWip = header.findIndex(h => h.includes('targetwip') || h.includes('wip') || h.includes('namawip'));
  const colMatCode = header.findIndex(h => h.includes('kodemat') || h.includes('materialcode') || h.includes('kodebahan'));
  const colMatName = header.findIndex(h => h.includes('namamat') || h.includes('materialname') || h === 'material' || h.includes('namabahan') || h === 'bahan');
  const colMatType = header.findIndex(h => h.includes('jenismat') || h.includes('jenismaterial') || h === 'type' || h === 'jenis' || h === 'tipe');
  const colAmount = header.findIndex(h => h.includes('takaran') || h.includes('amount') || h.includes('qty') || h.includes('berat') || h === 'kg');
  const colUnit = header.findIndex(h => h.includes('satuan') || h.includes('unit'));
  const colDefault = header.findIndex(h => h.includes('reseputama') || h.includes('utama') || h.includes('default') || h.includes('isdefault'));
  const colDesc = header.findIndex(h => h.includes('ket') || h.includes('catatan') || h.includes('desc') || h.includes('note'));

  // Map to group items by recipe code
  interface GroupedRecipe {
    recipeCode: string;
    recipeName: string;
    targetWipQuery: string;
    description?: string;
    isDefault: boolean;
    items: Array<{
      matCode?: string;
      matName?: string;
      matType?: string;
      amount: number;
      unit: 'kg' | 'gr';
    }>;
  }

  const recipeMap = new Map<string, GroupedRecipe>();

  for (let i = headerRowIdx + 1; i < lines.length; i++) {
    const row = splitDelimitedRow(lines[i], delimiter);
    if (row.length === 0 || row.every(cell => !cell)) continue;

    const rCode = (colRecipeCode >= 0 && row[colRecipeCode] ? row[colRecipeCode] : `REC-${recipeMap.size + 1}`).trim().toUpperCase();
    const rName = (colRecipeName >= 0 && row[colRecipeName] ? row[colRecipeName] : `Resep ${rCode}`).trim();
    const wipQuery = (colWip >= 0 && row[colWip] ? row[colWip] : '').trim();
    const desc = colDesc >= 0 && row[colDesc] ? row[colDesc].trim() : undefined;
    const defaultVal = colDefault >= 0 && row[colDefault] ? row[colDefault].toLowerCase().trim() : '';
    const isDefault = ['ya', 'yes', 'true', '1', 'default', 'utama'].includes(defaultVal);

    const mCode = colMatCode >= 0 && row[colMatCode] ? row[colMatCode].trim() : undefined;
    const mName = colMatName >= 0 && row[colMatName] ? row[colMatName].trim() : undefined;
    const mType = colMatType >= 0 && row[colMatType] ? row[colMatType].trim().toLowerCase() : undefined;
    const parsedAmount = colAmount >= 0 && row[colAmount] ? parseBomNumber(row[colAmount]) : 0;
    const amountVal = isNaN(parsedAmount) ? 0 : parsedAmount;
    const unitVal: 'kg' | 'gr' = colUnit >= 0 && row[colUnit]?.toLowerCase().includes('gr') ? 'gr' : 'kg';

    if (!recipeMap.has(rCode)) {
      recipeMap.set(rCode, {
        recipeCode: rCode,
        recipeName: rName,
        targetWipQuery: wipQuery,
        description: desc,
        isDefault,
        items: []
      });
    }

    const currentGroup = recipeMap.get(rCode)!;
    if (rName && (!currentGroup.recipeName || currentGroup.recipeName.startsWith('Resep '))) {
      currentGroup.recipeName = rName;
    }
    if (wipQuery && !currentGroup.targetWipQuery) {
      currentGroup.targetWipQuery = wipQuery;
    }
    if (isDefault) {
      currentGroup.isDefault = true;
    }
    if (desc && !currentGroup.description) {
      currentGroup.description = desc;
    }

    if (amountVal > 0) {
      currentGroup.items.push({
        matCode: mCode,
        matName: mName,
        matType: mType,
        amount: amountVal,
        unit: unitVal
      });
    }
  }

  // Convert grouped recipes into WipRecipe objects
  let groupIdx = 0;
  recipeMap.forEach((grp) => {
    groupIdx++;
    // Match target WIP
    let targetWip = availableWips.find(
      w =>
        (w.code && w.code.toLowerCase() === grp.targetWipQuery.toLowerCase()) ||
        w.name.toLowerCase() === grp.targetWipQuery.toLowerCase()
    );

    if (!targetWip && grp.targetWipQuery) {
      targetWip = availableWips.find(w => w.name.toLowerCase().includes(grp.targetWipQuery.toLowerCase()));
    }

    const resolvedWipId = targetWip?.id || availableWips[0]?.id || `wip_auto_${groupIdx}`;

    const parsedItems: WipRecipeItem[] = [];

    grp.items.forEach((it, itIdx) => {
      const qCode = (it.matCode || '').toLowerCase();
      const qName = (it.matName || '').toLowerCase();

      let matMatch = availableMaterials.find(
        m => (m.code && m.code.toLowerCase() === qCode) || m.name.toLowerCase() === qName
      );

      if (!matMatch && qName) {
        matMatch = availableMaterials.find(m => m.name.toLowerCase().includes(qName));
      }

      const resolvedMatId = matMatch?.id || `mat_auto_${groupIdx}_${itIdx}`;
      const resolvedMatName = matMatch?.name || it.matName || `Material ${itIdx + 1}`;
      const resolvedMatCode = matMatch?.code || it.matCode || undefined;
      const resolvedMatType: MaterialType = (
        it.matType || matMatch?.type || 'bubuk'
      ).toLowerCase() as MaterialType;

      const amountKg = it.unit === 'gr' ? it.amount / 1000 : it.amount;

      parsedItems.push({
        id: `ri_imp_${Date.now()}_${groupIdx}_${itIdx}`,
        materialId: resolvedMatId,
        materialName: resolvedMatName,
        materialCode: resolvedMatCode,
        materialType: ['padat', 'bubuk', 'liquid'].includes(resolvedMatType) ? resolvedMatType : 'bubuk',
        amount: it.amount,
        unit: it.unit,
        amountKg
      });
    });

    const totalWeight = parsedItems.reduce((acc, cur) => acc + cur.amountKg, 0);

    valid.push({
      id: `rec_imp_${Date.now()}_${groupIdx}_${Math.random().toString(36).substring(2, 7)}`,
      wipId: resolvedWipId,
      recipeCode: grp.recipeCode,
      recipeName: grp.recipeName,
      description: grp.description,
      isDefault: grp.isDefault,
      totalWeightKg: totalWeight,
      items: parsedItems,
      createdAt: new Date().toISOString()
    });
  });

  if (valid.length === 0 && errors.length === 0) {
    errors.push('Tidak dapat menemukan data resep valid dalam file. Pastikan format kolom sesuai dengan template.');
  }

  return { valid, errors };
}

export interface LegacyWipRecipeConversionParams {
  wip: WIP;
  recipe?: WipRecipe;
  parentNodeId: string | null;
  materials: Material[];
  wipMats?: WipMaterial[];
  machines?: ProductionMachine[];
  tanks?: WipTank[];
  wipQuantityPerParentUnit?: number;
  processLossPct?: number;
  nodePrefix?: string;
}

/**
 * Mengonversi 1 entitas WIP + WipRecipe / WipMaterial format lama menjadi sub-pohon BomRoutingNode
 * (node WIP Lv.2 area CENTRAL_KITCHEN + daftar anak RAW_MATERIAL).
 * Tidak mengubah atau menghapus struktur resep lama.
 */
export function convertLegacyWipRecipeToRoutingNodes(
  params: LegacyWipRecipeConversionParams
): BomRoutingNode[] {
  const {
    wip,
    recipe,
    parentNodeId,
    materials,
    wipMats = [],
    machines = [],
    tanks = [],
    wipQuantityPerParentUnit = 1,
    processLossPct = 0,
    nodePrefix = parentNodeId ? `${parentNodeId}__` : ''
  } = params;

  const matById = new Map(materials.map(m => [m.id, m]));
  const machineById = new Map(machines.map(m => [m.id, m]));
  const assignedMachineId =
    wip.assignedMachineId ||
    (Array.isArray(wip.assignedMachineIds) ? wip.assignedMachineIds[0] : undefined);
  const ckMachine = assignedMachineId ? machineById.get(assignedMachineId) : undefined;
  const linkedTanks = getAllTanksForWip(wip, tanks);
  const supplyTankIds = linkedTanks.map(t => t.id);

  // Collect raw material items per 1 batch WIP (prefer active recipe, fallback to wipMats)
  const rawMaterialLines: Array<{
    materialId: string;
    itemCode: string;
    itemName: string;
    kgPerBatch: number;
  }> = [];

  if (recipe && Array.isArray(recipe.items) && recipe.items.length > 0) {
    for (const item of recipe.items) {
      const mat = matById.get(item.materialId);
      const kgPerBatch = item.amountKg > 0 ? item.amountKg : item.unit === 'gr' ? item.amount / 1000 : item.amount;
      if (kgPerBatch > 0) {
        rawMaterialLines.push({
          materialId: item.materialId,
          itemCode: mat?.code || item.materialCode || item.materialId,
          itemName: mat?.name || item.materialName || item.materialId,
          kgPerBatch
        });
      }
    }
  } else {
    const matchingWipMats = wipMats.filter(
      wm => wm.wipId === wip.id && (!recipe || !wm.recipeId || wm.recipeId === recipe.id)
    );
    for (const wm of matchingWipMats) {
      const mat = matById.get(wm.materialId);
      const kgPerBatch = Number(wm.materialKgPerBatch) || 0;
      if (kgPerBatch > 0) {
        rawMaterialLines.push({
          materialId: wm.materialId,
          itemCode: mat?.code || wm.materialId,
          itemName: mat?.name || wm.materialId,
          kgPerBatch
        });
      }
    }
  }

  const recipeTotalKg = rawMaterialLines.reduce((s, r) => s + r.kgPerBatch, 0);
  const effectiveBatchWeightKg =
    wip.batchWeightKg > 0
      ? wip.batchWeightKg
      : recipe?.totalWeightKg && recipe.totalWeightKg > 0
      ? recipe.totalWeightKg
      : recipeTotalKg > 0
      ? recipeTotalKg
      : 100;

  const wip2NodeId = `${nodePrefix}wip2_${wip.id}`;
  const rawNodes: BomRoutingNode[] = [];
  const wip2InputSources: BomNodeInputSource[] = [];

  rawMaterialLines.forEach((rm, idx) => {
    const rawNodeId = `${wip2NodeId}__mat_${rm.materialId}_${idx}`;
    const kgRawPerKgWip =
      effectiveBatchWeightKg > 0
        ? Math.round((rm.kgPerBatch / effectiveBatchWeightKg) * 1_000_000) / 1_000_000
        : 0;

    wip2InputSources.push({
      sourceNodeId: rawNodeId,
      sourceLevel: 'RAW_MATERIAL',
      itemId: rm.materialId,
      itemCode: rm.itemCode,
      itemName: rm.itemName,
      quantityPerUnit: kgRawPerKgWip,
      unit: 'kg'
    });

    rawNodes.push({
      nodeId: rawNodeId,
      parentNodeId: wip2NodeId,
      level: 'RAW_MATERIAL',
      itemId: rm.materialId,
      itemCode: rm.itemCode,
      itemName: rm.itemName,
      area: 'CENTRAL_KITCHEN',
      supplyTankIds: [],
      inputSources: [],
      quantityPerUnit: kgRawPerKgWip,
      unit: 'kg',
      processLossPct: 0,
      sequenceOrder: idx + 1
    });
  });

  const wip2Node: BomRoutingNode = {
    nodeId: wip2NodeId,
    parentNodeId,
    level: 'WIP_2',
    itemId: wip.id,
    itemCode: wip.code || wip.id,
    itemName: wip.name,
    area: 'CENTRAL_KITCHEN',
    machineId: ckMachine?.id || assignedMachineId,
    machineName: ckMachine?.name,
    machineCapacityPerHour:
      ckMachine && ckMachine.capacityKgPerHour > 0 ? ckMachine.capacityKgPerHour : undefined,
    idealCycleTimeSec:
      ckMachine && ckMachine.capacityKgPerHour > 0
        ? Math.round((3600 / ckMachine.capacityKgPerHour) * 100) / 100
        : undefined,
    supplyTankIds,
    inputSources: wip2InputSources,
    quantityPerUnit: wipQuantityPerParentUnit,
    unit: 'kg',
    processLossPct,
    batchWeightKg: effectiveBatchWeightKg,
    sequenceOrder: 1
  };

  return [wip2Node, ...rawNodes];
}

/**
 * Memastikan seluruh properti opsional pada array BomRoutingNode lama/baru terisi valid.
 */
export function normalizeBomRoutingNodes(nodes: BomRoutingNode[]): BomRoutingNode[] {
  return nodes.map(n => ({
    ...n,
    parentNodeId: n.parentNodeId ?? null,
    supplyTankIds: Array.isArray(n.supplyTankIds) ? n.supplyTankIds.filter(Boolean) : [],
    inputSources: Array.isArray(n.inputSources) ? n.inputSources : [],
    quantityPerUnit: Number.isFinite(Number(n.quantityPerUnit)) ? Number(n.quantityPerUnit) : 0,
    processLossPct: Number.isFinite(Number(n.processLossPct)) ? Math.max(0, Number(n.processLossPct)) : 0,
    changeoverMinutes:
      n.changeoverMinutes !== undefined && Number.isFinite(Number(n.changeoverMinutes))
        ? Math.max(0, Number(n.changeoverMinutes))
        : undefined,
    varianceWarningPct:
      n.varianceWarningPct !== undefined && Number.isFinite(Number(n.varianceWarningPct))
        ? Math.max(0, Number(n.varianceWarningPct))
        : undefined,
    varianceCriticalPct:
      n.varianceCriticalPct !== undefined && Number.isFinite(Number(n.varianceCriticalPct))
        ? Math.max(0, Number(n.varianceCriticalPct))
        : undefined,
    notes: typeof n.notes === 'string' && n.notes.trim() ? n.notes.trim() : undefined
  }));
}

/**
 * Adapter/Migrator otomatis dari data BOM format lama (SKU + SkuWip + WIP + WipRecipe/WipMaterial + Tanks + Machines)
 * ke struktur pohon multi-level BomRoutingNode (FG -> WIP_1 -> WIP_2 -> RAW_MATERIAL).
 * Jika SKU sudah memiliki bomRoutingNodes tersimpan, data tersebut dipertahankan.
 */
export function migrateLegacySkuBomToRoutingNodes(
  sku: SKU,
  master: Pick<
    AppState['master'],
    'wips' | 'skuWips' | 'wipMats' | 'recipes' | 'materials' | 'machines' | 'tanks' | 'productionLines'
  >
): BomRoutingNode[] {
  if (Array.isArray(sku.bomRoutingNodes) && sku.bomRoutingNodes.length > 0) {
    return normalizeBomRoutingNodes(sku.bomRoutingNodes);
  }

  const fgNodeId = `node_fg_${sku.id}`;
  const skuCapacity = sku.targetHour > 0 ? sku.targetHour : undefined;
  const fgCycleSec =
    skuCapacity && skuCapacity > 0 ? Math.round((3600 / skuCapacity) * 100) / 100 : undefined;

  const linkedSkuWips = (master.skuWips || []).filter(sw => sw.skuId === sku.id);
  const wipById = new Map((master.wips || []).map(w => [w.id, w]));
  const recipes = master.recipes || [];

  const fgInputSources: BomNodeInputSource[] = [];
  const childTreeNodes: BomRoutingNode[] = [];

  linkedSkuWips.forEach((sw, swIdx) => {
    const wip = wipById.get(sw.wipId);
    if (!wip) return;

    const wipRecipes = recipes.filter(r => r.wipId === wip.id);
    const defaultRecipe = wipRecipes.find(r => r.isDefault) || wipRecipes[0];
    const linkedTanks = getAllTanksForWip(wip, master.tanks || []);
    const tankIds = linkedTanks.map(t => t.id);

    const wip1NodeId = `node_wip1_${sku.id}_${wip.id}_${swIdx}`;
    const wip2SubNodes = convertLegacyWipRecipeToRoutingNodes({
      wip,
      recipe: defaultRecipe,
      parentNodeId: wip1NodeId,
      materials: master.materials || [],
      wipMats: master.wipMats || [],
      machines: master.machines || [],
      tanks: master.tanks || [],
      wipQuantityPerParentUnit: 1,
      processLossPct: 0,
      nodePrefix: `node_${sku.id}_sw${swIdx}_`
    });
    const wip2Root = wip2SubNodes[0];

    const wip1Node: BomRoutingNode = {
      nodeId: wip1NodeId,
      parentNodeId: fgNodeId,
      level: 'WIP_1',
      itemId: wip.id,
      itemCode: `${wip.code || wip.id}-L1`,
      itemName: `Proses Line: ${wip.name}`,
      area: 'PRODUCTION_LINE',
      supplyTankIds: tankIds,
      inputSources: wip2Root
        ? [
            {
              sourceNodeId: wip2Root.nodeId,
              sourceLevel: 'WIP_2',
              itemId: wip.id,
              itemCode: wip.code || wip.id,
              itemName: wip.name,
              tankId: tankIds[0],
              quantityPerUnit: 1,
              unit: 'kg'
            }
          ]
        : [],
      quantityPerUnit: Math.max(0, Number(sw.kgWipPerCartonSku) || 0),
      unit: 'kg',
      processLossPct: 0,
      sequenceOrder: swIdx + 1
    };

    fgInputSources.push({
      sourceNodeId: wip1NodeId,
      sourceLevel: 'WIP_1',
      itemId: wip.id,
      itemCode: wip1Node.itemCode,
      itemName: wip1Node.itemName,
      tankId: tankIds[0],
      quantityPerUnit: Math.max(0, Number(sw.kgWipPerCartonSku) || 0),
      unit: 'kg'
    });

    childTreeNodes.push(wip1Node, ...wip2SubNodes);
  });

  const fgNode: BomRoutingNode = {
    nodeId: fgNodeId,
    parentNodeId: null,
    level: 'FG',
    itemId: sku.id,
    itemCode: sku.code || sku.id,
    itemName: sku.name,
    area: 'PRODUCTION_LINE',
    machineCapacityPerHour: skuCapacity,
    idealCycleTimeSec: fgCycleSec,
    supplyTankIds: [],
    inputSources: fgInputSources,
    quantityPerUnit: 1,
    unit: 'pcs',
    processLossPct: 0,
    sequenceOrder: 1
  };

  return [fgNode, ...childTreeNodes];
}

/**
 * Mengonversi seluruh Master BOM lama pada AppState['master'] menjadi daftar SkuBomRouting
 * tanpa mengubah data sumber (skus, skuWips, wipMats, recipes) yang sudah tersimpan di Firestore/localStorage.
 */
export function migrateLegacyMasterToBomRoutings(
  master: Pick<
    AppState['master'],
    'skus' | 'wips' | 'skuWips' | 'wipMats' | 'recipes' | 'materials' | 'machines' | 'tanks' | 'productionLines' | 'bomRoutings'
  >
): SkuBomRouting[] {
  const existingMap = new Map((master.bomRoutings || []).map(r => [r.skuId, r]));

  return (master.skus || []).map(sku => {
    const existing = existingMap.get(sku.id);
    if (existing && Array.isArray(existing.nodes) && existing.nodes.length > 0) {
      return {
        ...existing,
        bomStatus: sku.bomStatus || existing.bomStatus || 'ACTIVE',
        clonedFromSkuId: sku.clonedFromSkuId ?? existing.clonedFromSkuId,
        publishedAt: sku.publishedAt ?? existing.publishedAt,
        publishedBy: sku.publishedBy ?? existing.publishedBy,
        nodes: normalizeBomRoutingNodes(existing.nodes)
      };
    }

    return {
      skuId: sku.id,
      skuCode: sku.code || sku.id,
      skuName: sku.name,
      targetPerHour: sku.targetHour,
      bomStatus: sku.bomStatus || 'ACTIVE',
      clonedFromSkuId: sku.clonedFromSkuId,
      publishedAt: sku.publishedAt,
      publishedBy: sku.publishedBy,
      nodes: migrateLegacySkuBomToRoutingNodes(sku, master)
    };
  });
}

/**
 * Mengambil BomRoutingNode untuk satu SKU: mengutamakan master.bomRoutings / sku.bomRoutingNodes
 * dan melakukan migrasi otomatis dari struktur BOM legacy jika routing eksplisit belum disimpan.
 */
export function resolveSkuBomNodes(
  skuId: string | undefined,
  master: Pick<
    AppState['master'],
    'skus' | 'wips' | 'skuWips' | 'wipMats' | 'recipes' | 'materials' | 'machines' | 'tanks' | 'productionLines' | 'bomRoutings'
  >
): BomRoutingNode[] {
  if (!skuId) return [];
  const fromRoutingMap = (master.bomRoutings || []).find(r => r.skuId === skuId);
  if (fromRoutingMap && Array.isArray(fromRoutingMap.nodes) && fromRoutingMap.nodes.length > 0) {
    return normalizeBomRoutingNodes(fromRoutingMap.nodes);
  }
  const skuObj = (master.skus || []).find(s => s.id === skuId);
  if (!skuObj) return [];
  return migrateLegacySkuBomToRoutingNodes(skuObj, master);
}


