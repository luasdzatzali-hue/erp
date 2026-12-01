import {
  AppState,
  Material,
  WIP,
  SKU,
  SkuWip,
  WipMaterial,
  WipRecipe,
  ProductionMachine,
  WipTank,
  CartonProductionLog,
  TankTransferLog,
  UserRole,
  RegisteredOperator,
  RegisteredManagement,
  CurrentUserSession,
  StorageLocation,
  PalletAllocation,
  PalletInventoryLot,
  ProductionLine,
  LineStockBalance,
  AuditLogEntry
} from '../types';
import { resolveEffectiveRole } from './roleAccess';
import { migrateLegacyMasterToBomRoutings } from './recipeParser';

export const STORAGE_KEY = 'prodtrack_state_v9';

export const SAMPLE_PRODUCTION_LINES: ProductionLine[] = [
  { id: 'line_a', code: 'LINE-A', name: 'Line A', description: 'Jalur Produksi Utama A', isActive: true },
  { id: 'line_b', code: 'LINE-B', name: 'Line B', description: 'Jalur Produksi B', isActive: true },
  { id: 'line_c', code: 'LINE-C', name: 'Line C', description: 'Jalur Produksi C', isActive: true },
  { id: 'line_d', code: 'LINE-D', name: 'Line D', description: 'Jalur Produksi D', isActive: true }
];

export const SAMPLE_OPERATORS: RegisteredOperator[] = [
  {
    id: 'op_1',
    name: 'Ahmad Fauzi',
    nik: 'OPR-2024-001',
    assignedLine: 'Line 1 (Biskuit Domestik)',
    assignedShift: 1,
    status: 'ACTIVE',
    registeredAt: '2026-01-15',
    notes: 'Leader Batching & Pengoperasian Mixer MX-01'
  },
  {
    id: 'op_2',
    name: 'Budi Santoso',
    nik: 'OPR-2024-002',
    assignedLine: 'Line 1 (Biskuit Domestik)',
    assignedShift: 1,
    status: 'ACTIVE',
    registeredAt: '2026-02-01',
    notes: 'Operator Cooker & Holding Tank HT-01'
  },
  {
    id: 'op_3',
    name: 'Candra Wijaya',
    nik: 'OPR-2024-003',
    assignedLine: 'Line 2 (Wafer Ekspor KITE)',
    assignedShift: 2,
    status: 'ACTIVE',
    registeredAt: '2026-03-10',
    notes: 'Operator Enrober & Storage Tank ST-01'
  },
  {
    id: 'op_4',
    name: 'Dedi Kurniawan',
    nik: 'OPR-2024-004',
    assignedLine: 'Line 2 (Wafer Ekspor KITE)',
    assignedShift: 3,
    status: 'ACTIVE',
    registeredAt: '2026-04-05',
    notes: 'Operator Shift 3 Malam & Buffer Adonan'
  }
];

export const SAMPLE_MANAGEMENT: RegisteredManagement[] = [
  {
    id: 'mgt_1',
    name: 'Ir. Hendra Gunawan, M.M.',
    email: 'hendra.gunawan@factory.co.id',
    title: 'Factory General Manager',
    department: 'Plant Operations Management',
    hasViewAccess: true,
    registeredAt: '2026-01-10',
    notes: 'Akses penuh monitoring dashboard produksi harian'
  },
  {
    id: 'mgt_2',
    name: 'Siti Rahayu, S.T.',
    email: 'siti.rahayu@factory.co.id',
    title: 'Head of Quality Control & Assurance',
    department: 'Quality Management',
    hasViewAccess: true,
    registeredAt: '2026-01-12',
    notes: 'Monitoring status tangki & hasil uji WIP'
  },
  {
    id: 'mgt_3',
    name: 'Bambang Sudiro, S.E.',
    email: 'bambang.sudiro@factory.co.id',
    title: 'Supply Chain & Inventory Director',
    department: 'Supply Chain Management',
    hasViewAccess: true,
    registeredAt: '2026-02-20',
    notes: 'Monitoring saldo stok material CK & WINEROTO'
  },
  {
    id: 'mgt_4',
    name: 'Dewi Lestari, M.Sc.',
    email: 'dewi.lestari@factory.co.id',
    title: 'Production Planning & Control (PPIC) Manager',
    department: 'PPIC',
    hasViewAccess: false,
    registeredAt: '2026-03-01',
    notes: 'Membutuhkan persetujuan Administrator untuk akses melihat'
  }
];

export const SAMPLE_MACHINES: ProductionMachine[] = [
  {
    id: 'mach_1',
    code: 'MX-01',
    name: 'Mixer High-Shear Adonan Utama',
    line: 'Line 1 (Biskuit Domestik)',
    capacityKgPerHour: 800,
    status: 'OPERATIONAL',
    operatorAssigned: 'Ahmad Fauzi (Shift 1)',
    notes: 'Kapasitas batching hingga 500 kg per siklus adonan',
    currentWipId: 'wip_2',
    currentWipName: 'WIP Adonan Utama Biskuit',
    lastChangeoverDate: new Date(Date.now() - 3600000 * 24).toISOString(),
    changeoverHistory: [
      {
        id: 'co_sample_01',
        machineId: 'mach_1',
        machineCode: 'MX-01',
        machineName: 'Mixer High-Shear Adonan Utama',
        timestamp: new Date(Date.now() - 3600000 * 24).toISOString(),
        fromWipId: 'wip_1',
        fromWipName: 'WIP Sirup Glukosa & Karamel',
        toWipId: 'wip_2',
        toWipName: 'WIP Adonan Utama Biskuit',
        targetTankId: 'tank_ht_2',
        targetTankCode: 'HT-02',
        changeoverType: 'MAJOR_ALLERGEN',
        durationMinutes: 45,
        operatorName: 'Ahmad Fauzi (Shift 1)',
        qcInspectorName: 'Siti Rahayu (QC)',
        checklist: {
          lineClearanceDone: true,
          cleaningSanitationDone: true,
          toolingMouldSwapped: true,
          parameterConfigured: true,
          qcSwabClearanceDone: true
        },
        notes: 'Pembersihan basah & swab alergen susu lolos, bilas air RO 60°C',
        status: 'COMPLETED',
        startedAt: new Date(Date.now() - 3600000 * 25).toISOString(),
        completedAt: new Date(Date.now() - 3600000 * 24).toISOString()
      }
    ]
  },
  {
    id: 'mach_2',
    code: 'CK-01',
    name: 'Cooker & Vacuum Tank Sirup Glukosa',
    line: 'Line 1 (Biskuit Domestik)',
    capacityKgPerHour: 500,
    status: 'OPERATIONAL',
    operatorAssigned: 'Budi Santoso (Shift 1)',
    notes: 'Jalur pipa terhubung langsung ke Holding Tank HT-01',
    currentWipId: 'wip_1',
    currentWipName: 'WIP Sirup Glukosa & Karamel',
    lastChangeoverDate: new Date(Date.now() - 3600000 * 48).toISOString(),
    changeoverHistory: [
      {
        id: 'co_sample_02',
        machineId: 'mach_2',
        machineCode: 'CK-01',
        machineName: 'Cooker & Vacuum Tank Sirup Glukosa',
        timestamp: new Date(Date.now() - 3600000 * 48).toISOString(),
        fromWipId: undefined,
        fromWipName: 'Startup Line Sirup',
        toWipId: 'wip_1',
        toWipName: 'WIP Sirup Glukosa & Karamel',
        targetTankId: 'tank_ht_1',
        targetTankCode: 'HT-01',
        changeoverType: 'FULL_CIP',
        durationMinutes: 60,
        operatorName: 'Budi Santoso (Shift 1)',
        qcInspectorName: 'Siti Rahayu (QC)',
        checklist: {
          lineClearanceDone: true,
          cleaningSanitationDone: true,
          toolingMouldSwapped: false,
          parameterConfigured: true,
          qcSwabClearanceDone: true
        },
        notes: 'Siklus CIP sirkulasi uap panas 85°C selama 30 menit',
        status: 'COMPLETED',
        startedAt: new Date(Date.now() - 3600000 * 49).toISOString(),
        completedAt: new Date(Date.now() - 3600000 * 48).toISOString()
      }
    ]
  },
  {
    id: 'mach_3',
    code: 'ENR-01',
    name: 'Enrober Unit Coating Cokelat KITE',
    line: 'Line 2 (Wafer Ekspor KITE)',
    capacityKgPerHour: 650,
    status: 'OPERATIONAL',
    operatorAssigned: 'Candra Wijaya (Shift 2)',
    notes: 'Suhu tempering diatur presisi 31.5°C',
    currentWipId: 'wip_3',
    currentWipName: 'WIP Coating Cokelat KITE',
    lastChangeoverDate: new Date(Date.now() - 3600000 * 12).toISOString(),
    changeoverHistory: [
      {
        id: 'co_sample_03',
        machineId: 'mach_3',
        machineCode: 'ENR-01',
        machineName: 'Enrober Unit Coating Cokelat KITE',
        timestamp: new Date(Date.now() - 3600000 * 12).toISOString(),
        fromWipId: 'wip_2',
        fromWipName: 'WIP Adonan Utama Biskuit',
        toWipId: 'wip_3',
        toWipName: 'WIP Coating Cokelat KITE',
        targetTankId: 'tank_st_1',
        targetTankCode: 'ST-WIP-01',
        changeoverType: 'MINOR',
        durationMinutes: 25,
        operatorName: 'Candra Wijaya (Shift 2)',
        qcInspectorName: 'Doni Pratama (QC)',
        checklist: {
          lineClearanceDone: true,
          cleaningSanitationDone: true,
          toolingMouldSwapped: true,
          parameterConfigured: true,
          qcSwabClearanceDone: true
        },
        notes: 'Pergantian curtain nozzle enrober 600mm & kalibrasi belt speed',
        status: 'COMPLETED',
        startedAt: new Date(Date.now() - 3600000 * 13).toISOString(),
        completedAt: new Date(Date.now() - 3600000 * 12).toISOString()
      }
    ]
  },
  {
    id: 'mach_4',
    code: 'EXT-01',
    name: 'Twin-Screw Continuous Extruder',
    line: 'Line 2 (Wafer Ekspor KITE)',
    capacityKgPerHour: 750,
    status: 'STANDBY',
    operatorAssigned: 'Dedi Kurniawan',
    notes: 'Siap untuk jadwal produksi shift malam',
    currentWipId: 'wip_3',
    currentWipName: 'WIP Coating Cokelat KITE'
  }
];

