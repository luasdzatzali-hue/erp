export function stripUtf8Bom(text: string): string {
  return (text || '').replace(/^\uFEFF/, '');
}

/**
 * Parses numeric values from Indonesian or US formatted strings:
 * - "12,5" -> 12.5
 * - "1.250,50" -> 1250.5
 * - "1,250.50" -> 1250.5
 * - "25.0000 kg" -> 25
 * - "0.2100" -> 0.21
 */
export function parseBomNumber(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : NaN;
  }
  if (raw === null || raw === undefined) return NaN;

  let str = String(raw).trim();
  if (!str) return NaN;

  // Keep only digits, comma, dot, minus sign
  str = str.replace(/[^0-9.,-]/g, '');
  if (!str || str === '-' || str === '.' || str === ',') return NaN;

  const hasComma = str.includes(',');
  const hasDot = str.includes('.');

  if (hasComma && hasDot) {
    // Whichever appears last is the decimal separator
    const lastComma = str.lastIndexOf(',');
    const lastDot = str.lastIndexOf('.');
    if (lastComma > lastDot) {
      // Indonesian/European: 1.250,50
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      // US/UK: 1,250.50
      str = str.replace(/,/g, '');
    }
  } else if (hasComma) {
    const commaCount = (str.match(/,/g) || []).length;
    if (commaCount > 1) {
      // Multiple commas = thousand separators (1,000,000)
      str = str.replace(/,/g, '');
    } else {
      // Single comma = decimal separator (12,5 -> 12.5)
      str = str.replace(',', '.');
    }
  } else if (hasDot) {
    const dotCount = (str.match(/\./g) || []).length;
    if (dotCount > 1) {
      // Multiple dots = thousand separators (1.000.000)
      str = str.replace(/\./g, '');
    }
  }

  const parsed = parseFloat(str);
  return Number.isFinite(parsed) ? parsed : NaN;
}

/**
 * Counts occurrences of a delimiter character outside double quotes.
 */
function countUnquotedChar(line: string, target: string): number {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === target && !inQuotes) {
      count++;
    }
  }
  return count;
}

/**
 * Splits a single CSV/TSV/semicolon row respecting RFC 4180 quotes and escaped double quotes ("").
 */
export function splitDelimitedRow(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());

  return result.map(col => col.replace(/^"(.*)"$/, '$1').trim());
}

/**
 * Normalizes raw CSV/TSV/Excel-exported text:
 * - Strips UTF-8 BOM
 * - Detects optional Excel `sep=;` / `sep=,` / `sep=\t` directive on line 1
 * - Filters blank lines & comment lines (#) & rows that are completely empty cells (e.g. ",,,,")
 * - Auto-detects delimiter across the top non-empty lines
 */
export function prepareDelimitedLines(content: string): {
  lines: string[];
  delimiter: string;
} {
  const clean = stripUtf8Bom(content).trim();
  if (!clean) return { lines: [], delimiter: ',' };

  let rawLines = clean
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l.length > 0 && !l.startsWith('#'));

  if (rawLines.length === 0) return { lines: [], delimiter: ',' };

  // Handle Microsoft Excel `sep=;` or `sep=,` directive on row 1
  let forcedDelimiter: string | null = null;
  const sepMatch = rawLines[0].match(/^sep=(.|\\t)$/i);
  if (sepMatch) {
    forcedDelimiter = sepMatch[1] === '\\t' ? '\t' : sepMatch[1];
    rawLines = rawLines.slice(1);
  }

  if (rawLines.length === 0) return { lines: [], delimiter: forcedDelimiter || ',' };

  // Detect delimiter across first few lines (ignoring quoted commas/semicolons)
  let delimiter = forcedDelimiter || ',';
  if (!forcedDelimiter) {
    const sampleLines = rawLines.slice(0, 5);
    let tabScore = 0;
    let semiScore = 0;
    let commaScore = 0;
    for (const ln of sampleLines) {
      tabScore += countUnquotedChar(ln, '\t');
      semiScore += countUnquotedChar(ln, ';');
      commaScore += countUnquotedChar(ln, ',');
    }
    if (tabScore > semiScore && tabScore > commaScore) {
      delimiter = '\t';
    } else if (semiScore > commaScore) {
      delimiter = ';';
    } else {
      delimiter = ',';
    }
  }

  // Filter out rows whose cells are all empty (common in Excel exports with formatted blank cells)
  const nonEmptyLines = rawLines.filter(ln => {
    const cells = splitDelimitedRow(ln, delimiter);
    return cells.some(c => c.trim().length > 0);
  });

  return { lines: nonEmptyLines, delimiter };
}

