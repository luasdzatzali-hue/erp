import React, { useState, useEffect, useMemo } from 'react';
import {
  FilePlus,
  Send,
  FileText,
  AlertTriangle,
  ArrowRight,
  Search,
  CheckCircle,
  Clock,
  Sparkles,
  Info,
  Package,
  Layers,
  Calculator,
  TrendingUp,
  ShoppingCart,
  Trash2,
  CheckCircle2,
  ShieldCheck,
  CheckSquare,
  Square,
  X,
  Plus,
  Printer,
  Edit2,
  AlertCircle,
  RotateCcw,
  BookOpen,
  Zap,
  Scale,
  Lock,
  ArrowLeft,
  CalendarRange,
  Download,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import {
  AppState,
  MaterialRequest,
  MaterialSource,
  RequestCartItem,
  WipRecipeItem
} from '../../types';
import { calculateStockBalances } from '../../utils/storage';
import { isSkuActiveForFloor } from '../../utils/roleAccess';
import { RequestSlipPdfModal } from '../RequestSlipPdfModal';
import { getActiveWeeklyPlan } from '../../utils/weeklyPlanComparison';
import {
  generateSeparateSupplierSlipsPdf,
  groupCartItemsBySupplierAndWip,
  REQUEST_SLIP_ROWS_PER_PAGE,
  RequestSlipDeepLinkData
} from '../../utils/requestSlipPdf';
import {
  ceilSafe,
  computeRoundedMaterialOrder,
  detectMaterialPackageConfig,
  formatKgCompact,
  getRoundingAppliedInfo,
  hasDecimalPart
} from '../../utils/orderRounding';
import { resolveEffectiveRole } from '../../utils/roleAccess';
import {
  getSelectableProductionLines,
  resolveProductionLineForItem
} from '../../utils/lineResolver';

interface PermintaanViewProps {
  state: AppState;
  onCreateRequest: (req: Omit<MaterialRequest, 'id' | 'requestNumber' | 'date' | 'status'>) => void;
  onCreateMultipleRequests?: (reqs: Array<Omit<MaterialRequest, 'id' | 'requestNumber' | 'date' | 'status'>>) => void;
  onJumpToReceive: (req: MaterialRequest) => void;
  onSwitchTab: (tab: AppState['currentTab']) => void;
  onOpenStockAdjustment?: (materialId?: string) => void;
  deepLinkSlip?: RequestSlipDeepLinkData | null;
  onClearDeepLinkSlip?: () => void;
  showToast: (msg: string, isError?: boolean) => void;
}

export const PermintaanView: React.FC<PermintaanViewProps> = ({
  state,
  onCreateRequest,
  onCreateMultipleRequests,
  onJumpToReceive,
  onSwitchTab,
  onOpenStockAdjustment,
  deepLinkSlip,
  onClearDeepLinkSlip,
  showToast
}) => {
  const [selectedSkuId, setSelectedSkuId] = useState('');
  const [selectedWipId, setSelectedWipId] = useState('');
  const [selectedLineId, setSelectedLineId] = useState('');
  const [selectedMatId, setSelectedMatId] = useState('');
  const [batchCount, setBatchCount] = useState<number>(1);
  const [roundDecimalBatch, setRoundDecimalBatch] = useState<boolean>(true);
  const [allowancePercent, setAllowancePercent] = useState<number>(0);
  const [supplier, setSupplier] = useState<MaterialSource>('GDRM');
  const [gdrmBagSize, setGdrmBagSize] = useState<number>(25); // 15, 20, 25, 50 kg or custom
  const [packagingRoundingEnabled, setPackagingRoundingEnabled] = useState<boolean>(false);
  const [isCustomPackSize, setIsCustomPackSize] = useState<boolean>(false);
  const [customPackSizeInput, setCustomPackSizeInput] = useState<string>('');
  const [totalQty, setTotalQty] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [searchHistory, setSearchHistory] = useState('');

  const [selectedRecipeId, setSelectedRecipeId] = useState('');
  const [isRequestFormOpen, setIsRequestFormOpen] = useState(true);

  // Keranjang Permintaan Material (Request Basket / Crosscheck Cart) State
  const [cartItems, setCartItems] = useState<RequestCartItem[]>(() => {
    try {
      const saved = localStorage.getItem('prodtrack_request_cart_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Crosscheck & Konfirmasi Modal State
  const [isCrosscheckModalOpen, setIsCrosscheckModalOpen] = useState(false);
  const [isCrosscheckVerified, setIsCrosscheckVerified] = useState(false);
  const [isSlipPdfModalOpen, setIsSlipPdfModalOpen] = useState(false);
  const [slipModalGroupKey, setSlipModalGroupKey] = useState<string | undefined>(undefined);
  const [slipModalSupplier, setSlipModalSupplier] = useState<string | undefined>(undefined);
  const [slipModalCustomItems, setSlipModalCustomItems] = useState<RequestCartItem[] | null>(null);
  const [slipModalRequestNumbers, setSlipModalRequestNumbers] = useState<string[] | undefined>(
    undefined
  );
  const [activeQrDetailData, setActiveQrDetailData] = useState<RequestSlipDeepLinkData | null>(
    null
  );
  const [isBatchPrintingPdf, setIsBatchPrintingPdf] = useState(false);

  useEffect(() => {
    if (deepLinkSlip) {
      setActiveQrDetailData(deepLinkSlip);
    }
  }, [deepLinkSlip]);

  // Sync cart to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('prodtrack_request_cart_v1', JSON.stringify(cartItems));
    } catch {
      // ignore
    }
  }, [cartItems]);

  const stockBalances = calculateStockBalances(state);

  // If no BOM or Master Data
  const hasMasterData = state.master.materials.length > 0 && state.master.wips.length > 0 && state.master.skus.length > 0;

  // Filter available WIPs for selected SKU if linked in skuWips
  const linkedWips = state.master.skuWips
    .filter(sw => sw.skuId === selectedSkuId)
    .map(sw => sw.wipId);

  const availableWips = selectedSkuId && linkedWips.length > 0
    ? state.master.wips.filter(w => linkedWips.includes(w.id))
    : state.master.wips;

  // Filter available materials for selected WIP if linked in wipMats
  const linkedMats = state.master.wipMats
    .filter(wm => wm.wipId === selectedWipId)
    .map(wm => wm.materialId);

  const availableMats = selectedWipId && linkedMats.length > 0
    ? state.master.materials.filter(m => linkedMats.includes(m.id))
    : state.master.materials;

  const selectedSkuObj = state.master.skus.find(s => s.id === selectedSkuId);
  const selectedWipObj = state.master.wips.find(w => w.id === selectedWipId);
  const selectedMatObj = state.master.materials.find(m => m.id === selectedMatId);

  // Recipes for selected WIP
  const recipesForWip = selectedWipId
    ? (state.master.recipes || []).filter(r => r.wipId === selectedWipId)
    : [];

  const activeRecipe = recipesForWip.find(r => r.id === selectedRecipeId) || (recipesForWip.length > 0 ? (recipesForWip.find(r => r.isDefault) || recipesForWip[0]) : null);

  const selectableLines = useMemo(() => getSelectableProductionLines(state), [state]);

  const resolvedAutoLine = useMemo(
    () =>
      resolveProductionLineForItem(state, {
        skuId: selectedSkuId || undefined,
        wipId: selectedWipId || undefined
      }),
    [state, selectedSkuId, selectedWipId]
  );

  // Auto-resolve default Production Line whenever SKU or WIP selection changes
  useEffect(() => {
    setSelectedLineId(resolvedAutoLine.lineId);
  }, [resolvedAutoLine.lineId]);

  const activeRequestLine = useMemo(() => {
    if (selectedLineId) {
      const fromList = selectableLines.find(l => l.lineId === selectedLineId);
      if (fromList) return fromList;
      return resolveProductionLineForItem(state, {
        explicitLineId: selectedLineId,
        skuId: selectedSkuId || undefined,
        wipId: selectedWipId || undefined
      });
    }
    return resolvedAutoLine;
  }, [selectedLineId, selectableLines, state, selectedSkuId, selectedWipId, resolvedAutoLine]);

  // Auto-select default or first recipe when selectedWipId changes
  useEffect(() => {
    if (!selectedWipId) {
      setSelectedRecipeId('');
      return;
    }
    const rList = (state.master.recipes || []).filter(r => r.wipId === selectedWipId);
    if (rList.length > 0) {
      const def = rList.find(r => r.isDefault) || rList[0];
      setSelectedRecipeId(def.id);
    } else {
      setSelectedRecipeId('');
    }
  }, [selectedWipId, state.master.recipes]);

  const selectedMatPkgConfig = useMemo(
    () => detectMaterialPackageConfig(selectedMatObj),
    [selectedMatObj]
  );

  // Check if GDRM solid/powder packaging rule or custom packaging rounding applies
  const isGdrmSolid = supplier === 'GDRM' && (selectedMatObj?.type === 'bubuk' || selectedMatObj?.type === 'padat');

  const activePackSizeKg = useMemo(() => {
    if (isCustomPackSize) {
      const parsed = parseFloat(customPackSizeInput);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
    return gdrmBagSize;
  }, [isCustomPackSize, customPackSizeInput, gdrmBagSize]);

  const activePackUnitLabel = isCustomPackSize
    ? selectedMatPkgConfig.isCustomPackaging && selectedMatPkgConfig.unitLabel !== 'Zak'
      ? selectedMatPkgConfig.unitLabel
      : 'Kemasan Custom'
    : selectedMatPkgConfig.unitLabel || 'Zak';

  const isPackagingRoundingActive =
    Boolean(selectedMatId) &&
    (packagingRoundingEnabled || isGdrmSolid || isCustomPackSize) &&
    activePackSizeKg > 0;

  // Priority for unit weight: Recipe Item proportion > Specific WIP-Material BOM rule > Material standard weight
  const recipeItemMatch = activeRecipe?.items?.find(it => it.materialId === selectedMatId);
  const specificBOM = state.master.wipMats.find(
    wm => wm.wipId === selectedWipId && wm.materialId === selectedMatId
  );
  const unitWeight = recipeItemMatch
    ? recipeItemMatch.amountKg
    : (specificBOM ? specificBOM.materialKgPerBatch : (selectedMatObj?.weightKg || 0));

  const orderCalc = computeRoundedMaterialOrder({
    rawBatchCount: batchCount || 0,
    unitWeightKg: unitWeight,
    allowancePercent,
    roundDecimalBatchUp: roundDecimalBatch,
    usePackagingRounding: isPackagingRoundingActive,
    packageSizeKg: activePackSizeKg,
    roundDecimalQtyUp: roundDecimalBatch || selectedMatPkgConfig.isCustomPackaging || isCustomPackSize
  });

  const effectiveBatchCount = orderCalc.effectiveBatchCount;
  const theoreticalNeed = orderCalc.needWithAllowanceKg;
  const baseTheoreticalNeed = orderCalc.rawNeedKg;
  const allowanceKg = orderCalc.allowanceKg;
  const bagCount = orderCalc.packageCount;
  const roundedOrderQty = orderCalc.finalOrderQtyKg;
  const surplusQty = orderCalc.surplusKg;

  // Handler: Pilih cepat material dari resep
  const handleSelectMaterialFromRecipe = (item: WipRecipeItem) => {
    setSelectedMatId(item.materialId);
    const m = state.master.materials.find(mat => mat.id === item.materialId);
    if (m?.source) {
      setSupplier(m.source);
    }
    showToast(`Material "${item.materialName || m?.name}" dipilih dari Resep ${activeRecipe?.recipeCode || ''} (${item.amount} ${item.unit}/batch)`);
  };

  // Handler: Tarik Semua Material Resep ke Keranjang Permintaan Sekaligus
  const handlePullAllRecipeMaterials = () => {
    if (!selectedSkuId || !selectedWipId || !activeRecipe) {
      showToast('Pilih SKU, WIP, dan Resep terlebih dahulu', true);
      return;
    }
    if (!activeRecipe.items || activeRecipe.items.length === 0) {
      showToast('Resep ini belum memiliki komponen material', true);
      return;
    }

    const sku = state.master.skus.find(s => s.id === selectedSkuId);
    const wip = state.master.wips.find(w => w.id === selectedWipId);
    if (!sku || !wip) return;

    const rawBatch = batchCount > 0 ? batchCount : 1;
    const pulledEffectiveBatch =
      roundDecimalBatch && hasDecimalPart(rawBatch) ? ceilSafe(rawBatch) : rawBatch;
    const newItems: RequestCartItem[] = [];

    for (const it of activeRecipe.items) {
      const mat = state.master.materials.find(m => m.id === it.materialId);
      if (!mat) continue;

      const itSource: MaterialSource = mat.source || 'GDRM';
      const pkgCfg = detectMaterialPackageConfig(mat);
      const usePack = pkgCfg.hasDiscretePackaging && pkgCfg.defaultPackSizeKg > 0;
      const itPackSize = pkgCfg.defaultPackSizeKg;

      const calc = computeRoundedMaterialOrder({
        rawBatchCount: rawBatch,
        unitWeightKg: it.amountKg,
        allowancePercent,
        roundDecimalBatchUp: roundDecimalBatch,
        usePackagingRounding: usePack,
        packageSizeKg: itPackSize,
        roundDecimalQtyUp: roundDecimalBatch || pkgCfg.isCustomPackaging
      });

      const itSaldo = stockBalances[mat.id] ? stockBalances[mat.id].totalActual : 0;
      const noteParts: string[] = [`[Tarik Resep ${activeRecipe.recipeCode}]`];
      if (calc.batchWasRoundedUp) {
        noteParts.push(`Batch ${rawBatch}→${calc.effectiveBatchCount}`);
      }
      if (calc.allowancePercent > 0) {
        noteParts.push(`Allowance +${calc.allowancePercent}% (+${calc.allowanceKg.toFixed(2)} kg)`);
      }
      if (calc.packageCount > 0) {
        noteParts.push(`Dibulatkan: ${calc.packageCount} ${pkgCfg.unitLabel} @ ${itPackSize} kg`);
      } else {
        noteParts.push(`Porsi: ${it.amount} ${it.unit}/batch × ${calc.effectiveBatchCount} batch`);
      }

      newItems.push({
        id: `cart_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        lineId: activeRequestLine.lineId,
        lineName: activeRequestLine.lineName,
        skuId: sku.id,
        skuName: sku.name,
        skuCode: sku.code,
        isKite: sku.isKite,
        wipId: wip.id,
        wipName: wip.name,
        materialId: mat.id,
        materialName: mat.name,
        materialCode: mat.code,
        materialType: mat.type,
        qty: calc.finalOrderQtyKg,
        theoreticalQty: calc.needWithAllowanceKg,
        baseTheoreticalQty: calc.rawNeedKg,
        allowancePercent: calc.allowancePercent > 0 ? calc.allowancePercent : undefined,
        packageSizeKg: calc.packageCount > 0 ? itPackSize : undefined,
        packageCount: calc.packageCount > 0 ? calc.packageCount : undefined,
        surplusKg: calc.surplusKg,
        batch: pulledEffectiveBatch,
        saldoAwal: itSaldo,
        supplier: itSource,
        notes: noteParts.join(' • '),
        addedAt: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
      });
    }

    if (newItems.length > 0) {
      setCartItems(prev => [...newItems, ...prev]);
      showToast(`⚡ Sukses menarik ${newItems.length} material dari Resep "${activeRecipe.recipeName}" (${activeRecipe.recipeCode}) ke keranjang!`);
    }
  };

  // Auto-detect packaging config (standard GDRM Zak or custom Formulasi/Drum/Batching size)
  useEffect(() => {
    if (selectedMatObj) {
      if (selectedMatObj.source) {
        setSupplier(selectedMatObj.source);
      }
      const pkgCfg = detectMaterialPackageConfig(selectedMatObj);
      setPackagingRoundingEnabled(pkgCfg.hasDiscretePackaging);

      if (pkgCfg.defaultPackSizeKg > 0) {
        if ([15, 20, 25, 50].includes(pkgCfg.defaultPackSizeKg)) {
          setGdrmBagSize(pkgCfg.defaultPackSizeKg);
          setIsCustomPackSize(false);
          setCustomPackSizeInput('');
        } else {
          setGdrmBagSize(pkgCfg.defaultPackSizeKg);
          setIsCustomPackSize(true);
          setCustomPackSizeInput(String(pkgCfg.defaultPackSizeKg));
        }
      } else {
        setGdrmBagSize(25);
        setIsCustomPackSize(pkgCfg.isCustomPackaging);
        setCustomPackSizeInput('');
      }
    }
  }, [selectedMatId, selectedMatObj]);

  // Autofill and auto-update totalQty with decimal batch + packaging ceil rounding
  useEffect(() => {
    if (!selectedMatId) return;
    setTotalQty(roundedOrderQty.toFixed(4));
  }, [selectedMatId, roundedOrderQty]);

  // Current Saldo Awal from stock balance
  const currentSaldoAwal = selectedMatId && stockBalances[selectedMatId]
    ? stockBalances[selectedMatId].totalActual
    : 0;

  const finalizeSubmittedOrder = (rawQtyNumber: number) => {
    const manualChanged = Math.abs(rawQtyNumber - roundedOrderQty) > 1e-4;
    let finalQty = rawQtyNumber;
    let finalBagCount = bagCount;

    if (isPackagingRoundingActive && activePackSizeKg > 0) {
      if (manualChanged) {
        finalBagCount = Math.max(1, ceilSafe(rawQtyNumber / activePackSizeKg));
        finalQty = Number((finalBagCount * activePackSizeKg).toFixed(4));
      } else {
        finalQty = roundedOrderQty;
      }
    } else if (
      (roundDecimalBatch || selectedMatPkgConfig.isCustomPackaging || isCustomPackSize) &&
      hasDecimalPart(rawQtyNumber)
    ) {
      finalQty = ceilSafe(rawQtyNumber);
    }

    const finalBatch =
      roundDecimalBatch && hasDecimalPart(effectiveBatchCount)
        ? ceilSafe(effectiveBatchCount)
        : effectiveBatchCount;
    const finalSurplus = Math.max(0, Number((finalQty - theoreticalNeed).toFixed(4)));

    return {
      finalQty,
      finalBagCount,
      finalBatch,
      finalSurplus,
      qtyRoundedFromManual: Math.abs(finalQty - rawQtyNumber) > 1e-6
    };
  };

  // 1. Masukkan ke Keranjang Permintaan (Draft Crosscheck)
  const handleAddToCart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSkuId || !selectedWipId || !selectedMatId) {
      showToast('Harap lengkapi semua pilihan formulir (SKU, WIP, dan Material)', true);
      return;
    }

    const rawQtyNumber = parseFloat(totalQty);
    if (isNaN(rawQtyNumber) || rawQtyNumber <= 0) {
      showToast('Kuantitas tidak valid', true);
      return;
    }

    const mat = state.master.materials.find(m => m.id === selectedMatId);
    const sku = state.master.skus.find(s => s.id === selectedSkuId);
    const wip = state.master.wips.find(w => w.id === selectedWipId);

    if (!mat || !sku || !wip) {
      showToast('Data master tidak valid', true);
      return;
    }

    const { finalQty, finalBagCount, finalBatch, finalSurplus, qtyRoundedFromManual } =
      finalizeSubmittedOrder(rawQtyNumber);

    const roundingSummaryNote = [
      orderCalc.batchWasRoundedUp
        ? `Batch ${batchCount}→${finalBatch}`
        : '',
      allowancePercent > 0
        ? `Allowance +${allowancePercent}% (+${allowanceKg.toFixed(2)} kg)`
        : '',
      isPackagingRoundingActive
        ? `Dibulatkan: ${finalBagCount} ${activePackUnitLabel} @ ${activePackSizeKg} kg`
        : orderCalc.qtyWasRoundedUp || qtyRoundedFromManual
        ? `Qty dibulatkan ke atas: ${finalQty} kg`
        : ''
    ]
      .filter(Boolean)
      .join(' • ');

    const finalNotes = roundingSummaryNote
      ? notes
        ? `${notes} (${roundingSummaryNote})`
        : roundingSummaryNote
      : notes;

    const newItem: RequestCartItem = {
      id: `cart_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      lineId: activeRequestLine.lineId,
      lineName: activeRequestLine.lineName,
      skuId: sku.id,
      skuName: sku.name,
      skuCode: sku.code,
      isKite: sku.isKite,
      wipId: wip.id,
      wipName: wip.name,
      materialId: mat.id,
      materialName: mat.name,
      materialCode: mat.code,
      materialType: mat.type,
      qty: finalQty, // Qty form order resmi yang dikirim (dibulatkan ke atas)
      theoreticalQty: theoreticalNeed,
      baseTheoreticalQty: baseTheoreticalNeed,
      allowancePercent: allowancePercent > 0 ? allowancePercent : undefined,
      packageSizeKg: isPackagingRoundingActive ? activePackSizeKg : undefined,
      packageCount: isPackagingRoundingActive ? finalBagCount : undefined,
      surplusKg: finalSurplus,
      batch: finalBatch,
      saldoAwal: currentSaldoAwal,
      supplier,
      shift: 1, // SOP Rule: Permintaan material hanya dapat dilakukan di Shift 1
      notes: finalNotes,
      addedAt: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
    };

    setCartItems(prev => [newItem, ...prev]);
    // Reset material field so operator can quickly add other materials
    setSelectedMatId('');
    setNotes('');
    showToast(
      isPackagingRoundingActive
        ? `"${mat.name}" (+${finalQty.toFixed(2)} kg / ${finalBagCount} ${activePackUnitLabel}) dimasukkan ke keranjang`
        : `"${mat.name}" (+${finalQty.toFixed(2)} kg) dimasukkan ke keranjang`
    );
  };

  // Hapus 1 item dari keranjang
  const handleRemoveFromCart = (itemId: string) => {
    setCartItems(prev => prev.filter(item => item.id !== itemId));
    showToast('Item berhasil dihapus dari keranjang');
  };

  // Kosongkan seluruh keranjang
  const handleClearCart = () => {
    if (cartItems.length === 0) return;
    setCartItems([]);
    showToast('Keranjang permintaan telah dikosongkan');
  };

  // Kirim langsung single item tanpa antrean keranjang (opsi cepat darurat)
  const handleDirectSend = () => {
    if (!selectedSkuId || !selectedWipId || !selectedMatId) {
      showToast('Harap lengkapi semua pilihan formulir untuk kirim langsung', true);
      return;
    }

    const rawQtyNumber = parseFloat(totalQty);
    if (isNaN(rawQtyNumber) || rawQtyNumber <= 0) {
      showToast('Kuantitas tidak valid', true);
      return;
    }

    const { finalQty, finalBagCount, finalBatch, finalSurplus, qtyRoundedFromManual } =
      finalizeSubmittedOrder(rawQtyNumber);

    const directSummaryNote = [
      orderCalc.batchWasRoundedUp ? `Batch ${batchCount}→${finalBatch}` : '',
      allowancePercent > 0
        ? `Allowance +${allowancePercent}% (+${allowanceKg.toFixed(2)} kg)`
        : '',
      isPackagingRoundingActive
        ? `Pembulatan ${supplier}: ${finalBagCount} ${activePackUnitLabel} @ ${activePackSizeKg} kg`
        : orderCalc.qtyWasRoundedUp || qtyRoundedFromManual
        ? `Qty dibulatkan ke atas: ${finalQty} kg`
        : ''
    ]
      .filter(Boolean)
      .join(' • ');

    onCreateRequest({
      lineId: activeRequestLine.lineId,
      lineName: activeRequestLine.lineName,
      skuId: selectedSkuId,
      wipId: selectedWipId,
      materialId: selectedMatId,
      qty: finalQty,
      theoreticalQty: theoreticalNeed,
      baseTheoreticalQty: baseTheoreticalNeed,
      allowancePercent: allowancePercent > 0 ? allowancePercent : undefined,
      packageSizeKg: isPackagingRoundingActive ? activePackSizeKg : undefined,
      packageCount: isPackagingRoundingActive ? finalBagCount : undefined,
      surplusKg: finalSurplus,
      batch: finalBatch,
      saldoAwal: currentSaldoAwal,
      supplier,
      shift: 1, // SOP Rule: Permintaan material hanya dapat dilakukan di Shift 1
      notes: directSummaryNote
        ? notes
          ? `${notes} (${directSummaryNote})`
          : directSummaryNote
        : notes
    });

    setSelectedMatId('');
    setNotes('');
    showToast(
      isPackagingRoundingActive
        ? `Permintaan langsung Shift 1 dikirim ke ${supplier}: ${finalQty.toFixed(4)} kg (${finalBagCount} ${activePackUnitLabel} @ ${activePackSizeKg} kg)`
        : `Permintaan material Shift 1 berhasil dikirim ke ${supplier} (${finalQty} kg)`
    );
  };

  // Buka Modal Crosscheck & Konfirmasi
  const handleOpenCrosscheckModal = () => {
    if (cartItems.length === 0) {
      showToast('Keranjang permintaan masih kosong! Tambahkan material terlebih dahulu', true);
      return;
    }
    setIsCrosscheckVerified(false);
    setIsCrosscheckModalOpen(true);
  };

  // Eksekusi Kirim Semua Permintaan dari Keranjang
  const handleConfirmAndSendAll = () => {
    if (cartItems.length === 0) return;

    const requestPayloads = cartItems.map(item => {
      const resolvedLine = resolveProductionLineForItem(state, {
        explicitLineId: item.lineId,
        explicitLineName: item.lineName,
        skuId: item.skuId,
        wipId: item.wipId
      });
      return {
        lineId: resolvedLine.lineId,
        lineName: resolvedLine.lineName,
        skuId: item.skuId,
        wipId: item.wipId,
        materialId: item.materialId,
        qty: item.qty,
        theoreticalQty: item.theoreticalQty,
        baseTheoreticalQty: item.baseTheoreticalQty,
        allowancePercent: item.allowancePercent,
        packageSizeKg: item.packageSizeKg,
        packageCount: item.packageCount,
        surplusKg: item.surplusKg,
        batch: item.batch,
        saldoAwal: item.saldoAwal,
        supplier: item.supplier,
        shift: (1 as const), // SOP Rule: Permintaan material hanya dapat dilakukan di Shift 1
        notes: item.notes
      };
    });

    if (onCreateMultipleRequests) {
      onCreateMultipleRequests(requestPayloads);
    } else {
      requestPayloads.forEach(payload => {
        onCreateRequest(payload);
      });
    }

    const sentCount = cartItems.length;
    setCartItems([]);
    setIsCrosscheckModalOpen(false);
    showToast(`Berhasil mengirim ${sentCount} permintaan material resmi ke supplier (GDRM / Formulasi)!`);
  };

  // Kelompokkan item keranjang berdasarkan Line Produksi, Supplier & Jenis WIP untuk pencetakan slip PDF terpisah
  const cartItemsBySlipGroup = useMemo(
    () => groupCartItemsBySupplierAndWip(cartItems, state),
    [cartItems, state]
  );

  // Helper konversi MaterialRequest (History) ke RequestCartItem untuk cetak slip per Line, Supplier & WIP
  const mapHistoryReqToCartItem = (req: MaterialRequest): RequestCartItem => {
    const sku = state.master.skus.find(s => s.id === req.skuId);
    const wip = state.master.wips.find(w => w.id === req.wipId);
    const mat = state.master.materials.find(m => m.id === req.materialId);
    const lineInfo = resolveProductionLineForItem(state, {
      explicitLineId: req.lineId,
      explicitLineName: req.lineName,
      skuId: req.skuId,
      wipId: req.wipId
    });
    return {
      id: req.id,
      lineId: lineInfo.lineId,
      lineName: lineInfo.lineName,
      skuId: req.skuId,
      skuName: sku?.name || 'SKU',
      skuCode: sku?.code,
      isKite: sku?.isKite,
      wipId: req.wipId,
      wipName: wip?.name || 'WIP',
      materialId: req.materialId,
      materialName: mat?.name || 'Material',
      materialCode: mat?.code,
      materialType: mat?.type || 'bubuk',
      qty: req.qty,
      theoreticalQty: req.theoreticalQty ?? req.qty,
      baseTheoreticalQty: req.baseTheoreticalQty,
      allowancePercent: req.allowancePercent,
      packageSizeKg: req.packageSizeKg,
      packageCount: req.packageCount,
      surplusKg: req.surplusKg,
      batch: req.batch,
      saldoAwal: req.saldoAwal,
      supplier: req.supplier,
      shift: req.shift || 1,
      notes: req.notes,
      addedAt: req.date
    };
  };

  // Buka pratinjau/cetak slip untuk 1 grup (Line Produksi + Supplier + WIP) tertentu
  const handlePrintCart = (targetGroupKey?: string) => {
    if (cartItems.length === 0) {
      showToast('Keranjang permintaan masih kosong! Tambahkan material terlebih dahulu', true);
      return;
    }
    const targetGrp =
      cartItemsBySlipGroup.find(g => g.key === targetGroupKey) || cartItemsBySlipGroup[0];
    setSlipModalCustomItems(null);
    setSlipModalRequestNumbers(undefined);
    setSlipModalGroupKey(targetGrp?.key);
    setSlipModalSupplier(targetGrp?.supplier);
    setIsSlipPdfModalOpen(true);
  };

  // Langsung generate & unduh file PDF terpisah untuk setiap (Line Produksi + Supplier + WIP) pada keranjang
  const handlePrintAllSlipsBySupplier = async () => {
    if (cartItems.length === 0) {
      showToast('Keranjang permintaan masih kosong! Tambahkan material terlebih dahulu', true);
      return;
    }
    setIsBatchPrintingPdf(true);
    try {
      const groups = await generateSeparateSupplierSlipsPdf(cartItems, state);
      const summary = groups
        .map(
          g =>
            `${g.lineName} • ${g.supplier} • ${g.wipName} (${g.items.length} item${
              g.pageCount > 1 ? `, ${g.pageCount} lbr` : ''
            })`
        )
        .join(', ');
      showToast(
        `Berhasil mencetak ${groups.length} file Slip PDF terpisah per Line, Supplier & WIP: ${summary}.`
      );
    } catch (err) {
      console.error('Failed generating line-supplier-wip-split PDFs:', err);
      showToast('Gagal mencetak slip PDF terpisah per Line, Supplier & WIP.', true);
    } finally {
      setIsBatchPrintingPdf(false);
    }
  };

  // Cetak ulang Slip PDF dari 1 baris History Permintaan Material (dengan Request Number di QR)
  const handlePrintHistoryRequest = (req: MaterialRequest) => {
    const mapped = mapHistoryReqToCartItem(req);
    const wipKey = mapped.wipId || mapped.wipName || 'UMUM';
    setSlipModalCustomItems([mapped]);
    setSlipModalRequestNumbers([req.requestNumber]);
    setSlipModalGroupKey(`${mapped.lineId || 'line_umum'}__${req.supplier || 'GDRM'}__${wipKey}`);
    setSlipModalSupplier(req.supplier);
    setIsSlipPdfModalOpen(true);
  };

  // Cetak semua permintaan Pending (dari History) menjadi slip PDF terpisah per Line Produksi, Supplier & WIP
  const handlePrintPendingHistoryBySupplier = async (pendingReqs: MaterialRequest[]) => {
    if (pendingReqs.length === 0) {
      showToast('Tidak ada permintaan berstatus Menunggu untuk dicetak.', true);
      return;
    }
    setIsBatchPrintingPdf(true);
    try {
      const groupsReqMap = new Map<string, MaterialRequest[]>();
      const mappedItems = pendingReqs.map(req => {
        const mapped = mapHistoryReqToCartItem(req);
        const sup = mapped.supplier || 'GDRM';
        const wipKey = mapped.wipId || mapped.wipName || 'UMUM';
        const lineKey = mapped.lineId || 'line_umum';
        const compositeKey = `${lineKey}__${sup}__${wipKey}`;
        const arr = groupsReqMap.get(compositeKey) || [];
        arr.push(req);
        groupsReqMap.set(compositeKey, arr);
        return mapped;
      });

      const groupedCarts = groupCartItemsBySupplierAndWip(mappedItems, state);
      const { buildSupplierSlipFormOptions, generateMaterialRequestSlipPdf } = await import(
        '../../utils/requestSlipPdf'
      );

      for (let i = 0; i < groupedCarts.length; i++) {
        if (i > 0) {
          await new Promise<void>(resolve => setTimeout(resolve, 180));
        }
        const g = groupedCarts[i];
        const reqNumbers = (groupsReqMap.get(g.key) || []).map(r => r.requestNumber);
        const opts = buildSupplierSlipFormOptions(g.supplier, g.items, state, {
          lineId: g.lineId,
          lineName: g.lineName,
          wipId: g.wipId,
          wipName: g.wipName,
          requestNumbers: reqNumbers
        });
        await generateMaterialRequestSlipPdf(g.items, opts);
      }
      showToast(
        `Berhasil mencetak ${groupedCarts.length} Slip PDF terpisah berdasarkan Line Produksi, Supplier & WIP (${groupedCarts
          .map(g => `${g.lineName}•${g.supplier}•${g.wipName}`)
          .join(', ')}).`
      );
    } catch (err) {
      console.error('Failed printing pending history slips:', err);
      showToast('Gagal mencetak slip PDF pending per Line, Supplier & WIP.', true);
    } finally {
      setIsBatchPrintingPdf(false);
    }
  };

  // Cart summary calculations
  const totalCartQty = cartItems.reduce((acc, curr) => acc + curr.qty, 0);
  const totalCartTheoretical = cartItems.reduce((acc, curr) => acc + curr.theoreticalQty, 0);
  const totalCartSurplus = cartItems.reduce((acc, curr) => acc + (curr.surplusKg || 0), 0);
  const gdrmCartItems = cartItems.filter(item => item.supplier === 'GDRM');
  const formulasiCartItems = cartItems.filter(item => item.supplier === 'Formulasi');
  const totalGdrmBags = gdrmCartItems.reduce((acc, curr) => acc + (curr.packageCount || 0), 0);

  if (!hasMasterData) {
    return (
      <div className="max-w-md mx-auto text-center py-12 px-4 bg-surface border border-border-subtle rounded-2xl mt-6 shadow-xl">
        <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-ink-amber flex items-center justify-center mx-auto mb-3">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <h3 className="font-bold text-base text-ink-primary mb-1">Master Data / BOM Belum Terisi</h3>
        <p className="text-xs text-ink-secondary mb-5 leading-relaxed">
          Sebelum permintaan material dapat diajukan, komponen penyusun WIP, SKU, dan hierarki BOM perlu dikonfigurasi oleh administrator.
        </p>
        <button
          onClick={() => onSwitchTab('master')}
          className="px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-cyan-600/20 transition active:scale-95"
        >
          Konfigurasi Master Data & BOM
        </button>
      </div>
    );
  }

  const filteredRequests = state.transactions.requests.filter(req => {
    const sObj = state.master.skus.find(s => s.id === req.skuId);
    const mObj = state.master.materials.find(m => m.id === req.materialId);
    const reqLine = resolveProductionLineForItem(state, {
      explicitLineId: req.lineId,
      explicitLineName: req.lineName,
      skuId: req.skuId,
      wipId: req.wipId
    });
    const query = searchHistory.toLowerCase();
    return (
      req.requestNumber.toLowerCase().includes(query) ||
      (sObj && sObj.name.toLowerCase().includes(query)) ||
      (mObj && mObj.name.toLowerCase().includes(query)) ||
      reqLine.lineName.toLowerCase().includes(query) ||
      req.supplier.toLowerCase().includes(query)
    );
  });

  const historyRoundingSummary = useMemo(() => {
    let totalDeltaKg = 0;
    let roundedCount = 0;
    for (const req of filteredRequests) {
      const mObj = state.master.materials.find(m => m.id === req.materialId);
      const info = getRoundingAppliedInfo(req, mObj);
      if (info.hasRounding) {
        totalDeltaKg += info.deltaKg;
        roundedCount += 1;
      }
    }
    return {
      totalDeltaKg: Number(totalDeltaKg.toFixed(4)),
      roundedCount
    };
  }, [filteredRequests, state.master.materials]);

  const handleExportHistoryCsv = () => {
    if (filteredRequests.length === 0) {
      showToast('Tidak ada data riwayat permintaan untuk diexport.', true);
      return;
    }

    const escapeCsv = (val: string | number | undefined) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headers = [
      'No Req',
      'Tanggal',
      'Shift',
      'Line Produksi',
      'SKU Produk',
      'WIP Terkait',
      'Kode Material',
      'Nama Material',
      'Supplier',
      'Batch',
      'Allowance (%)',
      'Perhitungan Aktual (kg)',
      'Qty Form Order (kg)',
      'Rounding Applied (Selisih kg)',
      'Catatan Rounding Applied',
      'Saldo Awal (kg)',
      'Status',
      'Catatan'
    ];

    const rows = filteredRequests.map(req => {
      const sObj = state.master.skus.find(s => s.id === req.skuId);
      const wObj = state.master.wips.find(w => w.id === req.wipId);
      const mObj = state.master.materials.find(m => m.id === req.materialId);
      const reqLine = resolveProductionLineForItem(state, {
        explicitLineId: req.lineId,
        explicitLineName: req.lineName,
        skuId: req.skuId,
        wipId: req.wipId
      });
      const rounding = getRoundingAppliedInfo(req, mObj);
      const roundingDeltaFormatted = rounding.hasRounding
        ? `+${formatKgCompact(rounding.deltaKg)}`
        : '0.00';

      return [
        req.requestNumber,
        req.date,
        `Shift ${req.shift || 1}`,
        reqLine.lineName,
        sObj?.name || '-',
        wObj?.name || '-',
        mObj?.code || '-',
        mObj?.name || '-',
        req.supplier,
        req.batch,
        req.allowancePercent ? `${req.allowancePercent}%` : '0%',
        formatKgCompact(rounding.actualKg),
        formatKgCompact(rounding.roundedKg),
        roundingDeltaFormatted,
        rounding.detailNote,
        req.saldoAwal.toFixed(4),
        req.status === 'Received' ? 'Diterima' : 'Menunggu',
        req.notes || ''
      ]
        .map(escapeCsv)
        .join(',');
    });

    const csvContent = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Laporan_Riwayat_Permintaan_Material_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`Berhasil export ${filteredRequests.length} baris laporan riwayat permintaan (CSV).`);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-4">
      {/* SOP Rule Banner: Permintaan Hanya di Shift 1 */}
      <div className="bg-sky-500/10 border border-sky-500/30 p-3.5 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-md">
        <div className="flex items-start sm:items-center space-x-3">
          <div className="p-2 rounded-xl bg-sky-500/20 text-ink-sky shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <div className="flex items-center space-x-2">
              <span className="text-xs sm:text-sm font-bold text-ink-sky">
                Aturan SOP: Permintaan Material HANYA Dapat Dilakukan di Shift 1
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-sky-500/20 text-ink-sky border border-sky-500/40 font-mono">
                Shift 1 (07:01 - 15:00)
              </span>
            </div>
            <p className="text-[11px] text-ink-secondary">
              Sesuai SOP produksi pabrik, seluruh formulir order permintaan material ke gudang/supplier (GDRM / Formulasi) hanya diterbitkan pada Shift 1. Pengiriman & kedatangan material dilayani pada Shift 1 dan Shift 2.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {resolveEffectiveRole(state).isAdmin && onOpenStockAdjustment && (
            <button
              type="button"
              onClick={() => onOpenStockAdjustment(selectedMatId || undefined)}
              className="shrink-0 px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-ink-amber border border-amber-500/40 rounded-xl text-xs font-semibold flex items-center space-x-1.5 transition active:scale-95 shadow-xs whitespace-nowrap"
              title="Buka Penyesuaian Saldo Awal Material (Akses Administrator)"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Adjust Saldo Awal</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onSwitchTab('penerimaan')}
            className="shrink-0 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 transition active:scale-95 whitespace-nowrap"
          >
            <span>Lanjut Tahap 04: Penerimaan Fisik</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Acuan Ringkas Planning Mingguan (Read-Only) + Shortcut ke Tahap 02 */}
      {(() => {
        const activePlan = getActiveWeeklyPlan(state);
        const totalPlannedCartons = activePlan
          ? activePlan.items.reduce(
              (sum, it) =>
                sum +
                (it.shifts || []).reduce((sSum, sh) => sSum + (Number(sh.totalOutput) || 0), 0),
              0
            )
          : 0;

        return (
          <div className="bg-surface border border-border-subtle px-4 py-3 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-ink-emerald flex items-center justify-center shrink-0">
                <CalendarRange className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-ink-primary">Acuan Planning Mingguan (Tahap 02):</span>
                  {activePlan ? (
                    <span className="font-mono text-ink-emerald font-semibold tabular-nums">
                      {activePlan.weekLabel} · {activePlan.items.length} SKU · {totalPlannedCartons.toLocaleString('id-ID')} ktn
                    </span>
                  ) : (
                    <span className="text-ink-amber font-medium">
                      Belum ada planning mingguan aktif
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-ink-secondary mt-0.5 truncate">
                  {activePlan
                    ? `Periode ${activePlan.periodStart} s/d ${activePlan.periodEnd}. Gunakan Tahap 02 untuk mengubah jadwal atau kirim otomatis daftar kebutuhan ke keranjang ini.`
                    : 'Susun jadwal mingguan pada Tahap 02 untuk menghitung kebutuhan material otomatis sebelum membuat bon permintaan.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onSwitchTab('weekly-planning')}
                className="px-3 py-1.5 bg-canvas hover:bg-elevated border border-border-strong text-ink-emerald rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition active:scale-95"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{activePlan ? 'Edit Planning Mingguan (Tahap 02)' : 'Buka Tahap 02: Planning Mingguan'}</span>
              </button>
              <button
                type="button"
                onClick={() => onSwitchTab('bom-calculator')}
                className="px-3 py-1.5 bg-canvas hover:bg-elevated border border-border-strong text-brand rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
              >
                <Calculator className="w-3.5 h-3.5 text-brand" />
                <span>Kalkulator BOM</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Request Form */}
      <div className="bg-surface border border-border-subtle p-4 sm:p-5 rounded-2xl shadow-xl">
        <div className={`flex flex-wrap items-center justify-between gap-2 ${isRequestFormOpen ? 'mb-3 border-b border-border-subtle pb-3' : ''}`}>
          <h3 className="font-bold text-sm text-ink-primary flex items-center space-x-2">
            <div className="p-1.5 rounded-lg bg-cyan-500/10 text-brand">
              <FilePlus className="w-4 h-4" />
            </div>
            <span>Form Permintaan Material ke Supplier (GDRM / Formulasi)</span>
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span className="text-ink-secondary">
              Saldo Aktual: <strong className="text-brand">{currentSaldoAwal.toFixed(4)} kg</strong>
            </span>
            {resolveEffectiveRole(state).isAdmin && onOpenStockAdjustment && selectedMatId && (
              <button
                type="button"
                onClick={() => onOpenStockAdjustment(selectedMatId)}
                className="text-[10px] text-ink-amber hover:text-ink-amber underline font-sans font-semibold"
                title="Sesuaikan Saldo Awal Material Ini"
              >
                (Adjust Saldo Awal)
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsRequestFormOpen(prev => !prev)}
              aria-expanded={isRequestFormOpen}
              className="px-2.5 py-1 rounded-lg bg-elevated hover:bg-accent border border-border-strong text-ink-secondary hover:text-ink-primary font-sans text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition"
            >
              {isRequestFormOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>{isRequestFormOpen ? 'Tutup Form' : 'Buka Form'}</span>
            </button>
          </div>
        </div>

        {isRequestFormOpen && (
        <form onSubmit={handleAddToCart} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-canvas border border-border-subtle rounded-2xl p-3.5 sm:p-4">
          {/* Shift Indicator (Locked to Shift 1 per Factory SOP) */}
          <div className="sm:col-span-2 bg-canvas border border-border-subtle p-2.5 rounded-xl flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Lock className="w-3.5 h-3.5 text-ink-sky" />
              <span className="text-[11px] text-ink-secondary">
                Shift Operasional Permintaan: <strong className="text-ink-sky font-bold">Shift 1 (Pagi • 07:01 - 15:00)</strong>
              </span>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-500/10 text-ink-sky border border-sky-500/30 font-semibold">
              Terkunci Sesuai Aturan SOP
            </span>
          </div>

          {/* SKU Selection */}
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1">
              Pilih SKU Produk
            </label>
            <select
              value={selectedSkuId}
              onChange={(e) => {
                setSelectedSkuId(e.target.value);
                setSelectedWipId('');
                setSelectedMatId('');
              }}
              required
              className="w-full bg-elevated border border-border-strong rounded-xl px-3 py-2 text-ink-primary focus:outline-none focus:border-accent-primary"
            >
              <option value="">-- Pilih SKU Produk --</option>
              {state.master.skus.filter(isSkuActiveForFloor).map(s => (
                <option key={s.id} value={s.id}>
                  {s.name} {s.isKite ? '⭐ (KITE Ekspor)' : '(Domestik)'} - {s.cartonWeightKg.toFixed(4)} kg/ktn
                </option>
              ))}
            </select>
            {selectedSkuObj && (
              <span className="text-[10px] text-ink-secondary mt-1 block">
                Target: {selectedSkuObj.targetHour} ktn/jam | Status: {selectedSkuObj.isKite ? 'Fasilitas KITE Ekspor' : 'Pasar Domestik'}
              </span>
            )}
          </div>

          {/* WIP Selection */}
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1">
              Pilih Jenis WIP
            </label>
            <select
              value={selectedWipId}
              onChange={(e) => {
                setSelectedWipId(e.target.value);
                setSelectedMatId('');
              }}
              required
              className="w-full bg-elevated border border-border-strong rounded-xl px-3 py-2 text-ink-primary focus:outline-none focus:border-accent-primary"
            >
              <option value="">-- Pilih WIP --</option>
              {availableWips.map(w => (
                <option key={w.id} value={w.id}>
                  {w.name} (1 Batch = {w.batchWeightKg.toFixed(4)} kg)
                </option>
              ))}
            </select>
            {selectedWipObj && (
              <span className="text-[10px] text-ink-amber mt-1 block">
                Bobot Batch Acuan: {selectedWipObj.batchWeightKg.toFixed(4)} kg
              </span>
            )}
          </div>

          {/* Line Produksi Selection (Otomatis deteksi dari Planning / Mesin WIP, bisa diubah) */}
          <div className="sm:col-span-2">
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-medium text-ink-secondary">
                Line Produksi Tujuan (Pemisah Lembar Slip Order)
              </label>
              <span className="text-[10px] text-ink-emerald font-mono">
                Rekomendasi otomatis: {resolvedAutoLine.lineName}
              </span>
            </div>
            <select
              value={activeRequestLine.lineId}
              onChange={(e) => setSelectedLineId(e.target.value)}
              className="w-full bg-elevated border border-border-strong rounded-xl px-3 py-2 text-ink-primary focus:outline-none focus:border-accent-primary font-medium"
            >
              {!selectableLines.some(l => l.lineId === activeRequestLine.lineId) && (
                <option value={activeRequestLine.lineId}>
                  {activeRequestLine.lineName}
                </option>
              )}
              {selectableLines.map(ln => (
                <option key={ln.lineId} value={ln.lineId}>
                  {ln.lineName}{ln.lineCode ? ` (${ln.lineCode})` : ''}
                </option>
              ))}
              {!selectableLines.some(l => l.lineId === 'line_umum') && (
                <option value="line_umum">Line Umum</option>
              )}
            </select>
          </div>

          {/* OPSI PILIH MATERIAL DARI RESEP FORMULASI WIP */}
          {selectedWipId && (
            <div className="sm:col-span-2 bg-gradient-to-r from-canvas via-surface to-canvas border border-cyan-500/30 rounded-2xl p-3.5 sm:p-4 space-y-3 shadow-lg">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-border-subtle pb-2.5">
                <div className="flex items-center space-x-2">
                  <div className="p-1.5 rounded-xl bg-cyan-500/10 text-brand border border-cyan-500/20">
                    <BookOpen className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h4 className="font-bold text-xs sm:text-sm text-ink-primary">Resep Formulasi Acuan WIP</h4>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-brand font-medium">
                        Pilihan Cepat Sesuai Resep SKU
                      </span>
                    </div>
                    <p className="text-[11px] text-ink-secondary">
                      Pilih bahan baku langsung dari resep formulasi untuk mempercepat pembuatan order permintaan
                    </p>
                  </div>
                </div>

                {recipesForWip.length > 0 ? (
                  <div className="flex items-center space-x-2 self-start sm:self-auto">
                    <select
                      value={activeRecipe?.id || ''}
                      onChange={(e) => {
                        setSelectedRecipeId(e.target.value);
                        setSelectedMatId('');
                      }}
                      className="bg-elevated border border-cyan-500/40 rounded-xl px-3 py-1.5 text-xs text-brand focus:outline-none focus:border-accent-primary font-bold"
                    >
                      {recipesForWip.map(r => (
                        <option key={r.id} value={r.id}>
                          [{r.recipeCode}] {r.recipeName} ({r.totalWeightKg.toFixed(4)} kg) {r.isDefault ? '★ Resep Utama' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <span className="text-[11px] text-ink-amber font-medium bg-amber-500/10 px-2.5 py-1 rounded-xl border border-amber-500/20">
                    Belum ada resep di Master BOM
                  </span>
                )}
              </div>

              {activeRecipe ? (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-surface p-2.5 rounded-xl border border-border-subtle text-xs">
                    <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                      <span className="font-mono text-ink-amber font-bold bg-amber-500/10 px-2 py-0.5 rounded text-xs border border-amber-500/20">
                        {activeRecipe.recipeCode}
                      </span>
                      <span className="font-bold text-ink-primary text-xs">{activeRecipe.recipeName}</span>
                      {activeRecipe.isDefault && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-500/10 text-brand border border-cyan-500/30 font-medium">
                          Resep Default
                        </span>
                      )}
                      <span className="text-[11px] text-ink-secondary font-mono">
                        • {activeRecipe.items?.length || 0} Material • Total Resep: {activeRecipe.totalWeightKg.toFixed(4)} kg/batch
                      </span>
                    </div>

                    {/* 1-Click Pull All Recipe Materials to Cart */}
                    {activeRecipe.items && activeRecipe.items.length > 0 && (
                      <button
                        type="button"
                        onClick={handlePullAllRecipeMaterials}
                        title={`Tarik sekaligus semua (${activeRecipe.items.length}) bahan resep untuk ${batchCount} batch ke keranjang`}
                        className="flex items-center space-x-1.5 px-3 py-1.5 bg-gradient-to-r from-cyan-500 via-cyan-600 to-amber-500 hover:from-cyan-400 hover:to-amber-400 text-slate-950 font-bold rounded-xl text-xs shadow-md shadow-cyan-500/20 transition active:scale-95 shrink-0"
                      >
                        <Zap className="w-3.5 h-3.5 fill-slate-950" />
                        <span>⚡ Tarik Semua ({activeRecipe.items.length}) Bahan Resep ke Keranjang</span>
                      </button>
                    )}
                  </div>

                  {/* Clickable Recipe Material Pills for instant selection */}
                  {activeRecipe.items && activeRecipe.items.length > 0 ? (
                    <div>
                      <span className="text-[10px] text-ink-secondary font-semibold uppercase tracking-wider block mb-1.5">
                        Klik Cepat Material Resep untuk Mengisi Formulir Order ({effectiveBatchCount} batch{orderCalc.batchWasRoundedUp ? ` [bulat dari ${batchCount}]` : ''}):
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {activeRecipe.items.map((it) => {
                          const isSelected = selectedMatId === it.materialId;
                          const matObj = state.master.materials.find(m => m.id === it.materialId);
                          const pkgCfg = detectMaterialPackageConfig(matObj);
                          const itemCalc = computeRoundedMaterialOrder({
                            rawBatchCount: batchCount || 1,
                            unitWeightKg: it.amountKg,
                            allowancePercent,
                            roundDecimalBatchUp: roundDecimalBatch,
                            usePackagingRounding: pkgCfg.hasDiscretePackaging && pkgCfg.defaultPackSizeKg > 0,
                            packageSizeKg: pkgCfg.defaultPackSizeKg,
                            roundDecimalQtyUp: roundDecimalBatch || pkgCfg.isCustomPackaging
                          });
                          return (
                            <button
                              key={it.id}
                              type="button"
                              onClick={() => handleSelectMaterialFromRecipe(it)}
                              className={`flex items-center space-x-2 px-3 py-1.5 rounded-xl text-xs transition border font-medium active:scale-95 ${
                                isSelected
                                  ? 'bg-cyan-500/20 border-cyan-400 text-brand ring-1 ring-cyan-400/50 shadow-md shadow-cyan-500/20'
                                  : 'bg-surface border-border-strong text-ink-primary hover:border-cyan-500/50 hover:bg-elevated hover:text-ink-primary'
                              }`}
                            >
                              <span className="font-semibold">{it.materialName || matObj?.name}</span>
                              <span className="font-mono text-[10px] text-ink-amber bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                                {it.amount} {it.unit}/batch
                              </span>
                              <span className="font-mono text-[10px] text-brand">
                                ({itemCalc.finalOrderQtyKg.toFixed(2)} kg{itemCalc.packageCount > 0 ? ` / ${itemCalc.packageCount} ${pkgCfg.unitLabel}` : ''})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-ink-secondary italic">
                      Resep formulasi ini belum memiliki daftar material di Master BOM. Silakan tambahkan material di tab Master BOM.
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-ink-secondary">
                  Untuk menggunakan fitur pemilihan cepat formulasi, buat resep di tab <strong className="text-brand">Master BOM &gt; 1. Hierarki BOM &gt; Resep Formulasi</strong>.
                </p>
              )}
            </div>
          )}

          {/* Material Selection (Autosaved Database) */}
          <div className="sm:col-span-2">
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-medium text-ink-secondary">
                Pilih Material Dibutuhkan (Database Acuan Terhubung)
              </label>
              {recipeItemMatch && (
                <span className="text-[10px] text-brand font-mono font-semibold">
                  ✓ Sesuai Resep: {recipeItemMatch.amount} {recipeItemMatch.unit}/batch ({recipeItemMatch.amountKg.toFixed(4)} kg)
                </span>
              )}
            </div>
            <select
              value={selectedMatId}
              onChange={(e) => setSelectedMatId(e.target.value)}
              required
              className={`w-full bg-elevated border rounded-xl px-3 py-2 text-ink-primary focus:outline-none font-medium ${
                recipeItemMatch ? 'border-cyan-500/70' : 'border-border-strong focus:border-accent-primary'
              }`}
            >
              <option value="">-- Pilih Material dari Database --</option>
              {activeRecipe && activeRecipe.items && activeRecipe.items.length > 0 && (
                <optgroup label={`⭐ Bahan Resep: [${activeRecipe.recipeCode}] ${activeRecipe.recipeName}`}>
                  {activeRecipe.items.map(it => {
                    const m = state.master.materials.find(mat => mat.id === it.materialId);
                    if (!m) return null;
                    return (
                      <option key={`recipe_${it.id}`} value={m.id}>
                        ⭐ {m.code ? `[${m.code}] ` : ''}{m.name} | Resep: {it.amount} {it.unit}/batch ({it.amountKg.toFixed(4)} kg) | {m.source}
                      </option>
                    );
                  })}
                </optgroup>
              )}
              <optgroup label="Daftar Material Database Lengkap">
                {availableMats.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.code ? `[${m.code}] ` : ''}{m.name} | {m.source} - {m.type.toUpperCase()} | Kemasan: {m.packaging} ({m.weightKg.toFixed(4)} kg)
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Batch Count & Supplier */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-medium text-ink-secondary">
                  Jumlah Batch WIP
                </label>
                <label className="inline-flex items-center space-x-1 text-[10px] text-ink-amber cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={roundDecimalBatch}
                    onChange={(e) => setRoundDecimalBatch(e.target.checked)}
                    className="rounded border-border-strong bg-elevated text-amber-500"
                  />
                  <span>Bulatkan desimal ke atas</span>
                </label>
              </div>
              <input
                type="number"
                step="0.0001"
                min="0.0001"
                value={batchCount}
                onChange={(e) => setBatchCount(parseFloat(e.target.value) || 0)}
                required
                className={`w-full bg-elevated border rounded-xl px-3 py-2 text-ink-primary font-mono ${
                  orderCalc.batchWasRoundedUp ? 'border-amber-500/60' : 'border-border-strong'
                }`}
              />
              {orderCalc.batchWasRoundedUp && (
                <span className="mt-1 inline-block text-[10px] font-mono text-ink-amber bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded">
                  Desimal {batchCount} → dibulatkan ke atas: <strong>{effectiveBatchCount} Batch</strong>
                </span>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1">
                Supplier Tujuan
              </label>
              <select
                value={supplier}
                onChange={(e) => setSupplier(e.target.value as MaterialSource)}
                required
                className="w-full bg-elevated border border-border-strong rounded-xl px-3 py-2 text-ink-primary"
              >
                <option value="GDRM">GDRM (Gudang Bahan Baku)</option>
                <option value="Formulasi">Formulasi (Premix / Custom)</option>
              </select>
            </div>
          </div>

          {/* Allowance Penambahan Kebutuhan Order (0%, +3%, +5%, +7%) */}
          <div className="sm:col-span-2 bg-canvas border border-border-subtle rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-[11px] font-bold text-ink-primary">
                  Allowance Kebutuhan Order
                </span>
                {allowancePercent > 0 && selectedMatObj && (
                  <span className="text-[10px] font-mono tabular-nums text-ink-emerald font-semibold">
                    (+{allowanceKg.toFixed(2)} kg dari {orderCalc.afterBatchNeedKg.toFixed(2)} kg →{' '}
                    {theoreticalNeed.toFixed(2)} kg)
                  </span>
                )}
              </div>
              <p className="text-[10px] text-ink-secondary mt-0.5">
                Tambahan toleransi stok (3%, 5%, atau 7%) untuk mengantisipasi susut timbangan/proses sebelum pembulatan kemasan.
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {[0, 3, 5, 7].map(pct => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setAllowancePercent(pct)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition whitespace-nowrap shrink-0 ${
                    allowancePercent === pct
                      ? pct === 0
                        ? 'bg-cyan-600 text-white border-cyan-400 shadow-sm'
                        : 'bg-emerald-600 text-white border-emerald-400 shadow-sm'
                      : 'bg-elevated text-ink-secondary border-border-strong hover:bg-accent hover:text-ink-primary'
                  }`}
                >
                  {pct === 0 ? '0% (Normal)' : `+${pct}%`}
                </button>
              ))}
            </div>
          </div>

          {/* ATURAN PEMBULATAN KE ATAS: KEMASAN CUSTOM / PABRIKASI & BATCH DESIMAL */}
          {selectedMatObj && (
            <div className="sm:col-span-2 bg-gradient-to-r from-tint-amber via-surface to-tint-amber border border-amber-500/35 p-3.5 sm:p-4 rounded-xl space-y-3 shadow-inner">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-amber-500/25 pb-2">
                <div className="flex items-center space-x-2">
                  <div className="p-1 rounded-lg bg-amber-500/20 text-ink-amber">
                    <Package className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-bold text-xs sm:text-sm text-ink-primary flex flex-wrap items-center gap-1.5">
                      <span>
                        Format Kemasan &amp; Pembulatan Order ({selectedMatObj.packaging || activePackUnitLabel})
                      </span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-ink-amber font-mono">
                        {isPackagingRoundingActive ? 'Auto-Round Up Kemasan' : 'Berat Eksak (kg)'}
                      </span>
                    </h4>
                    <p className="text-[11px] text-ink-amber">
                      Jika pesanan memakai kemasan custom / pabrikasi atau batch desimal, kuantitas otomatis dibulatkan ke atas ke satuan utuh.
                    </p>
                  </div>
                </div>

                <label className="inline-flex items-center space-x-2 text-[11px] font-semibold text-ink-primary bg-canvas border border-border-strong px-2.5 py-1.5 rounded-lg cursor-pointer select-none shrink-0">
                  <input
                    type="checkbox"
                    checked={packagingRoundingEnabled}
                    onChange={(e) => setPackagingRoundingEnabled(e.target.checked)}
                    className="rounded border-border-strong bg-elevated text-amber-500"
                  />
                  <span>Bulatkan Kemasan</span>
                </label>
              </div>

              {(packagingRoundingEnabled || isGdrmSolid || isCustomPackSize) && (
                <>
                  {/* Packaging Size Selector: Standard 15/20/25/50 + Native Material Pack + Custom Size */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-semibold text-ink-secondary mr-1">
                      Ukuran Kemasan:
                    </span>
                    {selectedMatPkgConfig.defaultPackSizeKg > 0 &&
                      ![15, 20, 25, 50].includes(selectedMatPkgConfig.defaultPackSizeKg) && (
                        <button
                          key="mat_native_pack"
                          type="button"
                          onClick={() => {
                            setIsCustomPackSize(true);
                            setCustomPackSizeInput(String(selectedMatPkgConfig.defaultPackSizeKg));
                            setPackagingRoundingEnabled(true);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition ${
                            isCustomPackSize &&
                            Math.abs((parseFloat(customPackSizeInput) || 0) - selectedMatPkgConfig.defaultPackSizeKg) < 1e-6
                              ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/30 ring-1 ring-amber-400'
                              : 'bg-elevated text-brand border border-cyan-500/40 hover:bg-accent'
                          }`}
                        >
                          {selectedMatPkgConfig.unitLabel}: {selectedMatPkgConfig.defaultPackSizeKg} kg
                        </button>
                      )}
                    {[15, 20, 25, 50].map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => {
                          setIsCustomPackSize(false);
                          setGdrmBagSize(size);
                          setPackagingRoundingEnabled(true);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition ${
                          !isCustomPackSize && gdrmBagSize === size
                            ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/30 ring-1 ring-amber-400'
                            : 'bg-elevated text-ink-secondary hover:bg-accent'
                        }`}
                      >
                        {size} kg
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomPackSize(true);
                        setPackagingRoundingEnabled(true);
                        if (!customPackSizeInput) {
                          setCustomPackSizeInput(
                            String(selectedMatPkgConfig.defaultPackSizeKg > 0 ? selectedMatPkgConfig.defaultPackSizeKg : 10)
                          );
                        }
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                        isCustomPackSize
                          ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/30'
                          : 'bg-elevated text-ink-secondary hover:bg-accent'
                      }`}
                    >
                      Custom (kg)
                    </button>

                    {isCustomPackSize && (
                      <div className="flex items-center space-x-1 ml-1">
                        <input
                          type="number"
                          step="0.0001"
                          min="0.0001"
                          value={customPackSizeInput}
                          onChange={(e) => setCustomPackSizeInput(e.target.value)}
                          placeholder="kg/kemasan"
                          className="w-24 bg-canvas border border-cyan-500/50 rounded-lg px-2 py-1 text-xs font-mono text-brand font-bold"
                        />
                        <span className="text-[10px] text-ink-secondary font-mono">
                          kg / {activePackUnitLabel}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Metrics: Teoretis vs Kemasan vs Pembulatan vs Form Order */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
                    <div className="bg-canvas p-2.5 rounded-lg border border-border-subtle">
                      <span className="text-[10px] text-ink-secondary block mb-0.5">
                        Kebutuhan {allowancePercent > 0 ? `(+${allowancePercent}% Allowance)` : 'Awal'}:
                      </span>
                      <span className="font-mono font-bold text-ink-primary text-xs sm:text-sm">
                        {theoreticalNeed.toFixed(4)} <span className="text-[10px] text-ink-muted">kg</span>
                      </span>
                      <span className="text-[10px] text-ink-muted block">
                        {allowancePercent > 0
                          ? `Dasar ${orderCalc.afterBatchNeedKg.toFixed(2)} kg + ${allowanceKg.toFixed(2)} kg`
                          : `(${batchCount} batch${orderCalc.batchWasRoundedUp ? ` → ${effectiveBatchCount} bulat` : ''})`}
                      </span>
                    </div>

                    <div className="bg-canvas p-2.5 rounded-lg border border-border-subtle">
                      <span className="text-[10px] text-ink-secondary block mb-0.5">Satuan Kemasan:</span>
                      <span className="font-mono font-bold text-ink-amber text-xs sm:text-sm">
                        {activePackSizeKg} <span className="text-[10px] text-ink-muted">kg / {activePackUnitLabel}</span>
                      </span>
                      <span className="text-[10px] text-amber-500/90 block">
                        {selectedMatPkgConfig.isCustomPackaging || isCustomPackSize ? 'Kemasan Custom' : 'Kemasan Standar'}
                      </span>
                    </div>

                    <div className="bg-canvas p-2.5 rounded-lg border border-border-subtle">
                      <span className="text-[10px] text-ink-secondary block mb-0.5">Pembulatan ke Atas:</span>
                      <span className="font-mono font-bold text-brand text-xs sm:text-sm">
                        {bagCount} <span className="text-[10px] text-ink-muted">{activePackUnitLabel} Utuh</span>
                      </span>
                      <span className="text-[10px] text-ink-emerald block">
                        Surplus: +{surplusQty.toFixed(2)} kg
                      </span>
                    </div>

                    <div className="bg-gradient-to-br from-tint-cyan to-surface p-2.5 rounded-lg border border-cyan-500/40">
                      <span className="text-[10px] text-brand font-semibold block mb-0.5">Form Order Dikirim:</span>
                      <span className="font-mono font-bold text-brand text-sm sm:text-base">
                        {roundedOrderQty.toFixed(4)} <span className="text-[10px] text-ink-secondary">kg</span>
                      </span>
                      <span className="text-[10px] text-brand block">Otomatis Disesuaikan</span>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Total Qty (Autofill with manual edit capability) */}
          <div className={isPackagingRoundingActive || orderCalc.batchWasRoundedUp || orderCalc.qtyWasRoundedUp ? "sm:col-span-2" : ""}>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[11px] font-medium text-ink-secondary">
                {isPackagingRoundingActive
                  ? `Qty Form Order Resmi Dikirim ke ${supplier} (kg)`
                  : 'Qty Total Permintaan (kg)'}
              </label>
              <span className="text-[10px] text-brand font-mono">
                {isPackagingRoundingActive
                  ? `(Dibulatkan: ${bagCount} ${activePackUnitLabel} @ ${activePackSizeKg} kg${allowancePercent > 0 ? `, incl. +${allowancePercent}%` : ''} = ${roundedOrderQty.toFixed(4)} kg)`
                  : selectedMatObj
                  ? `(Basis: ${unitWeight.toFixed(4)} kg × ${effectiveBatchCount}${orderCalc.batchWasRoundedUp ? ` [bulat dr ${batchCount}]` : ''}${allowancePercent > 0 ? ` + Allowance ${allowancePercent}%` : ''})`
                  : ''}
              </span>
            </div>
            <input
              type="number"
              step="0.0001"
              required
              value={totalQty}
              onChange={(e) => setTotalQty(e.target.value)}
              placeholder="0.0000"
              className={`w-full bg-elevated border rounded-xl px-3 py-2 text-ink-primary font-mono font-bold focus:outline-none ${
                isPackagingRoundingActive || orderCalc.batchWasRoundedUp || orderCalc.qtyWasRoundedUp
                  ? 'border-amber-500/50 text-brand text-sm'
                  : 'border-border-strong text-brand text-xs focus:border-accent-primary'
              }`}
            />
            {(isPackagingRoundingActive || orderCalc.batchWasRoundedUp || orderCalc.qtyWasRoundedUp || allowancePercent > 0) && (
              <p className="text-[10px] text-ink-amber mt-1">
                ✓ Kalkulasi order:
                {orderCalc.batchWasRoundedUp ? ` Batch ${batchCount} → ${effectiveBatchCount}` : ''}
                {allowancePercent > 0 ? ` • Allowance +${allowancePercent}% (+${allowanceKg.toFixed(2)} kg)` : ''}
                {isPackagingRoundingActive
                  ? ` • Bulat ${bagCount} ${activePackUnitLabel} @ ${activePackSizeKg} kg`
                  : orderCalc.qtyWasRoundedUp
                  ? ` • Bulat atas ${orderCalc.needWithAllowanceKg.toFixed(4)} → ${roundedOrderQty} kg`
                  : ''}.
                {surplusQty > 0 ? ` Selisih pembulatan +${surplusQty.toFixed(4)} kg dicatat sebagai surplus stok saat diterima.` : ''}
              </p>
            )}
          </div>

          {/* Notes */}
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-medium text-ink-secondary mb-1">
              Catatan Permintaan (Shift / Line Produksi)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Kebutuhan Shift 1 Line Wafer Ekspor KITE"
              className="w-full bg-elevated border border-border-strong rounded-xl px-3 py-2 text-ink-primary placeholder:text-ink-muted"
            />
          </div>

          {/* Action CTAs: Step 1 Masukkan ke Keranjang & Opsi Kirim Langsung */}
          <div className="sm:col-span-2 pt-2 flex flex-col sm:flex-row items-center gap-2.5">
            <button
              type="submit"
              className="w-full sm:flex-1 py-2.5 px-4 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-semibold rounded-xl text-xs shadow-lg shadow-cyan-600/25 transition flex items-center justify-center space-x-2 active:scale-95 border border-cyan-400/30"
            >
              <ShoppingCart className="w-4 h-4 text-brand" />
              <span>1. Masukkan ke Keranjang untuk Crosscheck</span>
              {cartItems.length > 0 && (
                <span className="ml-1.5 px-2 py-0.5 rounded-full text-[10px] bg-white/20 text-ink-primary font-mono font-bold">
                  {cartItems.length} di keranjang
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleDirectSend}
              className="w-full sm:w-auto py-2.5 px-4 bg-elevated hover:bg-accent border border-border-strong text-ink-secondary hover:text-ink-primary rounded-xl text-xs font-medium transition flex items-center justify-center space-x-1.5 active:scale-95"
              title="Kirim permintaan 1 item ini langsung tanpa memasukkan ke keranjang"
            >
              <Send className="w-3.5 h-3.5 text-ink-secondary" />
              <span>Kirim Langsung</span>
            </button>
          </div>
        </form>
        )}
      </div>

      {/* STEP 2: KERANJANG PERMINTAAN MATERIAL & CROSSCHECK SECTION */}
      <div className="bg-surface border border-border-subtle rounded-2xl overflow-hidden shadow-xl">
        {/* Cart Header */}
        <div className="p-4 border-b border-border-subtle flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-gradient-to-r from-surface via-surface to-tint-cyan">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-xl bg-cyan-500/10 text-brand border border-cyan-500/20">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-bold text-sm text-ink-primary">Keranjang Permintaan Material</h3>
                <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                  cartItems.length > 0
                    ? 'bg-cyan-500/20 text-brand border border-cyan-500/30'
                    : 'bg-elevated text-ink-secondary'
                }`}>
                  {cartItems.length} Item Siap Di-Crosscheck
                </span>
              </div>
              <p className="text-[11px] text-ink-secondary">
                Tampung dan crosscheck seluruh pesanan material antar SKU & WIP sebelum dikirim resmi ke gudang.
              </p>
            </div>
          </div>

          {/* Quick Cart Actions (Dipisah Per Line Produksi, Supplier & Jenis WIP) */}
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
            {cartItems.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handlePrintAllSlipsBySupplier}
                  disabled={isBatchPrintingPdf}
                  className="px-3.5 py-1.5 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white rounded-xl text-xs font-bold border border-cyan-400/40 shadow-md shadow-cyan-600/20 transition flex items-center space-x-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
                  title="Kelompokkan item berdasarkan Line Produksi, supplier, dan jenis WIP lalu unduh file PDF terpisah (otomatis lanjut ke lembar berikutnya jika >10 item)"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>
                    {isBatchPrintingPdf
                      ? 'Mencetak Slip...'
                      : cartItemsBySlipGroup.length > 1
                      ? `Cetak ${cartItemsBySlipGroup.length} Slip PDF (Line, Supplier & WIP)`
                      : `Cetak Slip PDF (${cartItemsBySlipGroup[0]?.lineName || 'Line'} • ${cartItemsBySlipGroup[0]?.supplier || 'GDRM'} • ${cartItemsBySlipGroup[0]?.wipName || 'WIP'})`}
                  </span>
                </button>
                {cartItemsBySlipGroup.map(group => (
                  <button
                    key={group.key}
                    type="button"
                    onClick={() => handlePrintCart(group.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition flex items-center space-x-1.5 whitespace-nowrap shrink-0 ${
                      group.supplier === 'GDRM'
                        ? 'bg-amber-500/20 hover:bg-amber-500/30 text-ink-amber border-amber-500/40'
                        : 'bg-purple-500/20 hover:bg-purple-500/30 text-ink-purple border-purple-500/40'
                    }`}
                    title={`Pratinjau & atur Slip Bon Permintaan RM & PM untuk ${group.lineName} — ${group.supplier} — WIP ${group.wipName} (${group.items.length} item, ${group.pageCount} lembar A4)`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>
                      {group.lineName} • {group.supplier} • {group.wipName} ({group.items.length}
                      {group.pageCount > 1 ? ` • ${group.pageCount} lbr` : ''})
                    </span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleClearCart}
                  className="px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-ink-rose rounded-xl text-xs font-medium border border-rose-500/20 transition flex items-center space-x-1.5 whitespace-nowrap shrink-0"
                  title="Kosongkan seluruh item dari keranjang"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Kosongkan</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Cart Summary Metrics Strip */}
        {cartItems.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 sm:p-4 bg-canvas border-b border-border-subtle text-xs">
            <div className="bg-surface p-2.5 rounded-xl border border-border-subtle">
              <span className="text-[10px] text-ink-secondary block mb-0.5">Total Item Permintaan:</span>
              <span className="font-mono font-bold text-ink-primary text-sm sm:text-base">
                {cartItems.length} <span className="text-[10px] text-ink-secondary font-normal">Material</span>
              </span>
              <span className="text-[10px] text-ink-muted block">Antrean Crosscheck</span>
            </div>

            <div className="bg-surface p-2.5 rounded-xl border border-border-subtle">
              <span className="text-[10px] text-ink-secondary block mb-0.5">Total Tonase Form Order:</span>
              <span className="font-mono font-bold text-brand text-sm sm:text-base">
                {totalCartQty.toFixed(2)} <span className="text-[10px] text-ink-secondary">kg</span>
              </span>
              <span className="text-[10px] text-ink-muted block">
                Teoretis: {totalCartTheoretical.toFixed(2)} kg
              </span>
            </div>

            <div className="bg-surface p-2.5 rounded-xl border border-border-subtle">
              <span className="text-[10px] text-ink-secondary block mb-0.5">Pesanan Supplier GDRM:</span>
              <span className="font-mono font-bold text-ink-amber text-sm sm:text-base">
                {totalGdrmBags} <span className="text-[10px] text-ink-secondary">Zak</span>
              </span>
              <span className="text-[10px] text-amber-500/80 block">
                {gdrmCartItems.length} Item (Surplus: +{totalCartSurplus.toFixed(1)} kg)
              </span>
            </div>

            <div className="bg-surface p-2.5 rounded-xl border border-border-subtle">
              <span className="text-[10px] text-ink-secondary block mb-0.5">Pesanan Formulasi:</span>
              <span className="font-mono font-bold text-ink-purple text-sm sm:text-base">
                {formulasiCartItems.length} <span className="text-[10px] text-ink-secondary">Item</span>
              </span>
              <span className="text-[10px] text-ink-purple block">
                {formulasiCartItems.reduce((acc, curr) => acc + curr.qty, 0).toFixed(2)} kg Premix
              </span>
            </div>
          </div>
        )}

        {/* Cart Items Table (Dikelompokkan Per Line Produksi, Supplier & Jenis WIP untuk Slip PDF Terpisah) */}
        {cartItems.length > 0 ? (
          <div className="divide-y divide-border-subtle">
            {cartItemsBySlipGroup.map((group, groupIdx) => (
              <div key={group.key}>
                {/* Line Produksi + Supplier + WIP Group Sub-header */}
                <div className="px-4 py-2.5 bg-canvas flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold border font-mono ${
                        group.supplier === 'GDRM'
                          ? 'bg-amber-500/20 text-ink-amber border-amber-500/40'
                          : 'bg-purple-500/20 text-ink-purple border-purple-500/40'
                      }`}
                    >
                      SLIP #{groupIdx + 1} • {group.lineName.toUpperCase()} • SUPPLIER {group.supplier.toUpperCase()} • WIP:{' '}
                      {group.wipName.toUpperCase()}
                    </span>
                    <span className="text-[11px] text-ink-secondary font-mono">
                      {group.items.length} Item ({group.pageCount} Lembar A4 @ 10 baris) •{' '}
                      {group.totalQty.toFixed(2)} kg
                      {group.totalBags > 0 ? ` (${group.totalBags} Zak)` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handlePrintCart(group.key)}
                    className="px-2.5 py-1 rounded-lg bg-elevated hover:bg-accent text-brand border border-border-strong text-[11px] font-semibold flex items-center space-x-1.5 transition whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-3 h-3" />
                    <span>
                      Pratinjau &amp; Cetak ({group.lineName} • {group.supplier} • {group.wipName})
                    </span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-elevated text-[11px] font-semibold text-ink-secondary border-b border-border-subtle">
                        <th className="py-2.5 px-3">No</th>
                        <th className="py-2.5 px-3">Material &amp; Kode</th>
                        <th className="py-2.5 px-3">Tujuan (SKU &amp; WIP)</th>
                        <th className="py-2.5 px-3 text-center">Batch</th>
                        <th className="py-2.5 px-3">Supplier &amp; Kemasan</th>
                        <th className="py-2.5 px-3 text-right">Qty Form Order (kg)</th>
                        <th className="py-2.5 px-3 text-right">Saldo Saat Ini</th>
                        <th className="py-2.5 px-3">Catatan</th>
                        <th className="py-2.5 px-3 text-center">Hapus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {group.items.map((item, index) => {
                        const sheetNum = Math.floor(index / REQUEST_SLIP_ROWS_PER_PAGE) + 1;
                        return (
                        <tr key={item.id} className="hover:bg-elevated transition">
                          <td className="py-3 px-3 font-mono text-ink-secondary">
                            <div className="flex items-center space-x-1">
                              <span>#{index + 1}</span>
                              {group.items.length > REQUEST_SLIP_ROWS_PER_PAGE && (
                                <span className="px-1 py-0.2 rounded text-[9px] bg-cyan-500/15 text-brand border border-cyan-500/30">
                                  Lbr {sheetNum}
                                </span>
                              )}
                            </div>
                            <span className="block text-[9px] text-ink-muted">{item.addedAt}</span>
                          </td>
                          <td className="py-3 px-3">
                            <span className="font-bold text-ink-primary block">{item.materialName}</span>
                            <span className="text-[10px] text-brand font-mono">
                              {item.materialCode || item.materialId} • {item.materialType.toUpperCase()}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center space-x-1">
                              <span className="font-medium text-ink-primary">{item.skuName}</span>
                              {item.isKite ? (
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/20 text-ink-amber font-mono">
                                  KITE
                                </span>
                              ) : (
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-elevated text-ink-secondary font-mono">
                                  DOM
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-ink-amber block">
                              WIP: {item.wipName} · <strong className="text-ink-emerald">{group.lineName}</strong>
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center font-mono text-ink-secondary">
                            {Number.isInteger(item.batch) ? item.batch : item.batch.toFixed(2)}
                          </td>
                          <td className="py-3 px-3">
                            <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              item.supplier === 'GDRM'
                                ? 'bg-amber-500/15 text-ink-amber border-amber-500/30'
                                : 'bg-purple-500/15 text-ink-purple border-purple-500/30'
                            }`}>
                              {item.supplier}
                            </span>
                            {item.packageCount && item.packageSizeKg && (() => {
                              const matObj = state.master.materials.find(m => m.id === item.materialId);
                              const uLbl = detectMaterialPackageConfig(matObj).unitLabel || 'Zak';
                              return (
                                <span className="block text-[10px] text-ink-amber font-mono font-medium mt-0.5">
                                  {item.packageCount} {uLbl} @ {item.packageSizeKg} kg
                                </span>
                              );
                            })()}
                          </td>
                          <td className="py-3 px-3 text-right font-mono">
                            <span className="font-bold text-brand text-xs block">
                              {item.qty.toFixed(4)} kg
                            </span>
                            {item.allowancePercent && item.allowancePercent > 0 ? (
                              <span className="text-[9px] text-ink-emerald block font-semibold">
                                Incl. Allowance +{item.allowancePercent}%
                              </span>
                            ) : null}
                            {item.surplusKg ? (
                              <span className="text-[9px] text-ink-emerald block font-normal">
                                +{item.surplusKg.toFixed(2)} kg (Kemasan)
                              </span>
                            ) : (
                              <span className="text-[9px] text-ink-muted block font-normal">
                                Acuan Batch
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-ink-secondary">
                            {item.saldoAwal.toFixed(2)} kg
                          </td>
                          <td className="py-3 px-3 text-[11px] text-ink-secondary max-w-[140px] truncate" title={item.notes || '-'}>
                            {item.notes || '-'}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveFromCart(item.id)}
                              className="p-1.5 text-ink-secondary hover:text-ink-rose hover:bg-rose-500/10 rounded-lg transition"
                              title="Hapus dari keranjang"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-8 px-4 text-center">
            <div className="w-10 h-10 rounded-full bg-elevated text-ink-muted flex items-center justify-center mx-auto mb-2">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold text-ink-secondary mb-0.5">Keranjang Permintaan Masih Kosong</p>
            <p className="text-[11px] text-ink-muted max-w-md mx-auto">
              Pilih SKU, WIP, dan Material pada formulir di atas lalu klik tombol <strong className="text-brand">"1. Masukkan ke Keranjang untuk Crosscheck"</strong> untuk menampung seluruh daftar belanja material sebelum diajukan resmi ke gudang.
            </p>
          </div>
        )}

        {/* Bottom Cart Verification Strip & Submit All Action */}
        {cartItems.length > 0 && (
          <div className="p-4 bg-canvas border-t border-border-subtle flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center space-x-2 text-ink-secondary text-xs">
              <ShieldCheck className="w-4 h-4 text-ink-emerald flex-shrink-0" />
              <span>
                Langkah Verifikasi: Pastikan item, bobot batch, dan supplier telah sesuai sebelum mengklik tombol kirim.
              </span>
            </div>

            <button
              type="button"
              onClick={handleOpenCrosscheckModal}
              className="w-full sm:w-auto px-6 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold rounded-xl text-xs shadow-lg shadow-emerald-600/30 transition flex items-center justify-center space-x-2 active:scale-95 border border-emerald-400/30"
            >
              <Send className="w-4 h-4" />
              <span>2. Kirim Semua Permintaan Material ({cartItems.length} Item)</span>
            </button>
          </div>
        )}
      </div>

      {/* History Table */}
      <div className="bg-surface border border-border-subtle rounded-2xl overflow-hidden shadow-xl">
        <div className="p-4 border-b border-border-subtle flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-2.5">
            <div className="p-1.5 rounded-lg bg-amber-500/10 text-ink-amber">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-ink-primary">History Permintaan Material</h3>
              {filteredRequests.length > 0 && (
                <p className="text-[11px] text-ink-secondary font-mono tabular-nums mt-0.5">
                  {filteredRequests.length} permintaan • {historyRoundingSummary.roundedCount} dengan{' '}
                  <span className="text-ink-amber font-semibold">Rounding Applied</span> (Total selisih:{' '}
                  <span className="text-ink-amber font-semibold">
                    +{formatKgCompact(historyRoundingSummary.totalDeltaKg)} kg
                  </span>
                  )
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
            {filteredRequests.length > 0 && (
              <button
                type="button"
                onClick={handleExportHistoryCsv}
                className="px-3 py-1.5 bg-elevated hover:bg-accent text-ink-primary border border-border-strong rounded-xl text-xs font-semibold transition flex items-center space-x-1.5"
                title="Unduh Laporan Riwayat Permintaan Material (termasuk kolom Rounding Applied) dalam format CSV"
              >
                <Download className="w-3.5 h-3.5 text-ink-emerald" />
                <span>Export CSV</span>
              </button>
            )}
            {filteredRequests.some(r => r.status !== 'Received') && (
              <button
                type="button"
                onClick={() =>
                  handlePrintPendingHistoryBySupplier(
                    filteredRequests.filter(r => r.status !== 'Received')
                  )
                }
                disabled={isBatchPrintingPdf}
                className="px-3 py-1.5 bg-cyan-600/20 hover:bg-cyan-600/30 text-brand border border-cyan-500/40 rounded-xl text-xs font-semibold transition flex items-center space-x-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
                title="Cetak semua permintaan berstatus Menunggu dalam file PDF terpisah per Line Produksi, Supplier & WIP"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak Slip Pending (Per Line, Supplier &amp; WIP)</span>
              </button>
            )}
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-ink-secondary absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchHistory}
                onChange={(e) => setSearchHistory(e.target.value)}
                placeholder="Cari no req, line, atau material..."
                className="w-full bg-elevated border border-border-strong rounded-xl pl-8 pr-3 py-1.5 text-xs text-ink-primary placeholder:text-ink-muted"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-elevated text-[11px] font-semibold text-ink-secondary border-b border-border-subtle">
                <th className="py-2.5 px-3">No. Req / Tanggal</th>
                <th className="py-2.5 px-3">SKU &amp; Line Produksi</th>
                <th className="py-2.5 px-3">WIP Terkait</th>
                <th className="py-2.5 px-3">Nama Material</th>
                <th className="py-2.5 px-3 text-right">Qty Form Order (kg)</th>
                <th className="py-2.5 px-3 min-w-[200px]">Rounding Applied</th>
                <th className="py-2.5 px-3 text-right">Saldo Awal</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-3 text-center">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle text-xs">
              {filteredRequests.length > 0 ? (
                filteredRequests.map((req, idx) => {
                  const sObj = state.master.skus.find(s => s.id === req.skuId);
                  const wObj = state.master.wips.find(w => w.id === req.wipId);
                  const mObj = state.master.materials.find(m => m.id === req.materialId);
                  const reqLine = resolveProductionLineForItem(state, {
                    explicitLineId: req.lineId,
                    explicitLineName: req.lineName,
                    skuId: req.skuId,
                    wipId: req.wipId
                  });
                  const rounding = getRoundingAppliedInfo(req, mObj);

                  return (
                    <tr key={`${req.id}_${idx}`} className="hover:bg-elevated transition">
                      <td className="py-3 px-3">
                        <div className="flex items-center space-x-1.5">
                          <span className="font-mono font-semibold text-ink-primary block">{req.requestNumber}</span>
                          <span className="px-1.5 py-0.2 rounded text-[9px] bg-sky-500/20 text-ink-sky border border-sky-500/40 font-bold font-mono">
                            Shift {req.shift || 1}
                          </span>
                        </div>
                        <span className="text-[10px] text-ink-secondary">{req.date}</span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-medium text-ink-primary block">{sObj ? sObj.name : '-'}</span>
                        <span className={`text-[10px] ${sObj?.isKite ? 'text-ink-amber font-semibold' : 'text-ink-secondary'}`}>
                          {sObj?.isKite ? 'Ekspor KITE' : 'Domestik'} ·{' '}
                          <strong className="text-ink-emerald font-mono">{reqLine.lineName}</strong>
                        </span>
                      </td>
                      <td className="py-3 px-3 text-ink-secondary">
                        {wObj ? wObj.name : '-'}
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-medium text-ink-primary block">{mObj ? mObj.name : '-'}</span>
                        <span className="text-[10px] text-brand">Supplier: {req.supplier}</span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span className="font-bold text-brand block text-xs">
                          {req.qty.toFixed(4)} kg
                        </span>
                        {req.allowancePercent && req.allowancePercent > 0 ? (
                          <span className="inline-block px-1.5 py-0.2 rounded text-[9px] bg-emerald-500/15 text-ink-emerald border border-emerald-500/30 font-semibold mt-0.5 mr-1">
                            Allowance +{req.allowancePercent}%
                          </span>
                        ) : null}
                        {req.packageCount && req.packageSizeKg ? (
                          <span className="inline-block px-1.5 py-0.2 rounded text-[9px] bg-amber-500/20 text-ink-amber border border-amber-500/30 font-semibold mt-0.5">
                            {req.packageCount} {detectMaterialPackageConfig(mObj).unitLabel} @ {req.packageSizeKg} kg
                          </span>
                        ) : (
                          <span className="block text-[10px] text-ink-secondary font-normal">
                            {Number.isInteger(req.batch) ? req.batch : req.batch.toFixed(4)} batch
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3" title={rounding.detailNote}>
                        {rounding.hasRounding ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold tabular-nums bg-amber-500/15 text-ink-amber border border-amber-500/30">
                              +{formatKgCompact(rounding.deltaKg)} kg
                            </span>
                            <span className="block text-[10px] font-mono tabular-nums text-ink-secondary">
                              Aktual: {formatKgCompact(rounding.actualKg)} kg → Bulat: {formatKgCompact(rounding.roundedKg)} kg
                            </span>
                            <span className="block text-[10px] text-ink-amber">
                              {rounding.reasonTag}
                            </span>
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono tabular-nums bg-elevated text-ink-secondary border border-border-strong">
                              Tidak ada (0.00 kg)
                            </span>
                            <span className="block text-[10px] font-mono tabular-nums text-ink-muted">
                              Aktual = Order ({formatKgCompact(rounding.roundedKg)} kg)
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-ink-secondary">
                        {req.saldoAwal.toFixed(4)} kg
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className={`px-2 py-0.5 rounded text-[10px] border font-medium ${
                          req.status === 'Received'
                            ? 'bg-emerald-500/15 text-ink-emerald border-emerald-500/30'
                            : 'bg-amber-500/15 text-ink-amber border-amber-500/30'
                        }`}>
                          {req.status === 'Received' ? 'Diterima' : 'Menunggu'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <div className="flex items-center justify-center space-x-1.5">
                          <button
                            type="button"
                            onClick={() => handlePrintHistoryRequest(req)}
                            className="p-1.5 bg-cyan-600/15 hover:bg-cyan-600/30 border border-cyan-500/30 text-brand rounded-lg transition active:scale-95"
                            title={`Cetak Slip PDF & QR untuk ${req.requestNumber}`}
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          {req.status !== 'Received' ? (
                            <button
                              onClick={() => onJumpToReceive(req)}
                              className="px-2.5 py-1 bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-ink-emerald rounded-lg text-[10px] font-semibold transition active:scale-95 inline-flex items-center space-x-1"
                            >
                              <span>Terima</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          ) : (
                            <span className="text-[10px] text-ink-muted flex items-center justify-center space-x-1">
                              <CheckCircle className="w-3 h-3 text-emerald-500" />
                              <span>Selesai</span>
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-ink-muted text-xs">
                    Belum ada riwayat permintaan material. Silakan buat permintaan melalui formulir di atas.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL VERIFIKASI & CROSSCHECK PENGIRIMAN MATERIAL */}
      {isCrosscheckModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-fadeIn">
          <div className="bg-surface border border-border-strong rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-border-subtle flex items-center justify-between bg-gradient-to-r from-surface via-elevated to-tint-cyan">
              <div className="flex items-center space-x-3">
                <div className="p-2 rounded-xl bg-cyan-500/20 text-brand border border-cyan-500/30">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base text-ink-primary">
                    Verifikasi & Crosscheck Pesanan Material
                  </h3>
                  <p className="text-[11px] text-ink-secondary">
                    Cek dan pastikan seluruh item ({cartItems.length} item) sebelum pesanan disubmit resmi ke gudang.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCrosscheckModalOpen(false)}
                className="p-1.5 text-ink-secondary hover:text-ink-primary hover:bg-elevated rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content - Scrollable List */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
              {/* Summary Metric Chips */}
              <div className="grid grid-cols-3 gap-2 p-3 bg-canvas rounded-xl border border-border-subtle text-center">
                <div>
                  <span className="text-[10px] text-ink-secondary block">Total Item</span>
                  <span className="font-mono font-bold text-ink-primary text-sm">{cartItems.length} Material</span>
                </div>
                <div>
                  <span className="text-[10px] text-ink-secondary block">Total Berat Kirim</span>
                  <span className="font-mono font-bold text-brand text-sm">{totalCartQty.toFixed(2)} kg</span>
                </div>
                <div>
                  <span className="text-[10px] text-ink-secondary block">Supplier</span>
                  <span className="font-mono font-bold text-ink-amber text-xs">
                    {gdrmCartItems.length} GDRM / {formulasiCartItems.length} Formulasi
                  </span>
                </div>
              </div>

              {/* Items List Preview */}
              <div>
                <h4 className="font-bold text-ink-primary mb-2 flex items-center justify-between">
                  <span>Daftar Material yang Akan Diajukan:</span>
                  <span className="text-[11px] text-ink-secondary font-normal">Periksa kesesuaian SKU & WIP</span>
                </h4>
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {cartItems.map((item, idx) => (
                    <div
                      key={item.id}
                      className="p-3 bg-elevated hover:bg-elevated border border-border-strong rounded-xl flex items-center justify-between gap-3 transition"
                    >
                      <div className="flex items-center space-x-2.5 min-w-0">
                        <span className="font-mono font-bold text-ink-secondary text-xs flex-shrink-0">
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center space-x-1.5">
                            <span className="font-bold text-ink-primary truncate">{item.materialName}</span>
                            <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono ${
                              item.supplier === 'GDRM'
                                ? 'bg-amber-500/20 text-ink-amber'
                                : 'bg-purple-500/20 text-ink-purple'
                            }`}>
                              {item.supplier}
                            </span>
                            {(item.allowancePercent ?? 0) > 0 && (
                              <span className="text-[9px] px-1.5 py-0.2 rounded font-mono bg-cyan-500/15 text-brand border border-cyan-500/30">
                                +{item.allowancePercent}%
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-ink-secondary block truncate">
                            Untuk: <strong className="text-ink-secondary">{item.skuName}</strong> ({item.wipName})
                          </span>
                          {item.notes && (
                            <span className="text-[10px] text-ink-muted italic block truncate">
                              Catatan: {item.notes}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="text-right flex-shrink-0">
                        <span className="font-mono font-bold text-brand block text-xs sm:text-sm">
                          {item.qty.toFixed(2)} kg
                        </span>
                        {item.packageCount && item.packageSizeKg ? (() => {
                          const matObj = state.master.materials.find(m => m.id === item.materialId);
                          const uLbl = detectMaterialPackageConfig(matObj).unitLabel || 'Zak';
                          return (
                            <span className="text-[9px] font-mono text-ink-amber block">
                              {item.packageCount} {uLbl} @ {item.packageSizeKg} kg
                            </span>
                          );
                        })() : (
                          <span className="text-[9px] text-ink-secondary block">
                            {Number.isInteger(item.batch) ? item.batch : item.batch.toFixed(2)} Batch
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Operator Verification Checklist */}
              <div
                onClick={() => setIsCrosscheckVerified(!isCrosscheckVerified)}
                className={`p-3.5 rounded-xl border cursor-pointer transition flex items-start space-x-3 ${
                  isCrosscheckVerified
                    ? 'bg-tint-emerald border-emerald-500/50 text-ink-emerald'
                    : 'bg-canvas border-border-subtle text-ink-secondary hover:border-border-strong'
                }`}
              >
                <div className="mt-0.5">
                  {isCrosscheckVerified ? (
                    <CheckSquare className="w-5 h-5 text-ink-emerald" />
                  ) : (
                    <Square className="w-5 h-5 text-ink-muted" />
                  )}
                </div>
                <div>
                  <span className="font-bold block text-xs text-ink-primary">
                    Konfirmasi & Verifikasi Pesanan Operator
                  </span>
                  <p className="text-[11px] text-ink-secondary leading-relaxed mt-0.5">
                    Saya menyatakan telah mencocokkan jumlah material, target SKU/WIP, dan pembulatan kemasan pabrikasi GDRM dengan kebutuhan jadwal produksi shift berjalan.
                  </p>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-border-subtle bg-canvas flex flex-col-reverse sm:flex-row items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handlePrintAllSlipsBySupplier}
                  disabled={isBatchPrintingPdf}
                  className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-cyan-600 hover:bg-cyan-500 border border-cyan-400/40 transition flex items-center justify-center space-x-1.5 disabled:opacity-50"
                >
                  <Printer className="w-4 h-4" />
                  <span>
                    {cartItemsBySlipGroup.length > 1
                      ? `Unduh ${cartItemsBySlipGroup.length} Slip PDF (Line, Supplier & WIP)`
                      : `Unduh Slip PDF (${cartItemsBySlipGroup[0]?.lineName || 'Line'} • ${cartItemsBySlipGroup[0]?.supplier || 'GDRM'} • ${cartItemsBySlipGroup[0]?.wipName || 'WIP'})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintCart(cartItemsBySlipGroup[0]?.key)}
                  className="px-3 py-2.5 rounded-xl text-xs font-semibold text-brand hover:text-ink-primary bg-cyan-600/15 hover:bg-cyan-600/30 border border-cyan-500/40 transition"
                >
                  Pratinjau
                </button>
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-center gap-2.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setIsCrosscheckModalOpen(false)}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-semibold text-ink-secondary hover:text-ink-primary hover:bg-elevated border border-border-strong transition"
                >
                  Kembali & Periksa Keranjang
                </button>

                <button
                  type="button"
                  onClick={handleConfirmAndSendAll}
                  disabled={!isCrosscheckVerified}
                  className={`w-full sm:w-auto px-6 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-2 shadow-lg ${
                    isCrosscheckVerified
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-emerald-600/30 active:scale-95 border border-emerald-400/40'
                      : 'bg-elevated text-ink-muted cursor-not-allowed border border-border-subtle'
                  }`}
                >
                  <Send className="w-4 h-4" />
                  <span>Kirim Semua Permintaan ({cartItems.length} Item)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CETAK SLIP PDF FORMAT BON PERMINTAAN RM & PM */}
      <RequestSlipPdfModal
        isOpen={isSlipPdfModalOpen}
        onClose={() => {
          setIsSlipPdfModalOpen(false);
          setSlipModalCustomItems(null);
          setSlipModalRequestNumbers(undefined);
          setSlipModalGroupKey(undefined);
        }}
        state={state}
        cartItems={slipModalCustomItems || cartItems}
        initialGroupKey={slipModalGroupKey}
        initialSupplier={slipModalSupplier}
        requestNumbers={slipModalRequestNumbers}
        onPreviewQrDetail={data => setActiveQrDetailData(data)}
        showToast={showToast}
      />

      {/* MODAL DETAIL PERMINTAAN MATERIAL DARI QR SLIP */}
      {activeQrDetailData && (() => {
        const matchedRequests = state.transactions.requests.filter(req => {
          if (activeQrDetailData.requestNumbers.includes(req.requestNumber)) return true;
          if (activeQrDetailData.supplier && req.supplier !== activeQrDetailData.supplier) return false;
          const mat = state.master.materials.find(m => m.id === req.materialId);
          return activeQrDetailData.items.some(
            it =>
              (mat?.code && it.code.toLowerCase() === mat.code.toLowerCase()) ||
              (mat?.name && it.code.toLowerCase() === mat.name.toLowerCase())
          );
        });

        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-fadeIn">
            <div className="bg-surface border border-cyan-500/40 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
              <div className="p-4 border-b border-border-subtle flex items-center justify-between bg-gradient-to-r from-surface via-elevated to-tint-cyan">
                <div>
                  <h3 className="font-bold text-sm sm:text-base text-ink-primary flex items-center space-x-2">
                    <FileText className="w-4 h-4 text-brand" />
                    <span>Detail Permintaan Material (QR Slip)</span>
                  </h3>
                  <p className="text-[11px] text-ink-secondary font-mono mt-0.5">
                    Bon: {activeQrDetailData.bonNumber}
                    {activeQrDetailData.lineName ? ` • Line: ${activeQrDetailData.lineName}` : ''} • Supplier: {activeQrDetailData.supplier || '-'}
                    {activeQrDetailData.wipName ? ` • WIP: ${activeQrDetailData.wipName}` : ''}
                    {activeQrDetailData.pageInfo ? ` • Lembar ${activeQrDetailData.pageInfo}` : ''} • Tanggal:{' '}
                    {activeQrDetailData.tanggal || '-'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveQrDetailData(null);
                    onClearDeepLinkSlip?.();
                  }}
                  className="p-1.5 text-ink-secondary hover:text-ink-primary hover:bg-elevated rounded-lg transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 overflow-y-auto space-y-4 text-xs">
                {/* Encoded Items from QR */}
                <div>
                  <h4 className="font-bold text-ink-primary mb-2">
                    Daftar Item Pada Slip ({activeQrDetailData.items.length} Item):
                  </h4>
                  <div className="overflow-x-auto border border-border-subtle rounded-xl">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-elevated text-[11px] text-ink-secondary border-b border-border-subtle">
                          <th className="py-2 px-3">No</th>
                          <th className="py-2 px-3">Kode SAP / Material</th>
                          <th className="py-2 px-3">Nama Material (BOM)</th>
                          <th className="py-2 px-3 text-right">Jumlah Diminta</th>
                          <th className="py-2 px-3 text-center">SAT</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-subtle">
                        {activeQrDetailData.items.map((it, idx) => {
                          const bomMat = state.master.materials.find(
                            m =>
                              (m.code && m.code.toLowerCase() === it.code.toLowerCase()) ||
                              m.name.toLowerCase() === it.code.toLowerCase()
                          );
                          return (
                            <tr key={`${it.code}_${idx}`}>
                              <td className="py-2 px-3 font-mono text-ink-secondary">#{idx + 1}</td>
                              <td className="py-2 px-3 font-mono text-brand font-semibold">
                                {bomMat?.code || it.code}
                              </td>
                              <td className="py-2 px-3 text-ink-primary font-medium">
                                {bomMat?.name || it.code}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-ink-primary">
                                {it.qty}
                              </td>
                              <td className="py-2 px-3 text-center font-mono text-ink-amber">
                                {it.sat}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Matched Live Requests in Database */}
                <div>
                  <h4 className="font-bold text-ink-primary mb-2">
                    Status Permintaan Terdaftar di Aplikasi ({matchedRequests.length}):
                  </h4>
                  {matchedRequests.length > 0 ? (
                    <div className="space-y-2">
                      {matchedRequests.map(req => {
                        const mat = state.master.materials.find(m => m.id === req.materialId);
                        const sku = state.master.skus.find(s => s.id === req.skuId);
                        return (
                          <div
                            key={req.id}
                            className="p-3 bg-elevated border border-border-strong rounded-xl flex items-center justify-between gap-3"
                          >
                            <div>
                              <div className="flex items-center space-x-2">
                                <span className="font-mono font-bold text-ink-primary">
                                  {req.requestNumber}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                                    req.status === 'Received'
                                      ? 'bg-emerald-500/15 text-ink-emerald border-emerald-500/30'
                                      : 'bg-amber-500/15 text-ink-amber border-amber-500/30'
                                  }`}
                                >
                                  {req.status === 'Received' ? 'Diterima' : 'Menunggu'}
                                </span>
                              </div>
                              <div className="text-[11px] text-ink-secondary mt-0.5">
                                {mat?.code ? `[${mat.code}] ` : ''}
                                {mat?.name || 'Material'} • {req.qty.toFixed(2)} kg • SKU: {sku?.name || '-'}
                              </div>
                            </div>
                            {req.status !== 'Received' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveQrDetailData(null);
                                  onClearDeepLinkSlip?.();
                                  onJumpToReceive(req);
                                }}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-semibold flex items-center space-x-1 shrink-0"
                              >
                                <span>Terima Inbound</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11px] text-ink-secondary bg-canvas border border-border-subtle rounded-xl p-3">
                      Belum ditemukan nomor permintaan yang tersimpan di riwayat untuk item ini (kemungkinan slip dicetak dari draft keranjang sebelum dikirim resmi).
                    </p>
                  )}
                </div>
              </div>

              <div className="p-3.5 border-t border-border-subtle bg-canvas flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setActiveQrDetailData(null);
                    onClearDeepLinkSlip?.();
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-elevated hover:bg-accent text-ink-primary border border-border-strong"
                >
                  Tutup Detail
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