export const SAMPLE_TANKS: WipTank[] = [
  {
    id: 'tank_ht_1',
    code: 'HT-01',
    name: 'Holding Tank Sirup Karamel #1',
    type: 'HOLDING_TANK',
    capacityKg: 600.0,
    currentLevelKg: 480.0,
    assignedWipId: 'wip_1',
    assignedMachineId: 'mach_2',
    assignedMachineIds: ['mach_2'],
    temp: 49.5,
    agitatorStatus: 'ON',
    status: 'ACTIVE',
    minAlertKg: 100.0,
    notes: 'Penampung antara sebelum dosing ke mixer adonan'
  },
  {
    id: 'tank_ht_2',
    code: 'HT-02',
    name: 'Holding Tank Buffer Adonan #2',
    type: 'HOLDING_TANK',
    capacityKg: 800.0,
    currentLevelKg: 620.0,
    assignedWipId: 'wip_2',
    assignedMachineId: 'mach_1',
    assignedMachineIds: ['mach_1', 'mach_2'], // Multi-mesin: Mixer 1 & Cooker 1
    temp: 28.2,
    agitatorStatus: 'ON',
    status: 'ACTIVE',
    minAlertKg: 150.0,
    notes: 'Buffer feeding adonan terisi dari Mixer MX-01 dan Cooker CK-01'
  },
  {
    id: 'tank_st_1',
    code: 'ST-WIP-01',
    name: 'Storage Tank WIP Coating Ekspor',
    type: 'STORAGE_TANK',
    capacityKg: 2500.0,
    currentLevelKg: 1950.0,
    assignedWipId: 'wip_3',
    assignedMachineId: 'mach_3',
    assignedMachineIds: ['mach_3', 'mach_4'], // Multi-mesin: Enrober 1 & Extruder 1
    temp: 43.0,
    agitatorStatus: 'ON',
    status: 'ACTIVE',
    minAlertKg: 400.0,
    notes: 'Tangki penyimpanan utama WIP coating bersumber dari Enrober ENR-01 & Extruder EXT-01'
  },
  {
    id: 'tank_st_2',
    code: 'ST-WIP-02',
    name: 'Storage Tank Bulk Sirup Reserve',
    type: 'STORAGE_TANK',
    capacityKg: 3000.0,
    currentLevelKg: 2400.0,
    assignedWipId: 'wip_1',
    assignedMachineId: 'mach_2',
    assignedMachineIds: ['mach_2'],
    temp: 47.0,
    agitatorStatus: 'OFF',
    status: 'ACTIVE',
    minAlertKg: 500.0,
    notes: 'Penyimpanan sirup glukosa curah kapasitas besar'
  },
  {
    id: 'tank_ht_3',
    code: 'HT-03',
    name: 'Holding Tank Fast Batch Coating #3',
    type: 'HOLDING_TANK',
    capacityKg: 500.0,
    currentLevelKg: 390.0,
    assignedWipId: 'wip_3',
    assignedMachineId: 'mach_3',
    assignedMachineIds: ['mach_3'],
    temp: 42.5,
    agitatorStatus: 'ON',
    status: 'ACTIVE',
    minAlertKg: 80.0,
    notes: 'Holding tank sirkulasi return untuk enrober line 2'
  }
];

export const DEFAULT_STATE: AppState = {
  theme: 'midnight',
  isAuthenticated: false,
  currentUserRole: 'OPERATOR',
  currentSession: {
    role: 'OPERATOR',
    id: 'op_1',
    name: 'Ahmad Fauzi',
    subtitle: 'Operator Line 1 · Shift 1'
  },
  registeredOperators: SAMPLE_OPERATORS,
  registeredManagement: SAMPLE_MANAGEMENT,
  adminPin: '12345678',
  adminGoogleEmails: ['luasdzatzali@gmail.com'],
  currentAdminUser: null,
  currentTab: 'admin-portal',
  master: {
    materials: [],
    wips: [],
    skus: [],
    skuWips: [],
    wipMats: [],
    machines: [],
    tanks: [],
    productionLines: SAMPLE_PRODUCTION_LINES
  },
  transactions: {
    requests: [],
    receipts: [],
    usages: [],
    wipBatches: [],
    cartonProductions: [],
    tankLogs: [],
    changeovers: [],
    productionStops: [],
    stockAdjustments: [],
    rejectLogs: []
  },
  activeSkuRun: null,
  activeSkuRuns: [],
  tank: {
    level: 750.0,
    maxCapacity: 1000.0,
    temp: 48.5,
    minTempTarget: 45.0,
    maxTempTarget: 55.0,
    isSimulationActive: true
  },
  auditLogs: []
};

export const SAMPLE_MATERIALS: Material[] = [
  { id: 'mat_1', name: 'Tepung Terigu Premix', code: 'MAT-TP-01', type: 'bubuk', source: 'GDRM', packaging: 'Zak 25.0000 kg', weightKg: 25.0000, minStockAlert: 100, packSize: 25, packUnit: 'Zak', initialStockCk: 2500, initialStockWineroto: 500, initialStockTank: 0 },
  { id: 'mat_2', name: 'Gula Pasir Rafinasi (50 kg)', code: 'MAT-GL-01', type: 'padat', source: 'GDRM', packaging: 'Zak 50.0000 kg', weightKg: 50.0000, minStockAlert: 200, packSize: 50, packUnit: 'Zak', initialStockCk: 1500, initialStockWineroto: 1000, initialStockTank: 0 },
  { id: 'mat_2_15k', name: 'Gula Pasir Rafinasi (15 kg)', code: 'MAT-GL-01', type: 'padat', source: 'GDRM', packaging: 'Zak 15.0000 kg', weightKg: 15.0000, minStockAlert: 100, packSize: 15, packUnit: 'Zak', initialStockCk: 300, initialStockWineroto: 150, initialStockTank: 0 },
  { id: 'mat_2_form', name: 'Gula Pasir Formulasi Khusus', code: 'MAT-GL-01', type: 'padat', source: 'Formulasi', packaging: 'Zak 25.0000 kg', weightKg: 25.0000, minStockAlert: 50, packSize: 25, packUnit: 'Zak', initialStockCk: 50, initialStockWineroto: 250, initialStockTank: 0 },
  { id: 'mat_3', name: 'Minyak Nabati RBDPO', code: 'MAT-MY-01', type: 'liquid', source: 'GDRM', packaging: 'Drum 180.0000 kg', weightKg: 180.0000, minStockAlert: 300, packSize: 180, packUnit: 'Drum', initialStockCk: 0, initialStockWineroto: 0, initialStockTank: 3500 },
  { id: 'mat_4', name: 'Flavor Choco Paste', code: 'MAT-FL-02', type: 'liquid', source: 'Formulasi', packaging: 'Jerigen 10.0000 kg', weightKg: 10.0000, minStockAlert: 30, packSize: 10, packUnit: 'Jerigen', initialStockCk: 40, initialStockWineroto: 120, initialStockTank: 0 },
  { id: 'mat_5', name: 'Premix Vitamin Custom', code: 'MAT-PX-03', type: 'bubuk', source: 'Formulasi', packaging: 'Batching 4.2500 kg', weightKg: 4.2500, minStockAlert: 15, packSize: 4.25, packUnit: 'Batching', initialStockCk: 15, initialStockWineroto: 85, initialStockTank: 0 },
  { id: 'mat_6', name: 'Lecithin Emulsifier', code: 'MAT-LC-01', type: 'liquid', source: 'Formulasi', packaging: 'Batching 1.8500 kg', weightKg: 1.8500, minStockAlert: 10, packSize: 1.85, packUnit: 'Batching', initialStockCk: 10, initialStockWineroto: 50, initialStockTank: 0 },
  { id: 'mat_7', name: 'Garam Halus Industri', code: 'MAT-GR-01', type: 'padat', source: 'GDRM', packaging: 'Zak 25.0000 kg', weightKg: 25.0000, minStockAlert: 50, packSize: 25, packUnit: 'Zak', initialStockCk: 500, initialStockWineroto: 250, initialStockTank: 0 },
  { id: 'mat_8', name: 'Skim Milk Powder', code: 'MAT-SM-01', type: 'bubuk', source: 'GDRM', packaging: 'Zak 25.0000 kg', weightKg: 25.0000, minStockAlert: 75, packSize: 25, packUnit: 'Zak', initialStockCk: 750, initialStockWineroto: 250, initialStockTank: 0 },
];

export const SAMPLE_WIPS: WIP[] = [
  {
    id: 'wip_1',
    name: 'WIP Sirup Glukosa & Karamel',
    code: 'WIP-LQD-01',
    batchWeightKg: 100.0000,
    description: 'Komponen liquid suhu hangat',
    assignedMachineId: 'mach_2',
    assignedMachineIds: ['mach_2', 'mach_1'],
    targetTankType: 'HOLDING_TANK',
    targetTankId: 'tank_ht_1',
    targetTankIds: ['tank_ht_1', 'tank_st_1'],
    productionDurationMinutes: 20
  },
  {
    id: 'wip_2',
    name: 'WIP Adonan Utama Biskuit',
    code: 'WIP-DRY-01',
    batchWeightKg: 250.0000,
    description: 'Basis tepung premix',
    assignedMachineId: 'mach_1',
    assignedMachineIds: ['mach_1', 'mach_4'],
    targetTankType: 'HOLDING_TANK',
    targetTankId: 'tank_ht_2',
    targetTankIds: ['tank_ht_2', 'tank_st_2'],
    productionDurationMinutes: 35
  },
  {
    id: 'wip_3',
    name: 'WIP Coating Cokelat KITE',
    code: 'WIP-COT-01',
    batchWeightKg: 150.0000,
    description: 'Formula coating ekspor',
    assignedMachineId: 'mach_3',
    assignedMachineIds: ['mach_3', 'mach_1'],
    targetTankType: 'STORAGE_TANK',
    targetTankId: 'tank_st_1',
    targetTankIds: ['tank_st_1', 'tank_ht_3'],
    productionDurationMinutes: 45
  }
];

export const SAMPLE_SKUS: SKU[] = [
  { id: 'sku_1', name: 'Biskuit Choco Delight (Domestik)', code: 'SKU-DOM-01', isKite: false, targetHour: 450, cartonWeightKg: 12.0000 },
  { id: 'sku_2', name: 'Wafer Choco Roll (KITE Ekspor)', code: 'SKU-EXP-02', isKite: true, targetHour: 600, cartonWeightKg: 10.5000 }
];

