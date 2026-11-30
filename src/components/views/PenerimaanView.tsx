import React, { useState, useMemo } from 'react';
import {
  Truck,
  CheckCircle2,
  AlertCircle,
  Search,
  Building2,
  PackageCheck,
  Plus,
  ArrowRight,
  QrCode,
  Layers,
  Sparkles,
  Zap,
  Check
} from 'lucide-react';
import { AppState, MaterialReceipt, StorageLocation, ShiftNumber } from '../../types';
import { getCurrentShift } from '../../utils/shifts';
import { MaterialQrScannerModal } from '../MaterialQrScannerModal';
import { resolveEffectiveRole } from '../../utils/roleAccess';

interface PenerimaanViewProps {
  state: AppState;
  onReceiveMaterial: (receipt: Omit<MaterialReceipt, 'id' | 'receiptNumber' | 'date'>) => void;
  preselectedRequestId?: string;
  onOpenStockAdjustment?: (materialId?: string) => void;
  onSwitchTab?: (tab: AppState['currentTab']) => void;
  showToast: (msg: string, isError?: boolean) => void;
}

export const PenerimaanView: React.FC<PenerimaanViewProps> = ({
  state,
  onReceiveMaterial,
  preselectedRequestId,
  onOpenStockAdjustment,
  showToast
}) => {
  const isAdmin = resolveEffectiveRole(state).isAdmin;
  const productionLines = state.master.productionLines || [];

  // Line Filter & Tab state
  const [selectedLineFilter, setSelectedLineFilter] = useState<string>('all');
  const [activeInboundTab, setActiveInboundTab] = useState<'requests' | 'express' | 'history'>(
    preselectedRequestId ? 'requests' : 'express'
  );

  // Express Inbound Form State (Tab 2)
  const [expressMatId, setExpressMatId] = useState('');
  const [expressPackageCount, setExpressPackageCount] = useState<string>('10');
  const [expressLotNumber, setExpressLotNumber] = useState(`LOT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-01`);
  const [expressNotes, setExpressNotes] = useState('Penerimaan express lantai produksi');

  // QR Scanner State
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);

  // Current Shift
  const currentShift = getCurrentShift().shift;

  // Selected Material for Express
  const selectedExpressMat = useMemo(
    () => state.master.materials.find(m => m.id === expressMatId),
    [state.master.materials, expressMatId]
  );

  // Calculated Express Qty
  const expressPackSize = selectedExpressMat?.packSize || selectedExpressMat?.weightKg || 25;
  const expressTotalKg = useMemo(() => {
    const count = Number(expressPackageCount) || 0;
    return count * expressPackSize;
  }, [expressPackageCount, expressPackSize]);

  // Pending requests filtered by line
  const pendingRequests = useMemo(() => {
    const reqs = state.transactions.requests || [];
    return reqs.filter(r => {
      const isPendingOrSent = r.status === 'Pending' || r.status === 'Sent';
      if (!isPendingOrSent) return false;
      if (selectedLineFilter === 'all') return true;
      if (selectedLineFilter === 'CENTRAL_KITCHEN') return r.supplier === 'GDRM' || !r.lineId;
      return r.lineId === selectedLineFilter;
    });
  }, [state.transactions.requests, selectedLineFilter]);

  // Line Stock Balances Summary for Active Line
  const lineStockSummary = useMemo(() => {
    const materials = state.master.materials || [];
    const balances = state.lineStockBalances || [];
    const todayStr = new Date().toISOString().slice(0, 10);

    return materials.map(mat => {
      const code = mat.code || mat.id;
      // Find on-hand for selected line or sum across lines if 'all'
      const matchedBalances = balances.filter(b => {
        if (selectedLineFilter === 'all') return b.materialCode === code || b.materialId === mat.id;
        return (
          (b.lineId === selectedLineFilter ||
            (selectedLineFilter === 'CENTRAL_KITCHEN' && b.lineId === 'CENTRAL_KITCHEN')) &&
          (b.materialCode === code || b.materialId === mat.id)
        );
      });

      const onHandQty = matchedBalances.reduce((sum, b) => sum + (Number(b.onHandQty) || 0), 0);

      // Inbound this shift/today
      const receivedToday = (state.transactions.receipts || [])
        .filter(r => r.materialId === mat.id && r.date === todayStr)
        .reduce((sum, r) => sum + (Number(r.receivedQty) || 0), 0);

      // Usage this shift/today
      const usageToday = (state.transactions.usages || [])
        .filter(u => u.materialId === mat.id && u.date === todayStr)
        .reduce((sum, u) => sum + (Number(u.usageQty || u.qty) || 0), 0);

      const minAlert = mat.minStockAlert || 50;
      const isLowStock = onHandQty < minAlert;

      return {
        material: mat,
        code,
        onHandQty,
        receivedToday,
        usageToday,
        minAlert,
        isLowStock
      };
    });
  }, [
    state.master.materials,
    state.lineStockBalances,
    state.transactions.receipts,
    state.transactions.usages,
    selectedLineFilter
  ]);

  // Handle 1-Tap Receive for a single request
  const handleReceiveRequestSingle = (req: (typeof pendingRequests)[0]) => {
    const mat = state.master.materials.find(m => m.id === req.materialId);
    const targetLine = req.lineId || (req.supplier === 'GDRM' ? 'CENTRAL_KITCHEN' : 'line_a');
    const location: StorageLocation = req.supplier === 'GDRM' ? 'CK' : 'WINEROTO';

    onReceiveMaterial({
      requestId: req.id,
      materialId: req.materialId,
      targetLineId: targetLine,
      requestedQty: req.qty,
      receivedQty: req.qty,
      location,
      batchLotNumber: `LOT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 899 + 100)}`,
      status: 'Received',
      shift: currentShift,
      notes: `Penerimaan 1-Tap dari slip permintaan ${req.requestNumber}`
    });

    showToast(`Permintaan ${req.requestNumber} berhasil diterima ke stok on-hand!`);
  };

  // Handle "Terima Semua (1-Klik)" for all filtered pending requests
  const handleReceiveAllRequests = () => {
    if (pendingRequests.length === 0) {
      showToast('Tidak ada slip permintaan yang menunggu diterima.', true);
      return;
    }

    pendingRequests.forEach(req => {
      handleReceiveRequestSingle(req);
    });

    showToast(`Berhasil menerima ${pendingRequests.length} slip permintaan sekaligus!`);
  };

  // Handle Express Ad-Hoc Inbound Submit (< 10 seconds)
  const handleExpressSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!expressMatId) {
      showToast('Pilih material terlebih dahulu.', true);
      return;
    }
    const count = Number(expressPackageCount) || 0;
    if (count <= 0) {
      showToast('Jumlah kemasan harus lebih dari 0.', true);
      return;
    }

    const targetLine = selectedLineFilter === 'all' ? 'CENTRAL_KITCHEN' : selectedLineFilter;
    const location: StorageLocation = selectedExpressMat?.type === 'liquid' ? 'STORAGE_TANK' : targetLine === 'CENTRAL_KITCHEN' ? 'CK' : 'WINEROTO';

    onReceiveMaterial({
      materialId: expressMatId,
      targetLineId: targetLine,
      requestedQty: expressTotalKg,
      receivedQty: expressTotalKg,
      location,
      batchLotNumber: expressLotNumber || `LOT-${Date.now().toString().slice(-6)}`,
      status: 'Received',
      shift: currentShift,
      packageCount: count,
      notes: expressNotes
    });

    showToast(`Penerimaan Express ${expressTotalKg.toFixed(1)} kg berhasil dicatat (< 10 dtk)!`);
    setExpressPackageCount('10');
    setExpressLotNumber(`LOT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 899 + 100)}`);
  };

  return (
    <div className="max-w-[1280px] mx-auto space-y-6 pb-12">
      {/* 1. HEADER LINE FILTER TABS */}
      <section className="bg-surface border border-border-subtle rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-ink-primary flex items-center gap-2.5">
              <Truck className="w-6 h-6 text-brand" />
              <span>Penerimaan &amp; Inbound Material (Express Hub)</span>
            </h1>
            <p className="text-xs sm:text-sm text-ink-secondary mt-0.5">
              Penerimaan material kilat (&lt; 10 detik) terpartisi per Line Produksi dengan verifikasi saldo On-Hand real-time.
            </p>
          </div>
          {onOpenStockAdjustment && (
            <button
              type="button"
              onClick={() => onOpenStockAdjustment()}
              className="min-h-[44px] px-4 rounded-xl bg-elevated hover:bg-canvas border border-border-strong text-xs font-bold text-ink-primary flex items-center gap-2 transition active:scale-95 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Opname &amp; Koreksi Stok</span>
            </button>
          )}
        </div>

        {/* Line Selector Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            type="button"
            onClick={() => setSelectedLineFilter('all')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 ${
              selectedLineFilter === 'all'
                ? 'bg-brand text-white shadow-sm'
                : 'bg-canvas hover:bg-elevated border border-border-subtle text-ink-primary'
            }`}
          >
            Semua Area Pabrik
          </button>
          <button
            type="button"
            onClick={() => setSelectedLineFilter('CENTRAL_KITCHEN')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 ${
              selectedLineFilter === 'CENTRAL_KITCHEN'
                ? 'bg-brand text-white shadow-sm'
                : 'bg-canvas hover:bg-elevated border border-border-subtle text-ink-primary'
            }`}
          >
            Central Kitchen (CK)
          </button>
          {productionLines.map(line => (
            <button
              key={line.id}
              type="button"
              onClick={() => setSelectedLineFilter(line.id)}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 ${
                selectedLineFilter === line.id
                  ? 'bg-brand text-white shadow-sm'
                  : 'bg-canvas hover:bg-elevated border border-border-subtle text-ink-primary'
              }`}
            >
              {line.code} — {line.name}
            </button>
          ))}
        </div>
      </section>

      {/* 2. ON-HAND STOCK SUMMARY CARD TABLE PER LINE */}
      <section className="bg-surface border border-border-subtle rounded-2xl p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-ink-primary flex items-center gap-2">
              <Building2 className="w-4 h-4 text-ink-emerald" />
              <span>Ringkasan Saldo On-Hand {selectedLineFilter === 'all' ? 'Semua Area' : selectedLineFilter}</span>
            </h3>
            <p className="text-xs text-ink-secondary">
              Pantau ketersediaan material di lantai produksi. Indikator merah menyala jika stok di bawah batas aman.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-canvas border border-border-subtle font-mono text-xs font-bold text-ink-primary">
            {lineStockSummary.length} Material
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border-subtle text-[11px] font-extrabold uppercase tracking-wider text-ink-secondary bg-canvas/60">
                <th className="p-3">Material</th>
                <th className="p-3 text-right">Saldo Awal</th>
                <th className="p-3 text-right">Masuk (Inbound)</th>
                <th className="p-3 text-right">Terpakai (Usage)</th>
                <th className="p-3 text-right">On-Hand Tersisa</th>
                <th className="p-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle text-xs font-medium text-ink-primary">
              {lineStockSummary.slice(0, 8).map(({ material, code, onHandQty, receivedToday, usageToday, isLowStock }) => {
                const opening = Math.max(0, onHandQty - receivedToday + usageToday);
                return (
                  <tr key={material.id} className="hover:bg-canvas/40 transition">
                    <td className="p-3">
                      <div className="font-extrabold text-ink-primary">{material.name}</div>
                      <div className="font-mono text-[11px] text-ink-secondary">{code} · {material.packaging}</div>
                    </td>
                    <td className="p-3 text-right font-mono tabular-nums text-ink-secondary">
                      {opening.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg
                    </td>
                    <td className="p-3 text-right font-mono tabular-nums text-ink-emerald">
                      +{receivedToday.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg
                    </td>
                    <td className="p-3 text-right font-mono tabular-nums text-ink-rose">
                      -{usageToday.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg
                    </td>
                    <td className="p-3 text-right font-mono font-extrabold text-sm tabular-nums text-ink-primary">
                      {onHandQty.toLocaleString('id-ID', { maximumFractionDigits: 1 })} kg
                    </td>
                    <td className="p-3 text-center">
                      {isLowStock ? (
                        <span className="px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-500/30 text-ink-rose text-[10px] font-bold inline-flex items-center gap-1">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          <span>STOK MENIPIS</span>
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-ink-emerald text-[10px] font-bold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span>AMAN</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. EXPRESS INBOUND TABS & FORMS (< 10 SECONDS) */}
      <section className="bg-surface border border-border-subtle rounded-2xl p-4 sm:p-6 shadow-sm space-y-5">
        {/* Tab Switcher */}
        <div className="flex items-center gap-2 border-b border-border-subtle pb-4">
          <button
            type="button"
            onClick={() => setActiveInboundTab('express')}
            className={`min-h-[44px] px-5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-2 transition ${
              activeInboundTab === 'express'
                ? 'bg-brand text-white shadow-sm'
                : 'bg-canvas hover:bg-elevated border border-border-subtle text-ink-primary'
            }`}
          >
            <Zap className="w-4 h-4 text-amber-400" />
            <span>Mode Express (&lt; 10 Detik)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveInboundTab('requests')}
            className={`min-h-[44px] px-5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-2 transition ${
              activeInboundTab === 'requests'
                ? 'bg-brand text-white shadow-sm'
                : 'bg-canvas hover:bg-elevated border border-border-subtle text-ink-primary'
            }`}
          >
            <PackageCheck className="w-4 h-4 text-emerald-400" />
            <span>Terima dari Slip Permintaan ({pendingRequests.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveInboundTab('history')}
            className={`min-h-[44px] px-5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-2 transition ${
              activeInboundTab === 'history'
                ? 'bg-brand text-white shadow-sm'
                : 'bg-canvas hover:bg-elevated border border-border-subtle text-ink-primary'
            }`}
          >
            <Layers className="w-4 h-4 text-cyan-400" />
            <span>Riwayat Penerimaan</span>
          </button>
        </div>

        {/* TAB 2: EXPRESS AD-HOC INBOUND */}
        {activeInboundTab === 'express' && (
          <form onSubmit={handleExpressSubmit} className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-ink-primary">Input Kilat Kemasan / Scan QR</h4>
                <p className="text-xs text-ink-secondary">
                  Pilih material, masukkan jumlah kemasan (misal: 10 Zak), sistem otomatis menghitung total kg.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsQrScannerOpen(true)}
                className="min-h-[44px] px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-2 transition active:scale-95 whitespace-nowrap shrink-0"
              >
                <QrCode className="w-4 h-4" />
                <span>Scan QR Label Material</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Material Selector */}
              <div className="space-y-1.5">
                <label htmlFor="express-material-select" className="text-xs font-bold text-ink-primary">Pilih Material / Bahan</label>
                <select
                  id="express-material-select"
                  value={expressMatId}
                  onChange={e => setExpressMatId(e.target.value)}
                  className="min-h-[48px] w-full px-3 rounded-xl bg-canvas border border-border-strong text-sm font-bold text-ink-primary focus:outline-none focus:border-cyan-500"
                >
                  <option value="">-- Pilih Material --</option>
                  {state.master.materials.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.code ? `[${m.code}] ` : ''} {m.name} ({m.packaging})
                    </option>
                  ))}
                </select>
              </div>

              {/* Package Count */}
              <div className="space-y-1.5">
                <label htmlFor="express-package-count" className="text-xs font-bold text-ink-primary">
                  Jumlah Kemasan ({selectedExpressMat?.packUnit || 'Zak'})
                </label>
                <input
                  id="express-package-count"
                  type="number"
                  min="1"
                  step="1"
                  value={expressPackageCount}
                  onChange={e => setExpressPackageCount(e.target.value)}
                  placeholder="10"
                  className="min-h-[48px] w-full px-3 rounded-xl bg-canvas border border-border-strong text-base font-bold font-mono text-ink-primary focus:outline-none focus:border-cyan-500"
                />
              </div>

              {/* Total Calculated Weight & Lot */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-ink-primary">
                  Total Timbangan ({expressTotalKg.toFixed(1)} kg)
                </label>
                <input
                  type="text"
                  value={expressLotNumber}
                  onChange={e => setExpressLotNumber(e.target.value)}
                  placeholder="Nomor Lot / Batch Supplier"
                  className="min-h-[48px] w-full px-3 rounded-xl bg-canvas border border-border-strong text-xs font-semibold text-ink-primary focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full min-h-[52px] rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm transition active:scale-[0.99]"
            >
              <Check className="w-5 h-5" />
              <span>Simpan Penerimaan Express ({expressTotalKg.toFixed(1)} kg)</span>
            </button>
          </form>
        )}

        {/* TAB 1: TERIMA DARI SLIP PERMINTAAN (1-TAP RECEIVE) */}
        {activeInboundTab === 'requests' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-ink-primary">Slip Permintaan Menunggu Kedatangan</h4>
                <p className="text-xs text-ink-secondary">
                  Daftar permintaan material dari shift sebelumnya yang siap diposting ke stok on-hand line.
                </p>
              </div>
              {pendingRequests.length > 0 && (
                <button
                  type="button"
                  onClick={handleReceiveAllRequests}
                  className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold flex items-center gap-2 transition active:scale-95 whitespace-nowrap shadow-sm"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Terima Semua ({pendingRequests.length}) 1-Klik</span>
                </button>
              )}
            </div>

            {pendingRequests.length === 0 ? (
              <div className="p-8 text-center rounded-2xl bg-canvas border border-border-subtle text-xs text-ink-secondary space-y-2">
                <Truck className="w-8 h-8 mx-auto text-ink-secondary opacity-40" />
                <div className="font-bold text-ink-primary text-sm">Tidak ada slip permintaan pending</div>
                <div>Semua material untuk line ini telah diterima di lantai produksi.</div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {pendingRequests.map(req => {
                  const mat = state.master.materials.find(m => m.id === req.materialId);
                  return (
                    <div
                      key={req.id}
                      className="p-4 rounded-2xl bg-canvas border border-border-subtle flex flex-col justify-between gap-3 shadow-sm hover:border-cyan-500 transition"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-mono text-xs font-extrabold text-brand">
                            {req.requestNumber}
                          </div>
                          <div className="text-sm font-bold text-ink-primary mt-0.5">
                            {mat?.name || 'Material Tidak Dikenal'}
                          </div>
                          <div className="text-xs text-ink-secondary font-mono mt-0.5">
                            {mat?.code} · {mat?.packaging}
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-ink-amber text-[10px] font-bold whitespace-nowrap">
                          {req.status}
                        </span>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-border-subtle text-xs">
                        <div className="font-mono font-extrabold text-ink-primary">
                          Jumlah: {req.qty.toLocaleString('id-ID')} kg ({req.packageCount || '-'} {mat?.packUnit || 'Zak'})
                        </div>
                        <button
                          type="button"
                          onClick={() => handleReceiveRequestSingle(req)}
                          className="min-h-[38px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition active:scale-95 whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Terima 1-Tap</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: RIWAYAT PENERIMAAN */}
        {activeInboundTab === 'history' && (
          <div className="space-y-4">
            <h4 className="text-sm font-bold text-ink-primary">Log Penerimaan &amp; Kedatangan Hari Ini</h4>
            {state.transactions.receipts.length === 0 ? (
              <div className="p-8 text-center rounded-2xl bg-canvas border border-border-subtle text-xs text-ink-secondary">
                Belum ada catatan penerimaan material pada sesi ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border-subtle text-[11px] font-extrabold uppercase tracking-wider text-ink-secondary bg-canvas/60">
                      <th className="p-3">No. Dokumen</th>
                      <th className="p-3">Material</th>
                      <th className="p-3">Lokasi / Line</th>
                      <th className="p-3 text-right">Jumlah Diterima</th>
                      <th className="p-3">No. Lot / Batch</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle text-xs font-medium text-ink-primary">
                    {state.transactions.receipts.slice(0, 15).map(rcv => {
                      const mat = state.master.materials.find(m => m.id === rcv.materialId);
                      return (
                        <tr key={rcv.id} className="hover:bg-canvas/40 transition">
                          <td className="p-3 font-mono font-bold text-brand">{rcv.receiptNumber}</td>
                          <td className="p-3 font-bold text-ink-primary">{mat?.name || rcv.materialId}</td>
                          <td className="p-3 text-ink-secondary">{rcv.location}</td>
                          <td className="p-3 text-right font-mono font-bold text-ink-emerald">
                            {rcv.receivedQty.toLocaleString('id-ID')} kg
                          </td>
                          <td className="p-3 font-mono text-ink-secondary">{rcv.batchLotNumber || '-'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* QR Scanner Modal */}
      <MaterialQrScannerModal
        isOpen={isQrScannerOpen}
        onClose={() => setIsQrScannerOpen(false)}
        materials={state.master.materials}
        title="Scan QR Label Penerimaan Material"
        subtitle="Pindai barcode pada kemasan material kedatangan untuk input otomatis."
        allowContinuous={false}
        onScanMatched={result => {
          if (result.matchedMaterialId) {
            setExpressMatId(result.matchedMaterialId);
            if (result.lotNumber) setExpressLotNumber(result.lotNumber);
            if (result.qtyKg && result.qtyKg > 0 && selectedExpressMat) {
              const packSize = selectedExpressMat.packSize || selectedExpressMat.weightKg || 25;
              const bags = Math.round(result.qtyKg / packSize);
              setExpressPackageCount(String(Math.max(1, bags)));
            }
            showToast(`Material ${result.materialName} berhasil dipindai!`);
          }
          setIsQrScannerOpen(false);
        }}
        onOpenLabelGenerator={() => setIsQrScannerOpen(false)}
      />
    </div>
  );
};