/**
 * Finds the most likely header row index among the first N lines by matching expected keywords.
 * Falls back to 0 if no multi-keyword header row is found.
 */
export function findHeaderRowIndex(
  lines: string[],
  delimiter: string,
  headerKeywords: string[],
  maxScanRows = 8
): { headerIndex: number; isHeaderDetected: boolean } {
  const limit = Math.min(lines.length, maxScanRows);
  let bestIdx = 0;
  let bestMatches = 0;

  for (let i = 0; i < limit; i++) {
    const cols = splitDelimitedRow(lines[i], delimiter).map(c =>
      c.toLowerCase().replace(/[^a-z0-9]/g, '')
    );
    const nonEmptyCols = cols.filter(Boolean);
    if (nonEmptyCols.length < 2) continue;

    let matches = 0;
    for (const col of nonEmptyCols) {
      if (headerKeywords.some(kw => col.includes(kw))) {
        matches++;
      }
    }

    if (matches > bestMatches) {
      bestMatches = matches;
      bestIdx = i;
    }
  }

  if (bestMatches >= 2) {
    return { headerIndex: bestIdx, isHeaderDetected: true };
  }

  // Single-keyword fallback check on row 0
  if (lines.length > 0) {
    const row0 = splitDelimitedRow(lines[0], delimiter).map(c =>
      c.toLowerCase().replace(/[^a-z0-9]/g, '')
    );
    if (row0.some(col => headerKeywords.some(kw => col.includes(kw)))) {
      return { headerIndex: 0, isHeaderDetected: true };
    }
  }

  return { headerIndex: 0, isHeaderDetected: false };
}