export const SAMPLE_SKU_WIPS: SkuWip[] = [
  // SKU 1 (Domestik) needs 7.2 kg WIP Adonan + 4.8 kg WIP Sirup per carton
  { id: 'sw_1', skuId: 'sku_1', wipId: 'wip_2', kgWipPerCartonSku: 7.2000 },
  { id: 'sw_2', skuId: 'sku_1', wipId: 'wip_1', kgWipPerCartonSku: 4.8000 },
  // SKU 2 (KITE Ekspor) needs 5.0 kg WIP Adonan + 5.5 kg WIP Coating
  { id: 'sw_3', skuId: 'sku_2', wipId: 'wip_2', kgWipPerCartonSku: 5.0000 },
  { id: 'sw_4', skuId: 'sku_2', wipId: 'wip_3', kgWipPerCartonSku: 5.5000 },
];

export const SAMPLE_WIP_MATS: WipMaterial[] = [
  // WIP 1 (100 kg) = 60 kg Minyak Nabati + 25 kg Gula + 10 kg Flavor Choco + 5 kg Lecithin
  { id: 'wm_1', wipId: 'wip_1', materialId: 'mat_3', materialKgPerBatch: 60.0000 },
  { id: 'wm_2', wipId: 'wip_1', materialId: 'mat_2', materialKgPerBatch: 25.0000 },
  { id: 'wm_3', wipId: 'wip_1', materialId: 'mat_4', materialKgPerBatch: 10.0000 },
  { id: 'wm_4', wipId: 'wip_1', materialId: 'mat_6', materialKgPerBatch: 5.0000 },

  // WIP 2 (250 kg) = 175 kg Tepung + 50 kg Gula + 15 kg Skim Milk + 5.75 kg Garam + 4.25 kg Premix
  { id: 'wm_5', wipId: 'wip_2', materialId: 'mat_1', materialKgPerBatch: 175.0000 },
  { id: 'wm_6', wipId: 'wip_2', materialId: 'mat_2', materialKgPerBatch: 50.0000 },
  { id: 'wm_7', wipId: 'wip_2', materialId: 'mat_8', materialKgPerBatch: 15.0000 },
  { id: 'wm_8', wipId: 'wip_2', materialId: 'mat_7', materialKgPerBatch: 5.7500 },
  { id: 'wm_9', wipId: 'wip_2', materialId: 'mat_5', materialKgPerBatch: 4.2500 },

  // WIP 3 (150 kg) = 80 kg Minyak + 40 kg Gula + 20 kg Flavor + 10 kg Skim Milk
  { id: 'wm_10', wipId: 'wip_3', materialId: 'mat_3', materialKgPerBatch: 80.0000 },
  { id: 'wm_11', wipId: 'wip_3', materialId: 'mat_2', materialKgPerBatch: 40.0000 },
  { id: 'wm_12', wipId: 'wip_3', materialId: 'mat_4', materialKgPerBatch: 20.0000 },
  { id: 'wm_13', wipId: 'wip_3', materialId: 'mat_8', materialKgPerBatch: 10.0000 },
];

export const SAMPLE_RECIPES: WipRecipe[] = [
  {
    id: 'rcp_1',
    wipId: 'wip_1',
    recipeCode: 'RSP-WIP01-A',
    recipeName: 'Resep Standar Sirup Glukosa & Karamel',
    description: 'Resep dasar komponen sirup dengan pemanasan vacuum',
    isDefault: true,
    totalWeightKg: 100.0,
    items: [
      { id: 'ri_1', materialId: 'mat_3', materialName: 'Minyak Nabati RBDPO', materialCode: 'MAT-MY-01', materialType: 'liquid', amount: 60, unit: 'kg', amountKg: 60.0 },
      { id: 'ri_2', materialId: 'mat_2', materialName: 'Gula Pasir Rafinasi', materialCode: 'MAT-GL-01', materialType: 'padat', amount: 25, unit: 'kg', amountKg: 25.0 },
      { id: 'ri_3', materialId: 'mat_4', materialName: 'Flavor Choco Paste', materialCode: 'MAT-FL-02', materialType: 'liquid', amount: 10, unit: 'kg', amountKg: 10.0 },
      { id: 'ri_4', materialId: 'mat_6', materialName: 'Lecithin Emulsifier', materialCode: 'MAT-LC-01', materialType: 'liquid', amount: 5, unit: 'kg', amountKg: 5.0 }
    ],
    createdAt: '2026-01-10T00:00:00.000Z'
  },
  {
    id: 'rcp_2',
    wipId: 'wip_2',
    recipeCode: 'RSP-WIP02-A',
    recipeName: 'Resep Adonan Biskuit Crispy Gurih',
    description: 'Resep utama adonan biskuit homogenitas tinggi',
    isDefault: true,
    totalWeightKg: 250.0,
    items: [
      { id: 'ri_5', materialId: 'mat_1', materialName: 'Tepung Terigu Premix', materialCode: 'MAT-TP-01', materialType: 'bubuk', amount: 175, unit: 'kg', amountKg: 175.0 },
      { id: 'ri_6', materialId: 'mat_2', materialName: 'Gula Pasir Rafinasi', materialCode: 'MAT-GL-01', materialType: 'padat', amount: 50, unit: 'kg', amountKg: 50.0 },
      { id: 'ri_7', materialId: 'mat_8', materialName: 'Skim Milk Powder', materialCode: 'MAT-SM-01', materialType: 'bubuk', amount: 15, unit: 'kg', amountKg: 15.0 },
      { id: 'ri_8', materialId: 'mat_7', materialName: 'Garam Halus Industri', materialCode: 'MAT-GR-01', materialType: 'padat', amount: 5750, unit: 'gr', amountKg: 5.75 },
      { id: 'ri_9', materialId: 'mat_5', materialName: 'Premix Vitamin Custom', materialCode: 'MAT-PX-03', materialType: 'bubuk', amount: 4250, unit: 'gr', amountKg: 4.25 }
    ],
    createdAt: '2026-01-10T00:00:00.000Z'
  },
  {
    id: 'rcp_3',
    wipId: 'wip_3',
    recipeCode: 'RSP-WIP03-A',
    recipeName: 'Resep Coating Cokelat KITE Ekspor',
    description: 'Resep cokelat coating standar ekspor bersertifikat ISO',
    isDefault: true,
    totalWeightKg: 150.0,
    items: [
      { id: 'ri_10', materialId: 'mat_3', materialName: 'Minyak Nabati RBDPO', materialCode: 'MAT-MY-01', materialType: 'liquid', amount: 80, unit: 'kg', amountKg: 80.0 },
      { id: 'ri_11', materialId: 'mat_2', materialName: 'Gula Pasir Rafinasi', materialCode: 'MAT-GL-01', materialType: 'padat', amount: 40, unit: 'kg', amountKg: 40.0 },
      { id: 'ri_12', materialId: 'mat_4', materialName: 'Flavor Choco Paste', materialCode: 'MAT-FL-02', materialType: 'liquid', amount: 20, unit: 'kg', amountKg: 20.0 },
      { id: 'ri_13', materialId: 'mat_8', materialName: 'Skim Milk Powder', materialCode: 'MAT-SM-01', materialType: 'bubuk', amount: 10, unit: 'kg', amountKg: 10.0 }
    ],
    createdAt: '2026-01-10T00:00:00.000Z'
  }
];

