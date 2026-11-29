import { describe, it, expect } from 'vitest';
import {
  AppState,
  BomRoutingNode,
  Material,
  ProductionMachine,
  SKU,
  SkuBomRouting,
  SkuWip,
  WIP,
  WipRecipe,
  WipTank
} from '../../types';
import {
  explodeSkuBom,
  getBottleneckCycleTime,
  validateTankLineCompatibility
} from '../bomExplosionEngine';
import {
  convertLegacyWipRecipeToRoutingNodes,
  migrateLegacyMasterToBomRoutings,
  migrateLegacySkuBomToRoutingNodes,
  resolveSkuBomNodes
} from '../recipeParser';
import {
  exportMultiLevelBomRoutingToCsv,
  parseMultiLevelBomRoutingFile
} from '../bomCsvHelper';
import { calculateLineShiftOee } from '../oeeEngine';

function buildMultiLevelWaferBom(): SkuBomRouting {
  const nodes: BomRoutingNode[] = [
    // Level 0: Finish Goods (Flowpack Line Machine @ 600 ktn/hr, 0% packaging loss)
    {
      nodeId: 'fg-wafer',
      parentNodeId: null,
      level: 'FG',
      itemId: 'sku-wf-1',
      itemCode: 'SKU-WF-01',
      itemName: 'Wafer Cream Coklat 24x20g',
      area: 'PRODUCTION_LINE',
      machineId: 'mach-flowpack',
      machineName: 'Flowpack High-Speed FP-01',
      machineCapacityPerHour: 600,
      idealCycleTimeSec: 6,
      supplyTankIds: [],
      inputSources: [
        {
          sourceNodeId: 'wip1-cutter',
          sourceLevel: 'WIP_1',
          itemCode: 'WIP1-BOOK',
          itemName: 'Wafer Book Cut & Creamed',
          quantityPerUnit: 2, // 2 kg wafer book per carton
          unit: 'kg'
        }
      ],
      quantityPerUnit: 1,
      unit: 'pcs',
      processLossPct: 0
    },
    // Level 1b: Cutter / Cream Spreader on Line (@ 450 ktn/hr -> BOTTLENECK! with 10% trimming loss -> yield 0.90)
    {
      nodeId: 'wip1-cutter',
      parentNodeId: 'fg-wafer',
      level: 'WIP_1',
      itemId: 'wip1-cut',
      itemCode: 'WIP1-CUT',
      itemName: 'Wafer Book Sandwich & Cutter',
      area: 'PRODUCTION_LINE',
      machineId: 'mach-cutter',
      machineName: 'Cutter & Cream Spreader CS-01',
      machineCapacityPerHour: 450,
      idealCycleTimeSec: 8,
      supplyTankIds: ['ht-cream-1'],
      inputSources: [
        {
          sourceNodeId: 'wip1-oven',
          sourceLevel: 'WIP_1',
          itemCode: 'WIP1-SHEET',
          itemName: 'Wafer Sheet Baked',
          quantityPerUnit: 0.4, // 0.4 kg sheet per 1 kg wafer book
          unit: 'kg'
        },
        {
          sourceNodeId: 'wip2-cream',
          sourceLevel: 'WIP_2',
          itemId: 'wip-cream',
          itemCode: 'WIP2-CRM',
          itemName: 'Adonan Cream Coklat CK',
          tankId: 'ht-cream-1',
          quantityPerUnit: 0.6, // 0.6 kg cream per 1 kg wafer book
          unit: 'kg'
        }
      ],
      quantityPerUnit: 2, // 2 kg per FG carton
      unit: 'kg',
      processLossPct: 10
    },
    // Level 1a: Baking Oven on Line (@ 520 ktn/hr, 0% loss here for crisp arithmetic)
    {
      nodeId: 'wip1-oven',
      parentNodeId: 'wip1-cutter',
      level: 'WIP_1',
      itemId: 'wip1-oven',
      itemCode: 'WIP1-OVN',
      itemName: 'Wafer Sheet Baked',
      area: 'PRODUCTION_LINE',
      machineId: 'mach-oven',
      machineName: 'Baking Oven Tunnel OV-01',
      machineCapacityPerHour: 520,
      supplyTankIds: ['ht-batter-1'],
      inputSources: [
        {
          sourceNodeId: 'wip2-batter',
          sourceLevel: 'WIP_2',
          itemId: 'wip-batter',
          itemCode: 'WIP2-BTR',
          itemName: 'Adonan Liquid Batter CK',
          tankId: 'ht-batter-1',
          quantityPerUnit: 1,
          unit: 'kg'
        }
      ],
      quantityPerUnit: 0.4,
      unit: 'kg',
      processLossPct: 0
    },
    // Level 2a: WIP Lv.2 Batter in CK (100 kg/batch, 0% loss, Holding Tank ht-batter-1)
    {
      nodeId: 'wip2-batter',
      parentNodeId: 'wip1-oven',
      level: 'WIP_2',
      itemId: 'wip-batter',
      itemCode: 'WIP2-BTR',
      itemName: 'Adonan Liquid Batter CK',
      area: 'CENTRAL_KITCHEN',
      machineId: 'mach-ck-batter',
      machineName: 'Mixer Batter CK-01',
      machineCapacityPerHour: 300, // CK machine: MUST NOT constrain PRODUCTION_LINE bottleneck!
      supplyTankIds: ['ht-batter-1'],
      inputSources: [],
      quantityPerUnit: 1,
      unit: 'kg',
      processLossPct: 0,
      batchWeightKg: 100
    },
    // Level 2b: WIP Lv.2 Cream in CK (120 kg/batch, 0% loss, Holding Tank ht-cream-1)
    {
      nodeId: 'wip2-cream',
      parentNodeId: 'wip1-cutter',
      level: 'WIP_2',
      itemId: 'wip-cream',
      itemCode: 'WIP2-CRM',
      itemName: 'Adonan Cream Coklat CK',
      area: 'CENTRAL_KITCHEN',
      machineId: 'mach-ck-cream',
      machineName: 'Ball Mill Cream CK-02',
      machineCapacityPerHour: 250,
      supplyTankIds: ['ht-cream-1', 'ht-cream-2'],
      inputSources: [],
      quantityPerUnit: 0.6,
      unit: 'kg',
      processLossPct: 0,
      batchWeightKg: 120
    },
    // Level 3 Raw Materials for Batter
    {
      nodeId: 'raw-flour-batter',
      parentNodeId: 'wip2-batter',
      level: 'RAW_MATERIAL',
      itemId: 'mat-flour',
      itemCode: 'MAT-FLR',
      itemName: 'Tepung Terigu',
      area: 'CENTRAL_KITCHEN',
      supplyTankIds: [],
      inputSources: [],
      quantityPerUnit: 0.75,
      unit: 'kg',
      processLossPct: 0
    },
    {
      nodeId: 'raw-water-batter',
      parentNodeId: 'wip2-batter',
      level: 'RAW_MATERIAL',
      itemId: 'mat-oil',
      itemCode: 'MAT-OIL',
      itemName: 'Minyak Nabati',
      area: 'CENTRAL_KITCHEN',
      supplyTankIds: [],
      inputSources: [],
      quantityPerUnit: 0.25,
      unit: 'kg',
      processLossPct: 0
    },
    // Level 3 Raw Materials for Cream
    {
      nodeId: 'raw-sugar-cream',
      parentNodeId: 'wip2-cream',
      level: 'RAW_MATERIAL',
      itemId: 'mat-sugar',
      itemCode: 'MAT-SGR',
      itemName: 'Gula Halus',
      area: 'CENTRAL_KITCHEN',
      supplyTankIds: [],
      inputSources: [],
      quantityPerUnit: 0.5,
      unit: 'kg',
      processLossPct: 0
    },
    {
      nodeId: 'raw-cocoa-cream',
      parentNodeId: 'wip2-cream',
      level: 'RAW_MATERIAL',
      itemId: 'mat-cocoa',
      itemCode: 'MAT-COC',
      itemName: 'Kakao Bubuk',
      area: 'CENTRAL_KITCHEN',
      supplyTankIds: [],
      inputSources: [],
      quantityPerUnit: 0.5,
      unit: 'kg',
      processLossPct: 0
    }
  ];

  return {
    skuId: 'sku-wf-1',
    skuCode: 'SKU-WF-01',
    skuName: 'Wafer Cream Coklat 24x20g',
    targetPerHour: 600,
    nodes
  };
}