export function normalizeHeaderName(cell: string): string {
  return (cell || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

import type {
  AppState,
  BomLifecycleStatus,
  BomNodeArea,
  BomNodeInputSource,
  BomNodeLevel,
  BomNodeUnit,
  BomRoutingNode,
  SKU,
  SkuBomRouting
} from '../types';
import { resolveSkuBomNodes } from './recipeParser';

export const SAMPLE_MULTI_LEVEL_BOM_CSV_TEMPLATE = `SKU Code,SKU Name,BOM Status,Target FG/Hour,Node ID,Parent Node ID,Level,Area,Item Code,Item Name,Unit,Qty Per Unit,Batch Weight (kg),Machine Code,Machine Name,Capacity/Hour,Changeover (min),Supply Tank Codes,Input Source Codes,Process Loss (%),Variance Warning (%),Variance Critical (%),Sequence,Notes
SKU-WFR-01,Wafer Coklat Classic 24x20g,ACTIVE,180,node_fg_wfr01,,FG,PRODUCTION_LINE,SKU-WFR-01,Wafer Coklat Classic 24x20g,pcs,1,,FP-01,Flowpack Line 1,180,25,,,1.5,2.0,5.0,1,Packaging utama
SKU-WFR-01,Wafer Coklat Classic 24x20g,ACTIVE,180,node_w1_sheet,node_fg_wfr01,WIP_1,PRODUCTION_LINE,WIP-SHT-L1,Baking Wafer Sheet,kg,2.40,,OVN-01,Baking Oven Line 1,210,30,,WIP-DOUGH,4.5,2.5,5.0,1,Baking loss 4.5%
SKU-WFR-01,Wafer Coklat Classic 24x20g,ACTIVE,180,node_w1_cream,node_fg_wfr01,WIP_1,PRODUCTION_LINE,WIP-CRM-L1,Cream Spreader & Assembly,kg,1.80,,SPR-01,Cream Spreader Line 1,195,20,,"WIP-SHT-L1;WIP-CRM",2.0,2.0,4.5,2,Assembly sheet + cream tank
SKU-WFR-01,Wafer Coklat Classic 24x20g,ACTIVE,180,node_w2_dough,node_w1_sheet,WIP_2,CENTRAL_KITCHEN,WIP-DOUGH,Adonan Sheet Wafer,kg,1,120,MIX-CK1,Mixer CK 01,480,15,HT-01,,1.2,1.5,3.5,1,Suplai ke Holding Tank 01
SKU-WFR-01,Wafer Coklat Classic 24x20g,ACTIVE,180,node_w2_cream,node_w1_cream,WIP_2,CENTRAL_KITCHEN,WIP-CRM,Adonan Cream Coklat,kg,1,150,BM-CK2,Ball Mill CK 02,420,20,HT-02,,1.0,1.5,3.5,2,Suplai ke Holding Tank 02
SKU-WFR-01,Wafer Coklat Classic 24x20g,ACTIVE,180,node_raw_1,node_w2_dough,RAW_MATERIAL,CENTRAL_KITCHEN,RM-TERIGU,Tepung Terigu Protein Rendah,kg,0.65,,,,,HT-01,,0,1.0,2.5,1,Bahan utama adonan
SKU-WFR-01,Wafer Coklat Classic 24x20g,ACTIVE,180,node_raw_2,node_w2_cream,RAW_MATERIAL,CENTRAL_KITCHEN,RM-COKLAT,Bubuk Kakao & Lemak Nabati,kg,0.55,,,,,HT-02,,0,1.0,2.5,1,Bahan utama cream`;

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportMultiLevelBomRoutingToCsv(params: {
  skus: SKU[];
  master: Pick<
    AppState['master'],
    'skus' | 'wips' | 'skuWips' | 'wipMats' | 'recipes' | 'materials' | 'machines' | 'tanks' | 'productionLines' | 'bomRoutings'
  >;
}): string {
  const { skus, master } = params;
  const tankById = new Map((master.tanks || []).map(t => [t.id, t]));
  const machineById = new Map((master.machines || []).map(m => [m.id, m]));

  const headers = [
    'SKU Code',
    'SKU Name',
    'BOM Status',
    'Target FG/Hour',
    'Node ID',
    'Parent Node ID',
    'Level',
    'Area',
    'Item Code',
    'Item Name',
    'Unit',
    'Qty Per Unit',
    'Batch Weight (kg)',
    'Machine Code',
    'Machine Name',
    'Capacity/Hour',
    'Changeover (min)',
    'Supply Tank Codes',
    'Input Source Codes',
    'Process Loss (%)',
    'Variance Warning (%)',
    'Variance Critical (%)',
    'Sequence',
    'Notes'
  ];

  const rows: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const sku of skus) {
    const nodes = resolveSkuBomNodes(sku.id, master);
    const nodeById = new Map(nodes.map(n => [n.nodeId, n]));
    const bomStatus: BomLifecycleStatus = sku.bomStatus || 'ACTIVE';
    const skuCode = sku.code || sku.id;

    for (const node of nodes) {
      const machine = node.machineId ? machineById.get(node.machineId) : undefined;
      const tankCodes = (node.supplyTankIds || [])
        .map(tid => tankById.get(tid)?.code || tid)
        .filter(Boolean)
        .join(';');
      const sourceCodes = (node.inputSources || [])
        .map(src => {
          const refNode = src.sourceNodeId ? nodeById.get(src.sourceNodeId) : undefined;
          const code = refNode?.itemCode || src.itemCode || src.itemName;
          if (!code) return '';
          if (
            refNode &&
            Number.isFinite(src.quantityPerUnit) &&
            Math.abs(src.quantityPerUnit - (refNode.quantityPerUnit || 0)) > 1e-6
          ) {
            return `${code}@${src.quantityPerUnit}`;
          }
          return code;
        })
        .filter(Boolean)
        .join(';');

      rows.push(
        [
          skuCode,
          sku.name,
          bomStatus,
          sku.targetHour,
          node.nodeId,
          node.parentNodeId || '',
          node.level,
          node.area,
          node.itemCode,
          node.itemName,
          node.unit,
          node.quantityPerUnit,
          node.batchWeightKg ?? '',
          machine?.code || '',
          machine?.name || node.machineName || '',
          node.machineCapacityPerHour ?? '',
          node.changeoverMinutes ?? '',
          tankCodes,
          sourceCodes,
          node.processLossPct ?? 0,
          node.varianceWarningPct ?? '',
          node.varianceCriticalPct ?? '',
          node.sequenceOrder ?? '',
          node.notes || ''
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }

  return `\uFEFF${rows.join('\r\n')}`;
}

export interface MultiLevelBomSkuDraft extends Omit<SKU, 'id'> {
  matchedSkuId?: string;
}

export interface MultiLevelBomImportParseResult {
  valid: SkuBomRouting[];
  skuDrafts: MultiLevelBomSkuDraft[];
  errors: string[];
  totalNodes: number;
}

function normalizeBomLevel(raw: string): BomNodeLevel | null {
  const up = (raw || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (up === 'FG' || up === 'FINISH_GOODS' || up === 'FINISH_GOOD') return 'FG';
  if (up === 'WIP_1' || up === 'WIP1' || up === 'WIP_LV1' || up === 'LINE') return 'WIP_1';
  if (up === 'WIP_2' || up === 'WIP2' || up === 'WIP_LV2' || up === 'CK') return 'WIP_2';
  if (up === 'RAW_MATERIAL' || up === 'RAW' || up === 'RM' || up === 'MATERIAL') return 'RAW_MATERIAL';
  return null;
}

function normalizeBomArea(raw: string, level: BomNodeLevel): BomNodeArea {
  const up = (raw || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (up === 'CENTRAL_KITCHEN' || up === 'CK') return 'CENTRAL_KITCHEN';
  if (up === 'PRODUCTION_LINE' || up === 'LINE') return 'PRODUCTION_LINE';
  return level === 'WIP_2' || level === 'RAW_MATERIAL' ? 'CENTRAL_KITCHEN' : 'PRODUCTION_LINE';
}

function normalizeBomUnit(raw: string): BomNodeUnit {
  const low = (raw || '').trim().toLowerCase();
  if (low === 'batch') return 'batch';
  if (low === 'pcs' || low === 'ktn' || low === 'pack' || low === 'unit') return 'pcs';
  return 'kg';
}

function normalizeBomStatus(raw: string): BomLifecycleStatus {
  const up = (raw || '').trim().toUpperCase();
  if (up === 'DRAFT') return 'DRAFT';
  if (up === 'ARCHIVED' || up === 'ARCHIVE') return 'ARCHIVED';
  return 'ACTIVE';
}

export function parseMultiLevelBomRoutingFile(
  content: string,
  master: Pick<AppState['master'], 'skus' | 'wips' | 'materials' | 'machines' | 'tanks'>
): MultiLevelBomImportParseResult {
  const clean = stripUtf8Bom(content).trim();
  if (!clean) {
    return { valid: [], skuDrafts: [], errors: ['Konten file kosong.'], totalNodes: 0 };
  }

  const errors: string[] = [];

  // 1. JSON support
  if (clean.startsWith('[') || clean.startsWith('{')) {
    try {
      const parsed = JSON.parse(clean);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.routings)
        ? parsed.routings
        : Array.isArray(parsed?.skus)
        ? parsed.skus
        : [];
      const valid: SkuBomRouting[] = [];
      const skuDrafts: MultiLevelBomSkuDraft[] = [];
      let totalNodes = 0;

      for (const item of list) {
        const rawNodes: BomRoutingNode[] = Array.isArray(item?.nodes)
          ? item.nodes
          : Array.isArray(item?.bomRoutingNodes)
          ? item.bomRoutingNodes
          : [];
        if (rawNodes.length === 0) continue;
        const skuCode = String(item.skuCode || item.code || item.skuId || '').trim();
        const skuName = String(item.skuName || item.name || skuCode || 'SKU Impor').trim();
        const matchedSku = (master.skus || []).find(
          s =>
            (skuCode && s.code?.toLowerCase() === skuCode.toLowerCase()) ||
            s.name.toLowerCase() === skuName.toLowerCase() ||
            s.id === item.skuId
        );
        const skuId = matchedSku?.id || item.skuId || `sku_bom_${Date.now()}_${valid.length}`;
        const bomStatus = normalizeBomStatus(String(item.bomStatus || matchedSku?.bomStatus || 'DRAFT'));
        const targetPerHour = Number(item.targetPerHour ?? item.targetHour ?? matchedSku?.targetHour ?? 100) || 100;

        valid.push({
          skuId,
          skuCode: skuCode || skuId,
          skuName,
          targetPerHour,
          bomStatus,
          nodes: rawNodes,
          updatedAt: new Date().toISOString()
        });
        skuDrafts.push({
          matchedSkuId: matchedSku?.id,
          code: skuCode || matchedSku?.code,
          name: skuName,
          isKite: Boolean(item.isKite ?? matchedSku?.isKite ?? false),
          targetHour: targetPerHour,
          cartonWeightKg: Number(item.cartonWeightKg ?? matchedSku?.cartonWeightKg ?? 1) || 1,
          bomStatus,
          bomRoutingNodes: rawNodes
        });
        totalNodes += rawNodes.length;
      }

      if (valid.length === 0) {
        errors.push('Format JSON valid tetapi tidak memiliki array nodes routing BOM.');
      }
      return { valid, skuDrafts, errors, totalNodes };
    } catch (e: any) {
      return {
        valid: [],
        skuDrafts: [],
        errors: [`Gagal parse JSON routing BOM: ${e?.message || 'Sintaks tidak valid'}`],
        totalNodes: 0
      };
    }
  }

  // 2. CSV / TSV / Semicolon / Excel export
  const { lines, delimiter } = prepareDelimitedLines(clean);
  if (lines.length < 2) {
    return {
      valid: [],
      skuDrafts: [],
      errors: ['File harus memiliki minimal baris header dan 1 baris node routing BOM.'],
      totalNodes: 0
    };
  }

  const headerKeywords = ['skucode', 'skuname', 'nodeid', 'level', 'itemcode', 'itemname', 'machine'];
  const { headerIndex } = findHeaderRowIndex(lines, delimiter, headerKeywords);
  const headers = splitDelimitedRow(lines[headerIndex], delimiter).map(normalizeHeaderName);

  const colIdx = (candidates: string[]): number =>
    headers.findIndex(h => candidates.some(c => h === c || h.includes(c)));

  const idxSkuCode = colIdx(['skucode', 'kodesku']);
  const idxSkuName = colIdx(['skuname', 'namasku']);
  const idxBomStatus = colIdx(['bomstatus', 'statusbom', 'status']);
  const idxTargetHour = colIdx(['targetfghour', 'targethour', 'targetjam']);
  const idxNodeId = colIdx(['nodeid', 'idnode']);
  const idxParentNodeId = colIdx(['parentnodeid', 'parentid']);
  const idxLevel = colIdx(['level', 'levelnode']);
  const idxArea = colIdx(['area', 'areaproduksi']);
  const idxItemCode = colIdx(['itemcode', 'kodeitem']);
  const idxItemName = colIdx(['itemname', 'namaitem']);
  const idxUnit = colIdx(['unit', 'satuan']);
  const idxQty = colIdx(['qtyperunit', 'quantityperunit', 'rasio']);
  const idxBatchWeight = colIdx(['batchweight', 'bobotbatch']);
  const idxMachineCode = colIdx(['machinecode', 'kodemesin']);
  const idxMachineName = colIdx(['machinename', 'namamesin']);
  const idxCap = colIdx(['capacityhour', 'machinecapacityperhour', 'kapasitas']);
  const idxChangeover = colIdx(['changeover', 'changeovermin']);
  const idxTanks = colIdx(['supplytankcodes', 'supplytank', 'tankcodes', 'tangki']);
  const idxInputs = colIdx(['inputsourcecodes', 'inputsources', 'sumberinput']);
  const idxLoss = colIdx(['processloss', 'loss']);
  const idxWarnVar = colIdx(['variancewarning', 'tolwarning']);
  const idxCritVar = colIdx(['variancecritical', 'tolcritical']);
  const idxSeq = colIdx(['sequence', 'urutan']);
  const idxNotes = colIdx(['notes', 'catatan']);

  if (idxSkuCode < 0 && idxSkuName < 0) {
    return {
      valid: [],
      skuDrafts: [],
      errors: ['Kolom wajib "SKU Code" atau "SKU Name" tidak ditemukan di header file.'],
      totalNodes: 0
    };
  }
  if (idxLevel < 0 || idxItemName < 0) {
    return {
      valid: [],
      skuDrafts: [],
      errors: ['Kolom wajib "Level" dan "Item Name" tidak ditemukan di header file.'],
      totalNodes: 0
    };
  }

  const machinesByCode = new Map(
    (master.machines || []).map(m => [m.code.trim().toLowerCase(), m])
  );
  const machinesByName = new Map(
    (master.machines || []).map(m => [m.name.trim().toLowerCase(), m])
  );
  const tanksByCode = new Map(
    (master.tanks || []).map(t => [t.code.trim().toLowerCase(), t])
  );
  const wipsByCode = new Map(
    (master.wips || []).map(w => [(w.code || '').trim().toLowerCase(), w])
  );
  const matsByCode = new Map(
    (master.materials || []).map(m => [(m.code || '').trim().toLowerCase(), m])
  );

  interface SkuBucket {
    skuKey: string;
    skuCode: string;
    skuName: string;
    bomStatus: BomLifecycleStatus;
    targetHour: number;
    matchedSku?: SKU;
    rawRows: Array<{
      node: BomRoutingNode;
      rawInputCodes: string[];
    }>;
  }

  const buckets = new Map<string, SkuBucket>();

  for (let r = headerIndex + 1; r < lines.length; r++) {
    const cols = splitDelimitedRow(lines[r], delimiter);
    const getCell = (idx: number) => (idx >= 0 && idx < cols.length ? cols[idx].trim() : '');

    const rawSkuCode = getCell(idxSkuCode);
    const rawSkuName = getCell(idxSkuName);
    if (!rawSkuCode && !rawSkuName) continue;

    const level = normalizeBomLevel(getCell(idxLevel));
    if (!level) {
      errors.push(`Baris ${r + 1}: Level "${getCell(idxLevel)}" tidak dikenali (gunakan FG / WIP_1 / WIP_2 / RAW_MATERIAL).`);
      continue;
    }

    const skuKey = (rawSkuCode || rawSkuName).toLowerCase();
    const matchedSku = (master.skus || []).find(
      s =>
        (rawSkuCode && s.code?.toLowerCase() === rawSkuCode.toLowerCase()) ||
        (rawSkuName && s.name.toLowerCase() === rawSkuName.toLowerCase())
    );

    const parsedTarget = parseBomNumber(getCell(idxTargetHour));
    const bucketStatus = normalizeBomStatus(getCell(idxBomStatus));

    let bucket = buckets.get(skuKey);
    if (!bucket) {
      bucket = {
        skuKey,
        skuCode: rawSkuCode || matchedSku?.code || skuKey.toUpperCase(),
        skuName: rawSkuName || matchedSku?.name || rawSkuCode,
        bomStatus: bucketStatus,
        targetHour: Number.isFinite(parsedTarget) && parsedTarget > 0 ? parsedTarget : matchedSku?.targetHour || 100,
        matchedSku,
        rawRows: []
      };
      buckets.set(skuKey, bucket);
    }

    const itemCode = getCell(idxItemCode) || `${level}_${bucket.rawRows.length + 1}`;
    const itemName = getCell(idxItemName) || itemCode;
    const nodeId = getCell(idxNodeId) || `node_${level.toLowerCase()}_${bucket.skuCode}_${bucket.rawRows.length + 1}`;
    const parentNodeId = getCell(idxParentNodeId) || null;
    const area = normalizeBomArea(getCell(idxArea), level);
    const unit = normalizeBomUnit(getCell(idxUnit));
    const qtyRaw = parseBomNumber(getCell(idxQty));
    const quantityPerUnit = Number.isFinite(qtyRaw) && qtyRaw >= 0 ? qtyRaw : level === 'FG' ? 1 : 0;
    const batchRaw = parseBomNumber(getCell(idxBatchWeight));
    const capRaw = parseBomNumber(getCell(idxCap));
    const capacityPerHour = Number.isFinite(capRaw) && capRaw > 0 ? capRaw : undefined;
    const changeoverRaw = parseBomNumber(getCell(idxChangeover));
    const lossRaw = parseBomNumber(getCell(idxLoss));
    const warnRaw = parseBomNumber(getCell(idxWarnVar));
    const critRaw = parseBomNumber(getCell(idxCritVar));
    const seqRaw = parseBomNumber(getCell(idxSeq));

    const machCode = getCell(idxMachineCode).toLowerCase();
    const machName = getCell(idxMachineName).toLowerCase();
    const matchedMachine =
      (machCode ? machinesByCode.get(machCode) : undefined) ||
      (machName ? machinesByName.get(machName) : undefined);

    const tankTokens = getCell(idxTanks)
      .split(/[;|]/)
      .map(t => t.trim())
      .filter(Boolean);
    const supplyTankIds = tankTokens.map(tok => tanksByCode.get(tok.toLowerCase())?.id || tok);

    const inputTokens = getCell(idxInputs)
      .split(/[;|]/)
      .map(t => t.trim())
      .filter(Boolean);

    const matchedWip = wipsByCode.get(itemCode.toLowerCase());
    const matchedMat = matsByCode.get(itemCode.toLowerCase());

    const node: BomRoutingNode = {
      nodeId,
      parentNodeId,
      level,
      itemId:
        level === 'FG'
          ? matchedSku?.id
          : level === 'RAW_MATERIAL'
          ? matchedMat?.id
          : matchedWip?.id,
      itemCode,
      itemName,
      area,
      machineId: matchedMachine?.id,
      machineName: matchedMachine
        ? `${matchedMachine.code} · ${matchedMachine.name}`
        : getCell(idxMachineName) || getCell(idxMachineCode) || undefined,
      machineCapacityPerHour: capacityPerHour,
      idealCycleTimeSec:
        capacityPerHour && capacityPerHour > 0
          ? Math.round((3600 / capacityPerHour) * 1000) / 1000
          : undefined,
      changeoverMinutes:
        Number.isFinite(changeoverRaw) && changeoverRaw >= 0 ? changeoverRaw : undefined,
      supplyTankIds,
      inputSources: [],
      quantityPerUnit,
      unit,
      batchWeightKg:
        level === 'WIP_2' && Number.isFinite(batchRaw) && batchRaw > 0 ? batchRaw : undefined,
      processLossPct: Number.isFinite(lossRaw) && lossRaw >= 0 ? Math.min(99, lossRaw) : 0,
      varianceWarningPct: Number.isFinite(warnRaw) && warnRaw >= 0 ? warnRaw : undefined,
      varianceCriticalPct: Number.isFinite(critRaw) && critRaw >= 0 ? critRaw : undefined,
      sequenceOrder: Number.isFinite(seqRaw) && seqRaw > 0 ? Math.round(seqRaw) : bucket.rawRows.length + 1,
      notes: getCell(idxNotes) || undefined
    };

    bucket.rawRows.push({ node, rawInputCodes: inputTokens });
  }

  const valid: SkuBomRouting[] = [];
  const skuDrafts: MultiLevelBomSkuDraft[] = [];
  let totalNodes = 0;

  for (const bucket of buckets.values()) {
    const nodes = bucket.rawRows.map(r => r.node);
    const byCode = new Map(nodes.map(n => [n.itemCode.toLowerCase(), n]));
    const byNodeId = new Map(nodes.map(n => [n.nodeId.toLowerCase(), n]));
    const byName = new Map(nodes.map(n => [n.itemName.toLowerCase(), n]));

    // Resolve inputSources by matching codes, nodeIds, or names against sibling nodes
    bucket.rawRows.forEach(({ node, rawInputCodes }) => {
      if (rawInputCodes.length === 0) return;
      const sources: BomNodeInputSource[] = [];
      for (const rawTok of rawInputCodes) {
        const [codePart, qtyPart] = rawTok.split('@');
        const key = (codePart || '').trim().toLowerCase();
        if (!key) continue;
        const srcNode = byCode.get(key) || byNodeId.get(key) || byName.get(key);
        const explicitQty = qtyPart !== undefined ? parseBomNumber(qtyPart) : NaN;
        if (srcNode && srcNode.level !== 'FG') {
          sources.push({
            sourceNodeId: srcNode.nodeId,
            sourceLevel: srcNode.level,
            itemId: srcNode.itemId,
            itemCode: srcNode.itemCode,
            itemName: srcNode.itemName,
            tankId: srcNode.supplyTankIds[0],
            quantityPerUnit:
              Number.isFinite(explicitQty) && explicitQty > 0
                ? explicitQty
                : srcNode.quantityPerUnit || 1,
            unit: srcNode.unit
          });
        }
      }
      node.inputSources = sources;
    });

    const skuId = bucket.matchedSku?.id || `sku_imp_${Date.now()}_${valid.length}`;
    valid.push({
      skuId,
      skuCode: bucket.skuCode,
      skuName: bucket.skuName,
      targetPerHour: bucket.targetHour,
      bomStatus: bucket.bomStatus,
      nodes,
      updatedAt: new Date().toISOString()
    });
    skuDrafts.push({
      matchedSkuId: bucket.matchedSku?.id,
      code: bucket.skuCode,
      name: bucket.skuName,
      isKite: bucket.matchedSku?.isKite ?? false,
      targetHour: bucket.targetHour,
      cartonWeightKg: bucket.matchedSku?.cartonWeightKg ?? 1,
      bomStatus: bucket.bomStatus,
      bomRoutingNodes: nodes
    });
    totalNodes += nodes.length;
  }

  if (valid.length === 0 && errors.length === 0) {
    errors.push('Tidak ada baris routing BOM yang valid terbaca.');
  }

  return { valid, skuDrafts, errors, totalNodes };
}