export function getSampleState(): AppState {
  const sampleCartonLogs: CartonProductionLog[] = [
    {
      id: 'cp_001',
      timestamp: new Date(Date.now() - 3600000 * 2).toISOString(),
      skuId: 'sku_1',
      skuName: 'Biskuit Choco Delight (Domestik)',
      skuCode: 'SKU-DOM-01',
      cartonsProduced: 50,
      shift: 1,
      operatorName: 'Ahmad Fauzi',
      tankDeductions: [
        {
          tankId: 'tank_ht_2',
          tankCode: 'HT-02',
          tankName: 'Holding Tank Buffer Adonan #2',
          tankType: 'HOLDING_TANK',
          wipId: 'wip_2',
          wipName: 'WIP Adonan Utama Biskuit',
          kgPerCarton: 7.2,
          kgDeducted: 360.0,
          remainingLevelKg: 620.0
        },
        {
          tankId: 'tank_ht_1',
          tankCode: 'HT-01',
          tankName: 'Holding Tank Sirup Karamel #1',
          tankType: 'HOLDING_TANK',
          wipId: 'wip_1',
          wipName: 'WIP Sirup Glukosa & Karamel',
          kgPerCarton: 4.8,
          kgDeducted: 240.0,
          remainingLevelKg: 480.0
        }
      ],
      notes: 'Penyelesaian packaging run pagi shift 1'
    }
  ];

  const sampleTankLogs: TankTransferLog[] = [
    {
      id: 'tl_001',
      timestamp: new Date(Date.now() - 3600000 * 4).toISOString(),
      tankId: 'tank_ht_2',
      tankCode: 'HT-02',
      tankName: 'Holding Tank Buffer Adonan #2',
      type: 'WIP_BATCH_INFLOW',
      amountKg: 500.0,
      previousLevelKg: 480.0,
      newLevelKg: 980.0,
      wipId: 'wip_2',
      wipName: 'WIP Adonan Utama Biskuit',
      batchCode: 'PK-WIP-202610-001',
      operatorName: 'Ahmad Fauzi',
      notes: 'Transfer 2 batch adonan dari Mixer MX-01'
    },
    {
      id: 'tl_002',
      timestamp: new Date(Date.now() - 3600000 * 2).toISOString(),
      tankId: 'tank_ht_2',
      tankCode: 'HT-02',
      tankName: 'Holding Tank Buffer Adonan #2',
      type: 'CARTON_DEPLETION',
      amountKg: -360.0,
      previousLevelKg: 980.0,
      newLevelKg: 620.0,
      wipId: 'wip_2',
      wipName: 'WIP Adonan Utama Biskuit',
      skuName: 'Biskuit Choco Delight (Domestik)',
      cartonsCount: 50,
      operatorName: 'Ahmad Fauzi',
      notes: 'Otomatis terpotong untuk 50 karton SKU-DOM-01'
    },
    {
      id: 'tl_003',
      timestamp: new Date(Date.now() - 3600000 * 2).toISOString(),
      tankId: 'tank_ht_1',
      tankCode: 'HT-01',
      tankName: 'Holding Tank Sirup Karamel #1',
      type: 'CARTON_DEPLETION',
      amountKg: -240.0,
      previousLevelKg: 720.0,
      newLevelKg: 480.0,
      wipId: 'wip_1',
      wipName: 'WIP Sirup Glukosa & Karamel',
      skuName: 'Biskuit Choco Delight (Domestik)',
      cartonsCount: 50,
      operatorName: 'Budi Santoso',
      notes: 'Otomatis terpotong untuk 50 karton SKU-DOM-01'
    }
  ];

  return {
    theme: 'midnight',
    isAuthenticated: true,
    currentUserRole: 'OFFLINE_PIN_ADMIN' as UserRole,
    currentSession: {
      role: 'OFFLINE_PIN_ADMIN' as UserRole,
      id: 'admin_root',
      name: 'Administrator MES & BOM',
      email: 'luasdzatzali@gmail.com',
      subtitle: 'Kewenangan Penuh: Master BOM, Mesin, Tangki & User Access'
    },
    registeredOperators: SAMPLE_OPERATORS,
    registeredManagement: SAMPLE_MANAGEMENT,
    adminPin: '12345678',
    adminGoogleEmails: ['luasdzatzali@gmail.com'],
    currentAdminUser: null,
    currentTab: 'dashboard',
    master: {
      materials: SAMPLE_MATERIALS,
      wips: SAMPLE_WIPS,
      skus: SAMPLE_SKUS,
      skuWips: SAMPLE_SKU_WIPS,
      wipMats: SAMPLE_WIP_MATS,
      recipes: SAMPLE_RECIPES,
      machines: SAMPLE_MACHINES,
      tanks: SAMPLE_TANKS,
      productionLines: SAMPLE_PRODUCTION_LINES
    },
    transactions: {
      requests: [
        {
          id: 'req_101',
          requestNumber: 'REQ-202610-001',
          date: '2026-10-23',
          skuId: 'sku_1',
          wipId: 'wip_2',
          materialId: 'mat_1',
          qty: 350.0000,
          batch: 2.0000,
          saldoAwal: 420.5000,
          supplier: 'GDRM',
          status: 'Received',
          notes: 'Batch awal produksi shift 1'
        },
        {
          id: 'req_102',
          requestNumber: 'REQ-202610-002',
          date: '2026-10-24',
          skuId: 'sku_2',
          wipId: 'wip_3',
          materialId: 'mat_4',
          qty: 40.0000,
          batch: 2.0000,
          saldoAwal: 85.0000,
          supplier: 'Formulasi',
          status: 'Pending',
          notes: 'Permintaan flavor cokelat ekspor'
        }
      ],
      receipts: [
        {
          id: 'rec_201',
          receiptNumber: 'RCV-202610-001',
          date: '2026-10-23',
          requestId: 'req_101',
          materialId: 'mat_1',
          requestedQty: 350.0000,
          receivedQty: 350.0000,
          location: 'CK',
          batchLotNumber: 'LOT-TP-9921',
          status: 'Received',
          notes: 'Diterima dalam kondisi zak utuh 14 zak'
        },
        {
          id: 'rec_202',
          receiptNumber: 'RCV-202610-002',
          date: '2026-10-23',
          materialId: 'mat_2',
          requestedQty: 500.0000,
          receivedQty: 500.0000,
          location: 'WINEROTO',
          batchLotNumber: 'LOT-GL-3481',
          status: 'Received',
          notes: 'Gula rafinasi 10 zak'
        },
        {
          id: 'rec_203',
          receiptNumber: 'RCV-202610-003',
          date: '2026-10-24',
          materialId: 'mat_3',
          requestedQty: 400.0000,
          receivedQty: 400.0000,
          location: 'STORAGE_TANK',
          batchLotNumber: 'LOT-LQD-0912',
          status: 'Received',
          notes: 'Pengisian pipa transfer ke Storage Tank liquid'
        },
        {
          id: 'rec_204',
          receiptNumber: 'RCV-202610-004',
          date: '2026-10-24',
          materialId: 'mat_1',
          requestedQty: 2500.0000,
          receivedQty: 2495.0000,
          location: 'CK',
          batchLotNumber: 'LOT-TP-1002',
          status: 'Discrepancy',
          notes: '[Koreksi Zak GDRM -> CK: 100 zak = 2495.00 kg | 50 zak @ 24.80 kg (1240.0 kg - Pallet 1 (Area CK-01)) + 50 zak @ 25.10 kg (1255.0 kg - Pallet 2 (Area CK-02)) (Selisih dari std 2500.0 kg: -5.00 kg)] Kedatangan 2 pallet bubuk terigu premix',
          isZakCorrectionActive: true,
          standardBagWeightKg: 25.0,
          totalBagCount: 100,
          standardTotalKg: 2500.0,
          weightVarianceKg: -5.0,
          zakBreakdown: [
            {
              id: 'zg_sample_pal_1',
              bagCount: 50,
              weightPerBagKg: 24.8,
              subtotalKg: 1240.0,
              notes: 'Pallet 1 (Area CK-01)'
            },
            {
              id: 'zg_sample_pal_2',
              bagCount: 50,
              weightPerBagKg: 25.1,
              subtotalKg: 1255.0,
              notes: 'Pallet 2 (Area CK-02)'
            }
          ]
        }
      ],
      usages: [
        {
          id: 'use_301',
          usageNumber: 'USG-202610-001',
          date: '2026-10-24',
          skuId: 'sku_1',
          wipId: 'wip_2',
          materialId: 'mat_1',
          qty: 175.0000,
          batch: 1.0000,
          usageQty: 175.0000,
          sourceLocation: 'CK',
          operatorName: 'Bambang S.',
          notes: 'Produksi 1 batch adonan biskuit'
        }
      ],
      wipBatches: [],
      cartonProductions: sampleCartonLogs,
      tankLogs: sampleTankLogs,
      changeovers: [
        {
          id: 'co_sample_01',
          machineId: 'mach_1',
          machineCode: 'MX-01',
          machineName: 'Mixer High-Shear Adonan Utama',
          timestamp: new Date(Date.now() - 3600000 * 24).toISOString(),
          fromWipId: 'wip_1',
          fromWipName: 'WIP Sirup Glukosa & Karamel',
          toWipId: 'wip_2',
          toWipName: 'WIP Adonan Utama Biskuit',
          targetTankId: 'tank_ht_2',
          targetTankCode: 'HT-02',
          changeoverType: 'MAJOR_ALLERGEN',
          durationMinutes: 45,
          operatorName: 'Ahmad Fauzi (Shift 1)',
          qcInspectorName: 'Siti Rahayu (QC)',
          checklist: {
            lineClearanceDone: true,
            cleaningSanitationDone: true,
            toolingMouldSwapped: true,
            parameterConfigured: true,
            qcSwabClearanceDone: true
          },
          notes: 'Pembersihan basah & swab alergen susu lolos, bilas air RO 60°C',
          status: 'COMPLETED',
          startedAt: new Date(Date.now() - 3600000 * 25).toISOString(),
          completedAt: new Date(Date.now() - 3600000 * 24).toISOString()
        },
        {
          id: 'co_sample_02',
          machineId: 'mach_2',
          machineCode: 'CK-01',
          machineName: 'Cooker & Vacuum Tank Sirup Glukosa',
          timestamp: new Date(Date.now() - 3600000 * 48).toISOString(),
          fromWipId: undefined,
          fromWipName: 'Startup Line Sirup',
          toWipId: 'wip_1',
          toWipName: 'WIP Sirup Glukosa & Karamel',
          targetTankId: 'tank_ht_1',
          targetTankCode: 'HT-01',
          changeoverType: 'FULL_CIP',
          durationMinutes: 60,
          operatorName: 'Budi Santoso (Shift 1)',
          qcInspectorName: 'Siti Rahayu (QC)',
          checklist: {
            lineClearanceDone: true,
            cleaningSanitationDone: true,
            toolingMouldSwapped: false,
            parameterConfigured: true,
            qcSwabClearanceDone: true
          },
          notes: 'Siklus CIP sirkulasi uap panas 85°C selama 30 menit',
          status: 'COMPLETED',
          startedAt: new Date(Date.now() - 3600000 * 49).toISOString(),
          completedAt: new Date(Date.now() - 3600000 * 48).toISOString()
        },
        {
          id: 'co_sample_03',
          machineId: 'mach_3',
          machineCode: 'ENR-01',
          machineName: 'Enrober Unit Coating Cokelat KITE',
          timestamp: new Date(Date.now() - 3600000 * 12).toISOString(),
          fromWipId: 'wip_2',
          fromWipName: 'WIP Adonan Utama Biskuit',
          toWipId: 'wip_3',
          toWipName: 'WIP Coating Cokelat KITE',
          targetTankId: 'tank_st_1',
          targetTankCode: 'ST-WIP-01',
          changeoverType: 'MINOR',
          durationMinutes: 25,
          operatorName: 'Candra Wijaya (Shift 2)',
          qcInspectorName: 'Doni Pratama (QC)',
          checklist: {
            lineClearanceDone: true,
            cleaningSanitationDone: true,
            toolingMouldSwapped: true,
            parameterConfigured: true,
            qcSwabClearanceDone: true
          },
          notes: 'Pergantian curtain nozzle enrober 600mm & kalibrasi belt speed',
          status: 'COMPLETED',
          startedAt: new Date(Date.now() - 3600000 * 13).toISOString(),
          completedAt: new Date(Date.now() - 3600000 * 12).toISOString()
        }
      ],
      productionStops: [
        {
          id: 'stop_sample_01',
          skuId: 'sku_1',
          skuName: 'Biskuit Choco Delight (Domestik)',
          skuCode: 'SKU-DOM-01',
          shift: 1,
          startedAt: new Date(Date.now() - 3600000 * 5 - 18 * 60000).toISOString(),
          stoppedAt: new Date(Date.now() - 3600000 * 5).toISOString(),
          durationMinutes: 18,
          category: 'EQUIPMENT_FAILURE',
          categoryLabel: 'Kerusakan Mesin / Breakdown',
          lossType: 'DOWNTIME',
          reasonTitle: 'Sensor Suhu / Overheating Motor',
          subReason: 'Sensor thermocouple pada hopper drift +4°C',
          actionTaken: 'Kalibrasi ulang probe sensor dan re-start line',
          operatorName: 'Ahmad Fauzi',
          technicianName: 'Sugiarto (Maintenance)',
          notes: 'Line berhenti sementara 18 menit, tidak ada scrap produk',
          cartonsProducedDuringRun: 45
        },
        {
          id: 'stop_sample_02',
          skuId: 'sku_2',
          skuName: 'Wafer Choco Roll (KITE Ekspor)',
          skuCode: 'SKU-EXP-02',
          shift: 2,
          startedAt: new Date(Date.now() - 3600000 * 24 - 25 * 60000).toISOString(),
          stoppedAt: new Date(Date.now() - 3600000 * 24).toISOString(),
          durationMinutes: 25,
          category: 'SETUP_ADJUSTMENT',
          categoryLabel: 'Penyetelan & Changeover',
          lossType: 'DOWNTIME',
          reasonTitle: 'Changeover Formula / Rasa Produk',
          subReason: 'Pergantian formula wafer cokelat KITE ekspor dan swap nozzle',
          actionTaken: 'Sanitasi nozzle, uji swab alergen, dan trial run 5 karton',
          operatorName: 'Candra Wijaya',
          technicianName: 'Budi Santoso',
          notes: 'Clearance QC disetujui Doni Pratama',
          cartonsProducedDuringRun: 60
        }
      ],
      stockAdjustments: [],
      rejectLogs: []
    },
    weeklyPlannings: [],
    activeWeeklyPlanId: null,
    activeSkuRun: null,
    activeSkuRuns: [],
    tank: {
      level: 750.0,
      maxCapacity: 1000.0,
      temp: 48.5,
      minTempTarget: 45.0,
      maxTempTarget: 55.0,
      isSimulationActive: true
    }
  };
}