describe('Multi-Level BOM Explosion & Bottleneck Engine (src/utils/bomExplosionEngine.ts)', () => {
  it('explodes Target FG backward through WIP Lv.1, WIP Lv.2 (kg & CK batches), and Raw Materials with processLossPct', () => {
    const bom = buildMultiLevelWaferBom();
    // Target: 900 cartons * 2 kg/carton = 1800 kg net WIP1-CUT
    // With 10% trimming loss on Cutter: gross WIP1-CUT = 1800 / 0.90 = 2000 kg (loss = 200 kg)
    // WIP1-OVEN = 2000 * 0.4 = 800 kg -> WIP2-BTR = 800 kg -> 800 / 100 = 8 batches exact
    // WIP2-CRM = 2000 * 0.6 = 1200 kg -> 1200 / 120 = 10 batches exact
    // Raw materials:
    //   Flour = 800 * 0.75 = 600 kg
    //   Oil   = 800 * 0.25 = 200 kg
    //   Sugar = 1200 * 0.5 = 600 kg
    //   Cocoa = 1200 * 0.5 = 600 kg
    const result = explodeSkuBom(bom, 900);

    expect(result.targetFgQty).toBe(900);
    expect(result.fgGrossQty).toBe(900);

    const cutterReq = result.wipLevel1Requirements.find(w => w.itemCode === 'WIP1-CUT');
    expect(cutterReq).toBeDefined();
    expect(cutterReq!.netQty).toBe(1800);
    expect(cutterReq!.grossQty).toBe(2000);
    expect(cutterReq!.lossQty).toBe(200);

    const batterReq = result.wipLevel2Requirements.find(w => w.itemCode === 'WIP2-BTR');
    expect(batterReq).toBeDefined();
    expect(batterReq!.grossKg).toBe(800);
    expect(batterReq!.requiredBatchesExact).toBe(8);
    expect(batterReq!.requiredBatchesCeil).toBe(8);

    const creamReq = result.wipLevel2Requirements.find(w => w.itemCode === 'WIP2-CRM');
    expect(creamReq).toBeDefined();
    expect(creamReq!.grossKg).toBe(1200);
    expect(creamReq!.requiredBatchesExact).toBe(10);
    expect(creamReq!.requiredBatchesCeil).toBe(10);

    const flourReq = result.rawMaterialRequirements.find(r => r.itemCode === 'MAT-FLR');
    const sugarReq = result.rawMaterialRequirements.find(r => r.itemCode === 'MAT-SGR');
    expect(flourReq!.grossQty).toBe(600);
    expect(sugarReq!.grossQty).toBe(600);

    expect(result.massBalance.totalRawMaterialGrossKg).toBe(2000);
    expect(result.massBalance.totalProcessLossKg).toBe(200);
    expect(result.massBalance.overallYieldPct).toBe(90);
  });

  it('finds bottleneck machine along PRODUCTION_LINE (ignoring CK) and drives OEE 100% Performance Rate', () => {
    const bom = buildMultiLevelWaferBom();
    const bottleneck = getBottleneckCycleTime(bom);

    expect(bottleneck.hasProductionLineNodes).toBe(true);
    // Cutter is 450/hr < Oven 520/hr < Flowpack 600/hr (CK mixers 250/300 are ignored!)
    expect(bottleneck.bottleneckNodeId).toBe('wip1-cutter');
    expect(bottleneck.bottleneckMachineName).toBe('Cutter & Cream Spreader CS-01');
    expect(bottleneck.bottleneckCapacityPerHour).toBe(450);
    expect(bottleneck.idealCycleTimeSec).toBe(8);

    // Verify oeeEngine uses 450/hr bottleneck instead of generic SKU targetHour (600/hr)
    const state: AppState = {
      theme: 'midnight',
      factoryName: 'Test Factory',
      isAuthenticated: true,
      currentUserRole: 'ADMINISTRATOR',
      currentSession: { role: 'ADMINISTRATOR', id: 'adm', name: 'Admin' },
      registeredOperators: [],
      registeredManagement: [],
      adminPin: '1234',
      currentTab: 'dashboard',
      master: {
        materials: [],
        wips: [],
        skus: [
          {
            id: 'sku-wf-1',
            code: 'SKU-WF-01',
            name: 'Wafer Cream Coklat 24x20g',
            isKite: false,
            targetHour: 600,
            cartonWeightKg: 2,
            bomRoutingNodes: bom.nodes
          }
        ],
        skuWips: [],
        wipMats: [],
        recipes: [],
        machines: [],
        tanks: [],
        productionLines: [{ id: 'line-1', code: 'L1', name: 'Line 1', isActive: true }],
        bomRoutings: [bom]
      },
      transactions: {
        requests: [],
        receipts: [],
        usages: [],
        wipBatches: [],
        cartonProductions: [
          {
            id: 'cp-1',
            timestamp: '2026-11-29T10:00:00.000Z',
            lineId: 'line-1',
            lineName: 'Line 1',
            skuId: 'sku-wf-1',
            skuCode: 'SKU-WF-01',
            skuName: 'Wafer Cream Coklat 24x20g',
            shift: 1,
            cartonsProduced: 3600, // At 450/hr over 480 min (8 hr) -> 100% Performance! (At 600/hr it would be 75%)
            tankDeductions: []
          }
        ],
        tankLogs: [],
        changeovers: [],
        productionStops: [],
        stockAdjustments: [],
        rejectLogs: []
      },
      activeSkuRun: null,
      activeSkuRuns: [],
      tank: {
        level: 0,
        maxCapacity: 1000,
        temp: 45,
        minTempTarget: 40,
        maxTempTarget: 55,
        isSimulationActive: false
      }
    };

    const oee = calculateLineShiftOee({
      state,
      lineId: 'line-1',
      dateStr: '2026-11-29',
      shift: 1,
      plannedShiftMinutes: 480
    });

    expect(oee.targetPerHour).toBe(450);
    expect(oee.performance).toBe(100);
    expect(oee.bottleneckInfo?.bottleneckMachineName).toBe('Cutter & Cream Spreader CS-01');
  });

  it('validates Holding Tank WIP Lv.2 compatibility against active line SKU BOM routing', () => {
    const bom = buildMultiLevelWaferBom();
    const wips: WIP[] = [
      { id: 'wip-cream', code: 'WIP2-CRM', name: 'Adonan Cream Coklat CK', batchWeightKg: 120 },
      { id: 'wip-batter', code: 'WIP2-BTR', name: 'Adonan Liquid Batter CK', batchWeightKg: 100 },
      { id: 'wip-strawberry', code: 'WIP2-STR', name: 'Selai Strawberry', batchWeightKg: 100 }
    ];
    const tanks: WipTank[] = [
      {
        id: 'ht-cream-1',
        code: 'HT-CRM-01',
        name: 'Holding Tank Cream 1',
        type: 'HOLDING_TANK',
        capacityKg: 500,
        currentLevelKg: 300,
        assignedWipId: 'wip-cream',
        status: 'ACTIVE'
      },
      {
        id: 'ht-cream-2',
        code: 'HT-CRM-02',
        name: 'Holding Tank Cream 2 (Salah Isi)',
        type: 'HOLDING_TANK',
        capacityKg: 500,
        currentLevelKg: 200,
        assignedWipId: 'wip-strawberry',
        status: 'ACTIVE'
      },
      {
        id: 'ht-batter-1',
        code: 'HT-BTR-01',
        name: 'Holding Tank Batter (CIP)',
        type: 'HOLDING_TANK',
        capacityKg: 500,
        currentLevelKg: 0,
        assignedWipId: 'wip-batter',
        status: 'CIP'
      },
      {
        id: 'ht-other',
        code: 'HT-99',
        name: 'Holding Tank Line Lain',
        type: 'HOLDING_TANK',
        capacityKg: 500,
        currentLevelKg: 250,
        assignedWipId: 'wip-strawberry',
        status: 'ACTIVE'
      }
    ];

    // Structural 2-arg validation
    const structuralOk = validateTankLineCompatibility('ht-cream-1', bom);
    expect(structuralOk.isCompatible).toBe(true);
    expect(structuralOk.status).toBe('COMPATIBLE');

    // Full validation with tank inventory
    const fullOk = validateTankLineCompatibility('ht-cream-1', bom, { tanks, wips });
    expect(fullOk.isCompatible).toBe(true);
    expect(fullOk.matchedWipNode?.itemCode).toBe('WIP2-CRM');

    const wrongWip = validateTankLineCompatibility('ht-cream-2', bom, { tanks, wips });
    expect(wrongWip.isCompatible).toBe(false);
    expect(wrongWip.status).toBe('WIP_MISMATCH');

    const cipTank = validateTankLineCompatibility('ht-batter-1', bom, { tanks, wips });
    expect(cipTank.isCompatible).toBe(false);
    expect(cipTank.status).toBe('TANK_UNAVAILABLE');

    const unlinkedTank = validateTankLineCompatibility('ht-other', bom, { tanks, wips });
    expect(unlinkedTank.isCompatible).toBe(false);
    expect(unlinkedTank.status).toBe('TANK_NOT_IN_BOM');
  });

  it('migrates legacy SKU/WipRecipe/SkuWip BOM format to BomRoutingNode cleanly while preserving legacy fields', () => {
    const materials: Material[] = [
      { id: 'mat-1', code: 'M01', name: 'Tepung', type: 'bubuk', source: 'GDRM', packaging: 'Zak 25kg', weightKg: 25 },
      { id: 'mat-2', code: 'M02', name: 'Coklat', type: 'liquid', source: 'Formulasi', packaging: 'Drum', weightKg: 200 }
    ];
    const machines: ProductionMachine[] = [
      { id: 'mc-1', code: 'MX-01', name: 'Mixer Utama', line: 'CK', capacityKgPerHour: 600, status: 'OPERATIONAL' }
    ];
    const tanks: WipTank[] = [
      {
        id: 'ht-legacy-1',
        code: 'HT-01',
        name: 'Holding Tank 1',
        type: 'HOLDING_TANK',
        capacityKg: 500,
        currentLevelKg: 250,
        assignedWipId: 'wip-1',
        status: 'ACTIVE'
      }
    ];
    const wips: WIP[] = [
      {
        id: 'wip-1',
        code: 'WIP-01',
        name: 'Pasta Coklat',
        batchWeightKg: 100,
        assignedMachineId: 'mc-1',
        targetTankId: 'ht-legacy-1'
      }
    ];
    const recipes: WipRecipe[] = [
      {
        id: 'rec-1',
        wipId: 'wip-1',
        recipeCode: 'RSP-01',
        recipeName: 'Resep Standar',
        isDefault: true,
        totalWeightKg: 100,
        items: [
          { id: 'ri-1', materialId: 'mat-1', amount: 60, unit: 'kg', amountKg: 60 },
          { id: 'ri-2', materialId: 'mat-2', amount: 40, unit: 'kg', amountKg: 40 }
        ]
      }
    ];
    const sku: SKU = {
      id: 'sku-leg-1',
      code: 'SKU-LEG',
      name: 'Biskuit Coklat',
      isKite: false,
      targetHour: 500,
      cartonWeightKg: 2
    };
    const skuWips: SkuWip[] = [
      { id: 'sw-1', skuId: 'sku-leg-1', wipId: 'wip-1', kgWipPerCartonSku: 0.5 }
    ];

    const recipeSubtree = convertLegacyWipRecipeToRoutingNodes({
      wip: wips[0],
      recipe: recipes[0],
      parentNodeId: 'parent-wip1',
      materials,
      machines,
      tanks
    });
    expect(recipeSubtree).toHaveLength(3);
    expect(recipeSubtree[0].level).toBe('WIP_2');
    expect(recipeSubtree[0].supplyTankIds).toEqual(['ht-legacy-1']);

    const fullNodes = migrateLegacySkuBomToRoutingNodes(sku, {
      wips,
      skuWips,
      wipMats: [],
      recipes,
      materials,
      machines,
      tanks,
      productionLines: [{ id: 'line-1', code: 'L1', name: 'Line 1', isActive: true }]
    });

    // Explode 1000 cartons -> 500 kg WIP -> 5 batches -> 300 kg Tepung + 200 kg Coklat
    const explosion = explodeSkuBom(fullNodes, 1000);
    expect(explosion.wipLevel2Requirements[0].grossKg).toBe(500);
    expect(explosion.wipLevel2Requirements[0].requiredBatchesExact).toBe(5);
    expect(explosion.rawMaterialRequirements.find(r => r.itemId === 'mat-1')?.grossQty).toBe(300);
    expect(explosion.rawMaterialRequirements.find(r => r.itemId === 'mat-2')?.grossQty).toBe(200);

    expect(getBottleneckCycleTime(fullNodes).bottleneckCapacityPerHour).toBe(500);
    expect(validateTankLineCompatibility('ht-legacy-1', fullNodes, { tanks, wips }).isCompatible).toBe(true);

    const routings = migrateLegacyMasterToBomRoutings({
      skus: [sku],
      wips,
      skuWips,
      wipMats: [],
      recipes,
      materials,
      machines,
      tanks
    });
    expect(routings).toHaveLength(1);
    expect(routings[0].skuId).toBe('sku-leg-1');

    // resolveSkuBomNodes falls back to legacy migration when no explicit routing is saved,
    // and prefers explicit bomRoutings when present
    const resolvedFallback = resolveSkuBomNodes('sku-leg-1', {
      skus: [sku],
      wips,
      skuWips,
      wipMats: [],
      recipes,
      materials,
      machines,
      tanks
    });
    expect(resolvedFallback.some(n => n.level === 'WIP_2')).toBe(true);

    const customExplicit = buildMultiLevelWaferBom();
    const resolvedExplicit = resolveSkuBomNodes('sku-wf-1', {
      skus: [{ ...sku, id: 'sku-wf-1' }],
      wips,
      skuWips,
      wipMats: [],
      recipes,
      materials,
      machines,
      tanks,
      bomRoutings: [customExplicit]
    });
    expect(resolvedExplicit).toHaveLength(customExplicit.nodes.length);
  });

  it('roundtrips Multi-Level Routing BOM through exportMultiLevelBomRoutingToCsv and parseMultiLevelBomRoutingFile', () => {
    const customBom = buildMultiLevelWaferBom();
    // Attach changeoverMinutes, varianceWarningPct, varianceCriticalPct, and DRAFT status
    const annotatedNodes = customBom.nodes.map(n =>
      n.level === 'WIP_1'
        ? {
            ...n,
            changeoverMinutes: 45,
            varianceWarningPct: 2.5,
            varianceCriticalPct: 6.0
          }
        : n
    );
    const sku: SKU = {
      id: 'sku-wf-1',
      code: 'SKU-WF-01',
      name: 'Wafer Cream Coklat 24x20g',
      isKite: false,
      targetHour: 600,
      cartonWeightKg: 2.0,
      bomStatus: 'DRAFT',
      bomRoutingNodes: annotatedNodes
    };

    const masterForExport = {
      skus: [sku],
      wips: [
        { id: 'wip-batter', code: 'WIP2-BTR', name: 'Adonan Liquid Batter CK', batchWeightKg: 100 },
        { id: 'wip-cream', code: 'WIP2-CRM', name: 'Adonan Cream Coklat CK', batchWeightKg: 120 }
      ] as WIP[],
      materials: [
        { id: 'mat-flour', code: 'MAT-FLR', name: 'Tepung Terigu', type: 'bubuk', source: 'GDRM', packaging: 'Sak 25kg', weightKg: 25, initialStockCk: 0, initialStockWineroto: 0, initialStockTank: 0 },
        { id: 'mat-oil', code: 'MAT-OIL', name: 'Minyak Nabati', type: 'liquid', source: 'Formulasi', packaging: 'Jerigen', weightKg: 20, initialStockCk: 0, initialStockWineroto: 0, initialStockTank: 0 },
        { id: 'mat-sugar', code: 'MAT-SGR', name: 'Gula Halus', type: 'bubuk', source: 'GDRM', packaging: 'Sak 50kg', weightKg: 50, initialStockCk: 0, initialStockWineroto: 0, initialStockTank: 0 },
        { id: 'mat-cocoa', code: 'MAT-COC', name: 'Kakao Bubuk', type: 'bubuk', source: 'GDRM', packaging: 'Sak 25kg', weightKg: 25, initialStockCk: 0, initialStockWineroto: 0, initialStockTank: 0 }
      ] as Material[],
      machines: [
        { id: 'mach-flowpack', code: 'FP-01', name: 'Flowpack High-Speed FP-01', line: 'Line 1', capacityKgPerHour: 600, status: 'OPERATIONAL' },
        { id: 'mach-cutter', code: 'CS-01', name: 'Cutter & Cream Spreader CS-01', line: 'Line 1', capacityKgPerHour: 450, status: 'OPERATIONAL' },
        { id: 'mach-oven', code: 'OV-01', name: 'Baking Oven Tunnel OV-01', line: 'Line 1', capacityKgPerHour: 520, status: 'OPERATIONAL' },
        { id: 'mach-ck-batter', code: 'CK-01', name: 'Mixer Batter CK-01', line: 'CK', capacityKgPerHour: 300, status: 'OPERATIONAL' },
        { id: 'mach-ck-cream', code: 'CK-02', name: 'Ball Mill Cream CK-02', line: 'CK', capacityKgPerHour: 250, status: 'OPERATIONAL' }
      ] as ProductionMachine[],
      tanks: [
        { id: 'ht-batter-1', code: 'HT-BTR-1', name: 'Holding Tank Batter 1', type: 'HOLDING_TANK', capacityKg: 1000, currentLevelKg: 0 },
        { id: 'ht-cream-1', code: 'HT-CRM-1', name: 'Holding Tank Cream 1', type: 'HOLDING_TANK', capacityKg: 1000, currentLevelKg: 0 },
        { id: 'ht-cream-2', code: 'HT-CRM-2', name: 'Holding Tank Cream 2', type: 'HOLDING_TANK', capacityKg: 1000, currentLevelKg: 0 }
      ] as WipTank[],
      skuWips: [],
      wipMats: [],
      recipes: [],
      bomRoutings: [{ ...customBom, bomStatus: 'DRAFT', nodes: annotatedNodes }]
    } as unknown as AppState['master'];

    const csvText = exportMultiLevelBomRoutingToCsv({ skus: [sku], master: masterForExport });
    const parsed = parseMultiLevelBomRoutingFile(csvText, masterForExport);

    expect(parsed.errors).toHaveLength(0);
    expect(parsed.valid).toHaveLength(1);
    const reimported = parsed.valid[0];
    expect(reimported.bomStatus).toBe('DRAFT');
    expect(reimported.nodes).toHaveLength(annotatedNodes.length);

    const cutterNode = reimported.nodes.find((n: BomRoutingNode) => n.itemCode === 'WIP1-CUT');
    expect(cutterNode).toBeDefined();
    expect(cutterNode!.changeoverMinutes).toBe(45);
    expect(cutterNode!.varianceWarningPct).toBe(2.5);
    expect(cutterNode!.varianceCriticalPct).toBe(6.0);
    expect(cutterNode!.supplyTankIds).toContain('ht-cream-1');
    expect(cutterNode!.inputSources.length).toBe(2);

    const explosionAfterRoundtrip = explodeSkuBom(reimported, 900);
    expect(explosionAfterRoundtrip.wipLevel2Requirements.find(w => w.itemCode === 'WIP2-CRM')?.requiredBatchesExact).toBe(10);
  });
});