export function computeInitialLineStockBalances(materials: Material[]): LineStockBalance[] {
  const balances: LineStockBalance[] = [];
  materials.forEach(m => {
    const code = m.code || m.id;
    const unit = m.weightKg > 0 ? 'kg' : 'pcs';
    const ck = Number(m.initialStockCk ?? 0);
    const wineroto = Number(m.initialStockWineroto ?? 0);
    const tank = Number(m.initialStockTank ?? 0);

    if (ck > 0) {
      balances.push({
        lineId: 'CENTRAL_KITCHEN',
        materialCode: code,
        materialId: m.id,
        onHandQty: ck,
        unit,
        lastUpdated: new Date().toISOString()
      });
    }
    if (wineroto > 0) {
      balances.push({
        lineId: 'line_a',
        materialCode: code,
        materialId: m.id,
        onHandQty: wineroto,
        unit,
        lastUpdated: new Date().toISOString()
      });
    }
    if (tank > 0) {
      balances.push({
        lineId: 'CENTRAL_KITCHEN',
        materialCode: code,
        materialId: m.id,
        onHandQty: tank,
        unit,
        lastUpdated: new Date().toISOString()
      });
    }
  });
  return balances;
}

export function transferStockBetweenLines(
  state: AppState,
  materialCode: string,
  fromLineId: string,
  toLineId: string,
  qty: number,
  operatorName?: string,
  notes?: string
): { success: boolean; error?: string; updatedState: AppState } {
  if (qty <= 0) {
    return { success: false, error: 'Jumlah transfer harus lebih besar dari 0', updatedState: state };
  }
  const balances = state.lineStockBalances ? [...state.lineStockBalances] : computeInitialLineStockBalances(state.master.materials);
  const fromBal = balances.find(b => b.lineId === fromLineId && b.materialCode === materialCode);

  if (!fromBal || fromBal.onHandQty < qty) {
    return { success: false, error: `Stok on-hand tidak mencukupi di line ${fromLineId} (tersedia: ${fromBal?.onHandQty || 0})`, updatedState: state };
  }

  fromBal.onHandQty = Math.max(0, fromBal.onHandQty - qty);
  fromBal.lastUpdated = new Date().toISOString();

  let toBal = balances.find(b => b.lineId === toLineId && b.materialCode === materialCode);
  const mat = state.master.materials.find(m => m.code === materialCode || m.id === materialCode);
  const unit = mat ? (mat.weightKg > 0 ? 'kg' : 'pcs') : 'kg';

  if (toBal) {
    toBal.onHandQty += qty;
    toBal.lastUpdated = new Date().toISOString();
  } else {
    balances.push({
      lineId: toLineId,
      materialCode,
      materialId: mat?.id,
      onHandQty: qty,
      unit,
      lastUpdated: new Date().toISOString()
    });
  }

  const auditLog: AuditLogEntry = {
    id: `audit_tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    workspaceId: state.cloudWorkspaceId || 'main',
    timestamp: new Date().toISOString(),
    userId: operatorName || 'system',
    userName: operatorName || 'System Operator',
    role: state.currentUserRole || 'OPERATOR',
    module: 'STOCK_ADJUSTMENT',
    action: 'UPDATE',
    targetId: materialCode,
    targetLabel: `Transfer ${qty} ${unit} material ${materialCode} dari ${fromLineId} ke ${toLineId}`,
    previousValue: { fromLineId, toLineId, transferredQty: qty },
    newValue: { fromStockRemaining: fromBal.onHandQty },
    reasonNote: notes || 'Transfer antar line / area produksi'
  };

  const updatedState: AppState = {
    ...state,
    lineStockBalances: balances,
    auditLogs: [auditLog, ...(state.auditLogs || [])].slice(0, 300)
  };

  return { success: true, updatedState };
}

export function getCleanBlankState(): AppState {
  return {
    theme: 'midnight',
    isAuthenticated: false,
    currentUserRole: 'OPERATOR',
    currentSession: {
      role: 'OPERATOR',
      id: 'admin_root',
      name: 'Administrator',
      subtitle: 'Super Administrator'
    },
    registeredOperators: [],
    registeredManagement: [],
    adminPin: '12345678',
    adminGoogleEmails: [],
    currentAdminUser: null,
    currentTab: 'admin-portal',
    master: {
      materials: [],
      wips: [],
      skus: [],
      skuWips: [],
      wipMats: [],
      recipes: [],
      machines: [],
      tanks: [],
      productionLines: SAMPLE_PRODUCTION_LINES
    },
    transactions: {
      requests: [],
      receipts: [],
      usages: [],
      wipBatches: [],
      cartonProductions: [],
      tankLogs: [],
      changeovers: [],
      productionStops: [],
      stockAdjustments: [],
      rejectLogs: []
    },
    weeklyPlannings: [],
    activeWeeklyPlanId: null,
    activeSkuRun: null,
    activeSkuRuns: [],
    tank: {
      level: 0,
      maxCapacity: 1000.0,
      temp: 48.0,
      minTempTarget: 45.0,
      maxTempTarget: 55.0,
      isSimulationActive: false
    },
    lineStockBalances: [],
    auditLogs: []
  };
}

export function loadStoredState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.master && parsed.transactions) {
        // Migration safeguard: Ensure machines and tanks exist
        const rawMachines = (parsed.master.machines && parsed.master.machines.length > 0)
          ? parsed.master.machines
          : SAMPLE_MACHINES;

        const rawTanks: WipTank[] = (parsed.master.tanks && parsed.master.tanks.length > 0)
          ? parsed.master.tanks
          : SAMPLE_TANKS;

        const tanks: WipTank[] = rawTanks.map((t: any) => {
          const mIds = Array.isArray(t.assignedMachineIds) && t.assignedMachineIds.length > 0
            ? t.assignedMachineIds
            : t.assignedMachineId ? [t.assignedMachineId] : [];
          return {
            ...t,
            assignedMachineIds: mIds,
            assignedMachineId: mIds[0] || t.assignedMachineId
          };
        });

        // Ensure WIPs have default links, unique code, multi-machine, and multi-tank targetTankIds
        const wips: WIP[] = (parsed.master.wips || []).map((w: any, idx: number) => {
          const mIds = Array.isArray(w.assignedMachineIds) && w.assignedMachineIds.length > 0
            ? w.assignedMachineIds
            : (w.assignedMachineId ? [w.assignedMachineId] : []);

          const tIds = Array.isArray(w.targetTankIds) && w.targetTankIds.length > 0
            ? w.targetTankIds
            : (w.targetTankId ? [w.targetTankId] : []);

          const sampleDef = SAMPLE_WIPS[idx % SAMPLE_WIPS.length];
          const resolvedCode = w.code || sampleDef?.code || `WIP-${String(idx + 1).padStart(3, '0')}`;
          const fallbackMachine = rawMachines[idx % rawMachines.length]?.id;
          const fallbackTank = tanks[idx % tanks.length];

          const finalTankId = w.targetTankId || tIds[0] || fallbackTank?.id;
          const finalTankIds = tIds.length > 0 ? tIds : (finalTankId ? [finalTankId] : []);

          return {
            ...w,
            code: resolvedCode,
            assignedMachineId: w.assignedMachineId || mIds[0] || fallbackMachine,
            assignedMachineIds: mIds.length > 0 ? mIds : (fallbackMachine ? [fallbackMachine] : []),
            targetTankType: w.targetTankType || fallbackTank?.type || 'HOLDING_TANK',
            targetTankId: finalTankId,
            targetTankIds: finalTankIds,
            productionDurationMinutes: w.productionDurationMinutes || sampleDef?.productionDurationMinutes || 30
          };
        });

        // Migrate machines to populate currentWipId and changeoverHistory
        const machines: ProductionMachine[] = rawMachines.map((m: any) => {
          const linkedWip = wips.find(w => (w.assignedMachineIds && w.assignedMachineIds.includes(m.id)) || w.assignedMachineId === m.id);
          return {
            ...m,
            status: m.status || 'OPERATIONAL',
            currentWipId: m.currentWipId || linkedWip?.id,
            currentWipName: m.currentWipName || linkedWip?.name,
            changeoverHistory: Array.isArray(m.changeoverHistory) ? m.changeoverHistory : []
          };
        });

        // Ensure adminGoogleEmails is preserved and includes default super admin
        const rawAdminEmails: string[] = Array.isArray(parsed.adminGoogleEmails)
          ? parsed.adminGoogleEmails
          : ['luasdzatzali@gmail.com'];
        if (!rawAdminEmails.includes('luasdzatzali@gmail.com')) {
          rawAdminEmails.unshift('luasdzatzali@gmail.com');
        }

        const { isAdmin: legacyIsAdmin, ...cleanParsed } = parsed;
        const rawUserRole: UserRole =
          cleanParsed.currentUserRole || (legacyIsAdmin ? 'ADMINISTRATOR' : 'OPERATOR');
        const resolvedRole = resolveEffectiveRole({
          currentUserRole: rawUserRole,
          currentAdminUser: cleanParsed.currentAdminUser || null,
          adminGoogleEmails: rawAdminEmails,
          workspaceAccessConfig: cleanParsed.workspaceAccessConfig,
          cloudOwnerUid: cleanParsed.cloudOwnerUid,
          cloudWorkspaceId: cleanParsed.cloudWorkspaceId
        });
        const currentUserRole: UserRole = resolvedRole.role;
        const currentSession: CurrentUserSession = cleanParsed.currentSession
          ? {
              ...cleanParsed.currentSession,
              role: currentUserRole
            }
          : {
              role: currentUserRole,
              id: resolvedRole.isAdmin ? 'admin_root' : 'opr_1',
              name: resolvedRole.isAdmin ? 'Administrator MES & BOM' : 'Ahmad Fauzi (Operator)',
              subtitle: resolvedRole.isAdmin
                ? 'Kewenangan Penuh: Master BOM, Mesin, Tangki'
                : 'Leader Line 1 - Shift 1'
            };

        // Sanitize and guarantee unique IDs for all transactions and master entities to prevent React duplicate key collisions
        const sanitizeUniqueIds = <T extends { id?: string }>(items: T[] | undefined, prefix: string): T[] => {
          if (!Array.isArray(items)) return [];
          const seen = new Set<string>();
          return items.map((item, idx) => {
            const rawId = item?.id;
            if (!rawId || seen.has(rawId)) {
              const uniqueId = `${rawId || prefix}_${idx}_${Math.random().toString(36).substring(2, 7)}`;
              return { ...item, id: uniqueId };
            }
            seen.add(rawId);
            return item;
          });
        };

        const registeredOperators: RegisteredOperator[] = sanitizeUniqueIds(
          Array.isArray(parsed.registeredOperators) && parsed.registeredOperators.length > 0
            ? parsed.registeredOperators
            : SAMPLE_OPERATORS,
          'op'
        );

        const registeredManagement: RegisteredManagement[] = sanitizeUniqueIds(
          Array.isArray(parsed.registeredManagement) && parsed.registeredManagement.length > 0
            ? parsed.registeredManagement
            : SAMPLE_MANAGEMENT,
          'mgt'
        );

        const rawRecipes: WipRecipe[] = (parsed.master?.recipes && Array.isArray(parsed.master.recipes) && parsed.master.recipes.length > 0)
          ? parsed.master.recipes
          : SAMPLE_RECIPES;

        const rawCartonProductions: CartonProductionLog[] = sanitizeUniqueIds(
          parsed.transactions?.cartonProductions || [],
          'cp'
        );
        const compactedCartonProductions =
          rawCartonProductions.length > 120
            ? coalesceCartonProductionLogs(rawCartonProductions)
            : rawCartonProductions;

        const rawTankLogs: TankTransferLog[] = sanitizeUniqueIds(parsed.transactions?.tankLogs || [], 'tl');
        const trimmedTankLogs = rawTankLogs.slice(0, 200);

        const rawActiveRuns = Array.isArray(parsed.activeSkuRuns)
          ? parsed.activeSkuRuns
          : parsed.activeSkuRun
          ? [parsed.activeSkuRun]
          : [];
        const compactedActiveRuns = compactActiveRuns(rawActiveRuns, 80);

        const loadedState: AppState = {
          ...DEFAULT_STATE,
          ...cleanParsed,
          theme: (cleanParsed.theme === 'daylight' || cleanParsed.theme === 'light') ? 'daylight' : 'midnight',
          isAuthenticated: typeof cleanParsed.isAuthenticated === 'boolean' ? cleanParsed.isAuthenticated : false,
          currentUserRole,
          currentSession,
          registeredOperators,
          registeredManagement,
          adminGoogleEmails: rawAdminEmails,
          currentAdminUser: resolvedRole.isCloudAdmin ? (cleanParsed.currentAdminUser || null) : null,
          master: {
            ...DEFAULT_STATE.master,
            ...parsed.master,
            materials: sanitizeUniqueIds(
              (parsed.master?.materials || DEFAULT_STATE.master.materials).map((m: any) => {
                const sample = SAMPLE_MATERIALS.find(sm => sm.id === m.id || sm.name === m.name);
                return {
                  ...m,
                  initialStockCk: typeof m.initialStockCk === 'number' ? m.initialStockCk : (sample?.initialStockCk ?? 0),
                  initialStockWineroto: typeof m.initialStockWineroto === 'number' ? m.initialStockWineroto : (sample?.initialStockWineroto ?? 0),
                  initialStockTank: typeof m.initialStockTank === 'number' ? m.initialStockTank : (sample?.initialStockTank ?? 0)
                };
              }),
              'mat'
            ),
            wips: sanitizeUniqueIds(wips.length > 0 ? wips : SAMPLE_WIPS, 'wip'),
            skus: sanitizeUniqueIds(parsed.master?.skus || DEFAULT_STATE.master.skus, 'sku'),
            skuWips: sanitizeUniqueIds(parsed.master?.skuWips || DEFAULT_STATE.master.skuWips, 'sw'),
            wipMats: sanitizeUniqueIds(parsed.master?.wipMats || DEFAULT_STATE.master.wipMats, 'wm'),
            recipes: sanitizeUniqueIds(rawRecipes, 'rcp'),
            machines: sanitizeUniqueIds(machines, 'mach'),
            tanks: sanitizeUniqueIds(tanks, 'tank'),
            productionLines: sanitizeUniqueIds(
              Array.isArray(parsed.master?.productionLines) && parsed.master.productionLines.length > 0
                ? parsed.master.productionLines
                : SAMPLE_PRODUCTION_LINES,
              'line'
            )
          },
          transactions: {
            ...DEFAULT_STATE.transactions,
            ...parsed.transactions,
            requests: sanitizeUniqueIds(parsed.transactions?.requests, 'req'),
            receipts: sanitizeUniqueIds(parsed.transactions?.receipts, 'rec'),
            usages: sanitizeUniqueIds(parsed.transactions?.usages, 'use'),
            wipBatches: sanitizeUniqueIds(parsed.transactions?.wipBatches || [], 'wpb'),
            cartonProductions: compactedCartonProductions,
            tankLogs: trimmedTankLogs,
            changeovers: sanitizeUniqueIds(parsed.transactions?.changeovers || [], 'co'),
            productionStops: sanitizeUniqueIds(parsed.transactions?.productionStops || [], 'stop'),
            stockAdjustments: sanitizeUniqueIds(parsed.transactions?.stockAdjustments || [], 'adj'),
            rejectLogs: sanitizeUniqueIds(parsed.transactions?.rejectLogs || [], 'rej')
          },
          weeklyPlannings: Array.isArray(parsed.weeklyPlannings) ? parsed.weeklyPlannings : [],
          activeWeeklyPlanId: parsed.activeWeeklyPlanId ?? null,
          activeSkuRun:
            parsed.activeSkuRun ||
            compactedActiveRuns.find((r: any) => r && r.isRunning) ||
            null,
          activeSkuRuns: compactedActiveRuns,
          tank: {
            ...DEFAULT_STATE.tank,
            ...parsed.tank
          },
          lineStockBalances: Array.isArray(parsed.lineStockBalances) && parsed.lineStockBalances.length > 0
            ? parsed.lineStockBalances
            : computeInitialLineStockBalances(parsed.master?.materials || SAMPLE_MATERIALS),
          auditLogs: Array.isArray(cleanParsed.auditLogs)
            ? cleanParsed.auditLogs.slice(0, 300)
            : []
        };

        loadedState.master.bomRoutings = migrateLegacyMasterToBomRoutings(loadedState.master);

        const { state: prunedState, prunedCount } = pruneOldLocalTransactions(
          loadedState,
          LOCAL_LOG_RETENTION_DAYS
        );
        if (prunedCount > 0) {
          console.info(
            `[ProdTrack Storage] Auto-pruned ${prunedCount} local transaction log(s) older than ${LOCAL_LOG_RETENTION_DAYS} days.`
          );
          saveStateToStorage(prunedState);
        }
        return prunedState;
      }
    }
  } catch (err) {
    console.error('Failed to load state from localStorage:', err);
  }
  return { ...getCleanBlankState(), isAuthenticated: false };
}

function cleanupLegacyStorageKeys(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('prodtrack_state_') && k !== STORAGE_KEY) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
  } catch {
    // ignore storage access errors
  }
}

function compactActiveRuns<T extends { isRunning?: boolean }>(
  runs: T[] | undefined,
  maxArchived: number
): T[] {
  if (!Array.isArray(runs)) return [];
  const running: T[] = [];
  const archived: T[] = [];
  for (const r of runs) {
    if (!r) continue;
    if (r.isRunning) {
      running.push(r);
    } else if (archived.length < maxArchived) {
      archived.push(r);
    }
  }
  return [...running, ...archived];
}

export const LOCAL_LOG_RETENTION_DAYS = 30;

export function parseLocalLogTimestampMs(raw?: string | null): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const ms = Date.parse(`${trimmed}T00:00:00.000Z`);
    return Number.isFinite(ms) ? ms : null;
  }

  const directMs = Date.parse(trimmed);
  if (Number.isFinite(directMs)) {
    return directMs;
  }

  const datePrefixMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (datePrefixMatch) {
    const ms = Date.parse(`${datePrefixMatch[1]}T00:00:00.000Z`);
    return Number.isFinite(ms) ? ms : null;
  }

  return null;
}

/**
 * Menghapus log transaksi lokal yang berusia lebih dari 30 hari saat aplikasi dimuat
 * sambil tetap mempertahankan transaksi aktif/berjalan (running runs, batch aktif/dijeda, request pending).
 */
export function pruneOldLocalTransactions(
  state: AppState,
  maxAgeDays = LOCAL_LOG_RETENTION_DAYS,
  nowMs = Date.now()
): { state: AppState; prunedCount: number } {
  const cutoffMs = nowMs - Math.max(1, maxAgeDays) * 24 * 60 * 60 * 1000;
  const isFresh = (rawDate?: string | null): boolean => {
    const parsedMs = parseLocalLogTimestampMs(rawDate);
    if (parsedMs === null) return true;
    return parsedMs >= cutoffMs;
  };

  let prunedCount = 0;
  const filterList = <T,>(
    items: T[] | undefined,
    getDate: (item: T) => string | undefined,
    alwaysKeep?: (item: T) => boolean
  ): T[] => {
    if (!Array.isArray(items) || items.length === 0) return items || [];
    return items.filter(item => {
      if (!item) return false;
      if (alwaysKeep?.(item)) return true;
      const keep = isFresh(getDate(item));
      if (!keep) prunedCount += 1;
      return keep;
    });
  };

  const tx = state.transactions || DEFAULT_STATE.transactions;
  const nextTransactions: AppState['transactions'] = {
    ...tx,
    requests: filterList(
      tx.requests,
      r => r.date,
      r => r.status === 'Pending'
    ),
    receipts: filterList(tx.receipts, r => r.date),
    usages: filterList(tx.usages, u => u.date),
    wipBatches: filterList(
      tx.wipBatches,
      b => b.completedAt || b.startedAt,
      b => b.status === 'SEDANG_PRODUKSI' || b.status === 'DIJEDA'
    ),
    cartonProductions: filterList(tx.cartonProductions, c => c.timestamp),
    tankLogs: filterList(tx.tankLogs, tl => tl.timestamp),
    changeovers: filterList(
      tx.changeovers,
      co => co.timestamp || co.completedAt || co.startedAt,
      co => co.status === 'IN_PROGRESS'
    ),
    productionStops: filterList(tx.productionStops, st => st.stoppedAt || st.startedAt),
    stockAdjustments: filterList(tx.stockAdjustments, adj => adj.timestamp || adj.date),
    rejectLogs: filterList(tx.rejectLogs, rej => rej.timestamp || rej.date)
  };

  const nextActiveRuns = filterList(
    state.activeSkuRuns,
    r => r.completedAt || r.startedAt,
    r => Boolean(r.isRunning)
  );

  const nextSecurityLogs = filterList(state.securityLogs, log => log.timestamp);

  if (prunedCount === 0) {
    return { state, prunedCount: 0 };
  }

  return {
    state: {
      ...state,
      activeSkuRuns: nextActiveRuns,
      transactions: nextTransactions,
      ...(Array.isArray(state.securityLogs) ? { securityLogs: nextSecurityLogs } : {})
    },
    prunedCount
  };
}

/**
 * Menggabungkan log produksi karton pada tanggal, shift, line, dan SKU yang sama
 * agar ukuran penyimpanan tetap ringan tanpa mengurangi total output maupun deduksi tangki.
 */
export function coalesceCartonProductionLogs(
  logs: CartonProductionLog[]
): CartonProductionLog[] {
  if (!Array.isArray(logs) || logs.length <= 1) return logs || [];
  const map = new Map<string, CartonProductionLog>();

  for (const cp of logs) {
    if (!cp) continue;
    const dateKey = (cp.timestamp || '').slice(0, 10);
    const shiftKey = cp.shift || 1;
    const lineKey = cp.lineId || '';
    const key = `${dateKey}__S${shiftKey}__${lineKey}__${cp.skuId}`;
    const existing = map.get(key);

    if (!existing) {
      map.set(key, {
        ...cp,
        tankDeductions: (cp.tankDeductions || []).map(d => ({ ...d }))
      });
      continue;
    }

    const mergedDeductions = [...(existing.tankDeductions || [])];
    for (const d of cp.tankDeductions || []) {
      const idx = mergedDeductions.findIndex(
        m => m.tankId === d.tankId && m.wipId === d.wipId
      );
      if (idx >= 0) {
        const isIncomingNewer = (cp.timestamp || '') >= (existing.timestamp || '');
        mergedDeductions[idx] = {
          ...mergedDeductions[idx],
          kgDeducted: parseFloat((mergedDeductions[idx].kgDeducted + (d.kgDeducted || 0)).toFixed(4)),
          remainingLevelKg: isIncomingNewer
            ? d.remainingLevelKg
            : mergedDeductions[idx].remainingLevelKg
        };
      } else {
        mergedDeductions.push({ ...d });
      }
    }

    const isIncomingNewer = (cp.timestamp || '') >= (existing.timestamp || '');
    existing.cartonsProduced += cp.cartonsProduced || 0;
    existing.tankDeductions = mergedDeductions;
    if (isIncomingNewer) {
      existing.timestamp = cp.timestamp;
      if (cp.operatorName) existing.operatorName = cp.operatorName;
      if (cp.notes) existing.notes = cp.notes;
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    (b.timestamp || '').localeCompare(a.timestamp || '')
  );
}

function compactStateForStorage(state: AppState, level: 0 | 1 | 2): AppState {
  const cartonLogs = state.transactions.cartonProductions || [];
  const tankLogs = state.transactions.tankLogs || [];
  const runs = state.activeSkuRuns || [];

  if (level === 0) {
    const needsCartonCompaction = cartonLogs.length > 120;
    const needsTankTrim = tankLogs.length > 200;
    const needsRunsTrim = runs.length > 90;
    const needsAuditTrim = Array.isArray(state.auditLogs) && state.auditLogs.length > 250;
    if (!needsCartonCompaction && !needsTankTrim && !needsRunsTrim && !needsAuditTrim) {
      return state;
    }
    return {
      ...state,
      activeSkuRuns: compactActiveRuns(runs, 80),
      ...(needsAuditTrim ? { auditLogs: state.auditLogs!.slice(0, 250) } : {}),
      transactions: {
        ...state.transactions,
        cartonProductions: needsCartonCompaction
          ? coalesceCartonProductionLogs(cartonLogs)
          : cartonLogs,
        tankLogs: needsTankTrim ? tankLogs.slice(0, 200) : tankLogs
      }
    };
  }

  if (level === 1) {
    return {
      ...state,
      activeSkuRuns: compactActiveRuns(runs, 20),
      ...(Array.isArray(state.auditLogs) ? { auditLogs: state.auditLogs.slice(0, 150) } : {}),
      transactions: {
        ...state.transactions,
        cartonProductions: coalesceCartonProductionLogs(cartonLogs).slice(0, 300),
        tankLogs: tankLogs.slice(0, 40),
        changeovers: (state.transactions.changeovers || []).slice(0, 100),
        productionStops: (state.transactions.productionStops || []).slice(0, 150),
        stockAdjustments: (state.transactions.stockAdjustments || []).slice(0, 100),
        rejectLogs: (state.transactions.rejectLogs || []).slice(0, 150)
      }
    };
  }

  // Level 2: emergency quota recovery keeping master, active runs, and recent core transactions
  const cutoffDate = new Date(Date.now() - 45 * 86400000).toISOString().slice(0, 10);
  const activeOrRecentBatches = (state.transactions.wipBatches || []).filter(
    (b, idx) => b.status === 'SEDANG_PRODUKSI' || b.status === 'DIJEDA' || idx < 80
  );
  return {
    ...state,
    activeSkuRuns: compactActiveRuns(runs, 5),
    ...(Array.isArray(state.auditLogs) ? { auditLogs: state.auditLogs.slice(0, 50) } : {}),
    transactions: {
      ...state.transactions,
      cartonProductions: coalesceCartonProductionLogs(cartonLogs)
        .filter(c => (c.timestamp || '').slice(0, 10) >= cutoffDate)
        .slice(0, 120),
      tankLogs: [],
      wipBatches: activeOrRecentBatches,
      changeovers: [],
      productionStops: (state.transactions.productionStops || []).slice(0, 50),
      stockAdjustments: [],
      rejectLogs: (state.transactions.rejectLogs || []).slice(0, 50)
    }
  };
}

let legacyCleanedUp = false;

export function saveStateToStorage(state: AppState): void {
  if (!legacyCleanedUp) {
    cleanupLegacyStorageKeys();
    legacyCleanedUp = true;
  }

  const levels: Array<0 | 1 | 2> = [0, 1, 2];
  for (const level of levels) {
    try {
      const candidate = compactStateForStorage(state, level);
      const serialized = JSON.stringify(candidate);
      if (level === 0 && serialized.length > 2_500_000) {
        // Proactively skip writing near-limit payload and compact to level 1
        continue;
      }
      localStorage.setItem(STORAGE_KEY, serialized);
      return;
    } catch (err) {
      cleanupLegacyStorageKeys();
      if (level === 2) {
        console.error('Failed to save state to localStorage after compaction:', err);
      }
    }
  }
}

export interface MaterialStockBalance {
  materialId: string;
  materialName: string;
  materialCode?: string;
  type: string;
  source: string;
  packaging: string;
  standardWeightKg: number;
  initialStockCk: number;
  initialStockWineroto: number;
  initialStockTank: number;
  initialStockTotal: number;
  stockCk: number;
  stockWineroto: number;
  stockTank: number;
  totalActual: number;
  minAlert: number;
  isLowStock: boolean;
}

export function calculateStockBalances(state: AppState): Record<string, MaterialStockBalance> {
  const stockMap: Record<string, MaterialStockBalance> = {};

  // Initialize from master materials with initial stock (Saldo Awal)
  state.master.materials.forEach(m => {
    const initCk = Number(m.initialStockCk ?? 0);
    const initWineroto = Number(m.initialStockWineroto ?? 0);
    const initTank = Number(m.initialStockTank ?? 0);
    const initTotal = initCk + initWineroto + initTank;

    stockMap[m.id] = {
      materialId: m.id,
      materialName: m.name,
      materialCode: m.code || `MAT-${m.id.slice(-4)}`,
      type: m.type,
      source: m.source,
      packaging: m.packaging,
      standardWeightKg: m.weightKg,
      initialStockCk: initCk,
      initialStockWineroto: initWineroto,
      initialStockTank: initTank,
      initialStockTotal: initTotal,
      stockCk: initCk,
      stockWineroto: initWineroto,
      stockTank: initTank,
      totalActual: initTotal,
      minAlert: m.minStockAlert || 50,
      isLowStock: false
    };
  });

  // Add receipts
  state.transactions.receipts.forEach(r => {
    if (r.status === 'Received' || r.status === 'Discrepancy') {
      const target = stockMap[r.materialId];
      if (target) {
        if (r.location === 'CK') target.stockCk += r.receivedQty;
        else if (r.location === 'WINEROTO') target.stockWineroto += r.receivedQty;
        else if (r.location === 'STORAGE_TANK') target.stockTank += r.receivedQty;
        target.totalActual += r.receivedQty;
      }
    }
  });

  // Subtract usages
  state.transactions.usages.forEach(u => {
    const target = stockMap[u.materialId];
    if (target) {
      let rem = u.usageQty;
      if (u.sourceLocation === 'STORAGE_TANK') {
        target.stockTank = Math.max(0, target.stockTank - rem);
      } else if (u.sourceLocation === 'CK') {
        if (target.stockCk >= rem) {
          target.stockCk -= rem;
        } else {
          rem -= target.stockCk;
          target.stockCk = 0;
          target.stockWineroto = Math.max(0, target.stockWineroto - rem);
        }
      } else if (u.sourceLocation === 'WINEROTO') {
        if (target.stockWineroto >= rem) {
          target.stockWineroto -= rem;
        } else {
          rem -= target.stockWineroto;
          target.stockWineroto = 0;
          target.stockCk = Math.max(0, target.stockCk - rem);
        }
      } else {
        // Fallback deduction
        if (target.stockCk >= rem) {
          target.stockCk -= rem;
        } else {
          rem -= target.stockCk;
          target.stockCk = 0;
          target.stockWineroto = Math.max(0, target.stockWineroto - rem);
        }
      }
      target.totalActual = target.stockCk + target.stockWineroto + target.stockTank;
    }
  });

  // Subtract material rejects (automatically reflected in Stock Opname & low stock alerts)
  (state.transactions.rejectLogs || []).forEach(rej => {
    const target = stockMap[rej.materialId];
    if (target && rej.rejectQtyKg > 0) {
      let rem = rej.rejectQtyKg;
      if (rej.sourceLocation === 'STORAGE_TANK') {
        target.stockTank = Math.max(0, target.stockTank - rem);
      } else if (rej.sourceLocation === 'CK') {
        if (target.stockCk >= rem) {
          target.stockCk -= rem;
        } else {
          rem -= target.stockCk;
          target.stockCk = 0;
          target.stockWineroto = Math.max(0, target.stockWineroto - rem);
        }
      } else if (rej.sourceLocation === 'WINEROTO') {
        if (target.stockWineroto >= rem) {
          target.stockWineroto -= rem;
        } else {
          rem -= target.stockWineroto;
          target.stockWineroto = 0;
          target.stockCk = Math.max(0, target.stockCk - rem);
        }
      } else {
        if (target.stockCk >= rem) {
          target.stockCk -= rem;
        } else {
          rem -= target.stockCk;
          target.stockCk = 0;
          target.stockWineroto = Math.max(0, target.stockWineroto - rem);
        }
      }
      target.totalActual = target.stockCk + target.stockWineroto + target.stockTank;
    }
  });

  // Evaluate low stock
  Object.values(stockMap).forEach(item => {
    item.isLowStock = item.totalActual < item.minAlert;
  });

  return stockMap;
}

/**
 * Mengambil daftar kelompok / pallet penyimpanan untuk material tertentu di lokasi (default: CK).
 * Diurutkan berdasarkan FIFO (First In First Out) sesuai tanggal kedatangan / receipt terlama.
 * Tiap pallet mengunci bobot per zak (weightPerBagKg) dari hasil penimbangan saat penerimaan.
 */
export function getMaterialPalletInventory(
  state: AppState,
  materialId: string,
  location: StorageLocation = 'CK'
): PalletInventoryLot[] {
  const targetMaterial = state.master.materials.find(m => m.id === materialId);
  const matName = targetMaterial?.name || 'Material';
  const matCode = targetMaterial?.code || '';

  // 1. Kumpulkan pemakaian yang sudah tercatat per palletId
  const usedBagsMap: Record<string, number> = {};
  let unallocatedUsedKg = 0;

  (state.transactions.usages || []).forEach(u => {
    if (u.materialId === materialId && (!location || u.sourceLocation === location)) {
      if (u.palletAllocations && u.palletAllocations.length > 0) {
        u.palletAllocations.forEach(alloc => {
          usedBagsMap[alloc.palletId] = (usedBagsMap[alloc.palletId] || 0) + (alloc.bagsUsed || 0);
        });
      } else {
        // Pemakaian legacy atau manual tanpa alokasi pallet
        unallocatedUsedKg += u.usageQty;
      }
    }
  });

  // 2. Ambil seluruh tanda terima (receipts) untuk material ini, urutkan FIFO (terlama dahulu)
  const candidateReceipts = (state.transactions.receipts || [])
    .filter(r => r.materialId === materialId && (r.status === 'Received' || r.status === 'Discrepancy') && (!location || r.location === location))
    .slice()
    .sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return a.id.localeCompare(b.id);
    });

  const availableLots: PalletInventoryLot[] = [];

  candidateReceipts.forEach(r => {
    if (r.zakBreakdown && r.zakBreakdown.length > 0) {
      r.zakBreakdown.forEach((group, gIdx) => {
        const palletId = group.id || `${r.id}_pal_${gIdx}`;
        const initialBags = group.bagCount;
        const weightPerBagKg = group.weightPerBagKg > 0 ? group.weightPerBagKg : (group.subtotalKg / (group.bagCount || 1));
        const initialKg = group.subtotalKg || (initialBags * weightPerBagKg);
        const usedBagsDirect = usedBagsMap[palletId] || 0;

        let remainingBags = Math.max(0, initialBags - usedBagsDirect);

        // Potong pemakaian legacy secara FIFO jika ada
        if (unallocatedUsedKg > 0 && remainingBags > 0) {
          const bagsCanCover = Math.min(remainingBags, Math.floor(unallocatedUsedKg / weightPerBagKg));
          remainingBags -= bagsCanCover;
          unallocatedUsedKg = Math.max(0, unallocatedUsedKg - (bagsCanCover * weightPerBagKg));
        }

        const remainingKg = remainingBags * weightPerBagKg;

        availableLots.push({
          palletId,
          receiptId: r.id,
          receiptNumber: r.receiptNumber,
          date: r.date,
          materialId,
          materialName: matName,
          materialCode: matCode,
          palletLabel: group.notes || `Pallet #${gIdx + 1}`,
          initialBags,
          usedBags: initialBags - remainingBags,
          remainingBags,
          weightPerBagKg: parseFloat(weightPerBagKg.toFixed(4)),
          initialKg: parseFloat(initialKg.toFixed(4)),
          remainingKg: parseFloat(remainingKg.toFixed(4)),
          location: r.location,
          lineId: (r as any).lineId || r.targetLineId,
          lineName: (r as any).lineName,
          binCode: (r as any).binCode,
          batchLotNumber: r.batchLotNumber
        });
      });
    } else {
      // Tanda terima reguler (tanpa rincian grup multi-pallet)
      const stdBagWeight = r.standardBagWeightKg || targetMaterial?.weightKg || 25;
      const initialBags = r.totalBagCount || Math.max(1, Math.round(r.receivedQty / stdBagWeight));
      const weightPerBagKg = initialBags > 0 ? (r.receivedQty / initialBags) : stdBagWeight;
      const usedBagsDirect = usedBagsMap[r.id] || 0;
      let remainingBags = Math.max(0, initialBags - usedBagsDirect);

      if (unallocatedUsedKg > 0 && remainingBags > 0) {
        const bagsCanCover = Math.min(remainingBags, Math.floor(unallocatedUsedKg / weightPerBagKg));
        remainingBags -= bagsCanCover;
        unallocatedUsedKg = Math.max(0, unallocatedUsedKg - (bagsCanCover * weightPerBagKg));
      }

      const remainingKg = remainingBags * weightPerBagKg;

      availableLots.push({
        palletId: r.id,
        receiptId: r.id,
        receiptNumber: r.receiptNumber,
        date: r.date,
        materialId,
        materialName: matName,
        materialCode: matCode,
        palletLabel: r.batchLotNumber ? `Lot ${r.batchLotNumber}` : `Penerimaan ${r.receiptNumber}`,
        initialBags,
        usedBags: initialBags - remainingBags,
        remainingBags,
        weightPerBagKg: parseFloat(weightPerBagKg.toFixed(4)),
        initialKg: parseFloat(r.receivedQty.toFixed(4)),
        remainingKg: parseFloat(remainingKg.toFixed(4)),
        location: r.location,
        lineId: (r as any).lineId || r.targetLineId,
        lineName: (r as any).lineName,
        binCode: (r as any).binCode,
        batchLotNumber: r.batchLotNumber
      });
    }
  });

  return availableLots;
}

export interface FifoAllocationResult {
  allocations: PalletAllocation[];
  totalAllocatedKg: number;
  totalBagsUsed: number;
  requiredKg: number;
  isFullyAllocated: boolean;
  varianceFromTargetKg: number;
}

/**
 * Menghitung alokasi zak & bobot aktual sesuai FIFO dari kelompok / pallet yang tersedia.
 * Aturan Ketat Kemasan FIFO:
 * Penentuan material sesuai takaran resep, namun disesuaikan dengan berat kemasan aktual pada data FIFO.
 * Jika pada FIFO 1 berat kemasan terigu adalah 24.9 kg sementara resep meminta 25 kg (1 kemasan),
 * JANGAN tambah terigu dari kemasan selanjutnya! Biarkan takaran resep yang diinput & dikonsumsi
 * persis sesuai berat material per kemasan pada FIFO yang sedang digunakan (misal 1 zak = 24.90 kg).
 */
export function calculateFifoPalletAllocation(
  availableLots: PalletInventoryLot[],
  requiredKg: number
): FifoAllocationResult {
  // Hanya ambil lot dengan sisa unit zak > 0, urut FIFO (terlama di depan)
  const activeLots = availableLots.filter(l => l.remainingBags > 0);
  const allocations: PalletAllocation[] = [];
  let totalAllocatedKg = 0;
  let totalBagsUsed = 0;

  if (activeLots.length === 0 || requiredKg <= 0) {
    return {
      allocations: [],
      totalAllocatedKg: 0,
      totalBagsUsed: 0,
      requiredKg,
      isFullyAllocated: false,
      varianceFromTargetKg: -requiredKg
    };
  }

  // Tentukan bobot acuan 1 kemasan (nominal) dari lot FIFO terdepan
  const firstLotWeight = activeLots[0].weightPerBagKg > 0 ? activeLots[0].weightPerBagKg : 25;
  // Hitung berapa kemasan utuh yang ditargetkan resep (misal: 25 kg -> 1 zak, 50 kg -> 2 zak, dst)
  const targetBagsNeeded = Math.max(1, Math.round(requiredKg / firstLotWeight));

  let bagsStillNeeded = targetBagsNeeded;

  for (const lot of activeLots) {
    if (bagsStillNeeded <= 0) break;

    const bagsToTake = Math.min(lot.remainingBags, bagsStillNeeded);
    if (bagsToTake > 0) {
      const subtotalKg = parseFloat((bagsToTake * lot.weightPerBagKg).toFixed(4));
      allocations.push({
        palletId: lot.palletId,
        receiptId: lot.receiptId,
        receiptNumber: lot.receiptNumber,
        palletLabel: lot.palletLabel,
        date: lot.date,
        bagsUsed: bagsToTake,
        weightPerBagKg: lot.weightPerBagKg,
        subtotalKg,
        location: lot.location
      });

      totalAllocatedKg += subtotalKg;
      totalBagsUsed += bagsToTake;
      bagsStillNeeded -= bagsToTake;
    }
  }

  const isFullyAllocated = totalBagsUsed >= targetBagsNeeded;
  return {
    allocations,
    totalAllocatedKg: parseFloat(totalAllocatedKg.toFixed(4)),
    totalBagsUsed,
    requiredKg,
    isFullyAllocated,
    varianceFromTargetKg: parseFloat((totalAllocatedKg - requiredKg).toFixed(4))
  };
}

