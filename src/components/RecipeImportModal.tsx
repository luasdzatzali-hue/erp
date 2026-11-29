import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  UploadCloud,
  FileSpreadsheet,
  Download,
  AlertTriangle,
  CheckCircle2,
  HardDrive,
  BookOpen,
  Sparkles,
  GitBranch
} from 'lucide-react';
import {
  AppState,
  Material,
  SkuBomRouting,
  WIP,
  WipRecipe
} from '../types';
import {
  parseRecipeFile,
  SAMPLE_RECIPE_CSV_TEMPLATE,
  SAMPLE_RECIPE_JSON_TEMPLATE,
  RecipeParseResult
} from '../utils/recipeParser';
import {
  exportMultiLevelBomRoutingToCsv,
  MultiLevelBomImportParseResult,
  MultiLevelBomSkuDraft,
  parseMultiLevelBomRoutingFile,
  SAMPLE_MULTI_LEVEL_BOM_CSV_TEMPLATE
} from '../utils/bomCsvHelper';
import { getBottleneckCycleTime } from '../utils/bomExplosionEngine';
import { DriveFileItem, getAccessToken, readLocalBomFile } from '../utils/googleWorkspace';
import { GoogleDriveFileBrowser } from './GoogleDriveFileBrowser';

interface RecipeImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  availableWips: WIP[];
  availableMaterials: Material[];
  existingRecipes: WipRecipe[];
  master?: AppState['master'];
  onImportRecipes: (newRecipes: WipRecipe[], mode: 'replace' | 'append') => void;
  onImportBomRoutings?: (
    routings: SkuBomRouting[],
    mode: 'replace' | 'append',
    skuDrafts?: MultiLevelBomSkuDraft[]
  ) => void;
  initialImportKind?: 'RECIPE' | 'ROUTING_BOM';
  canEdit?: boolean;
  showToast: (msg: string, isError?: boolean) => void;
}

export const RecipeImportModal: React.FC<RecipeImportModalProps> = ({
  isOpen,
  onClose,
  availableWips,
  availableMaterials,
  existingRecipes: _existingRecipes,
  master,
  onImportRecipes,
  onImportBomRoutings,
  initialImportKind = 'RECIPE',
  canEdit = true,
  showToast
}) => {
  const [importKind, setImportKind] = useState<'RECIPE' | 'ROUTING_BOM'>(initialImportKind);
  const [activeSource, setActiveSource] = useState<'STORAGE' | 'DRIVE'>('STORAGE');
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');

  // Local file state
  const [fileContent, setFileContent] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [isReadingFile, setIsReadingFile] = useState(false);
  const [localFileError, setLocalFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Google Drive state
  const [hasDriveToken, setHasDriveToken] = useState(false);
  const [selectedDriveFile, setSelectedDriveFile] = useState<DriveFileItem | null>(null);

  // Parse result preview
  const [parseResult, setParseResult] = useState<RecipeParseResult | null>(null);
  const [routingParseResult, setRoutingParseResult] = useState<MultiLevelBomImportParseResult | null>(
    null
  );

  // On open, check if token is already in memory
  useEffect(() => {
    if (isOpen) {
      setImportKind(initialImportKind);
      getAccessToken().then(tok => setHasDriveToken(Boolean(tok)));
    } else {
      setFileContent('');
      setFileName('');
      setSelectedDriveFile(null);
      setParseResult(null);
      setRoutingParseResult(null);
      setIsReadingFile(false);
      setLocalFileError(null);
    }
  }, [isOpen, initialImportKind]);

  // When fileContent or importKind changes, auto-parse
  useEffect(() => {
    if (!fileContent.trim()) {
      setParseResult(null);
      setRoutingParseResult(null);
      return;
    }
    if (importKind === 'ROUTING_BOM') {
      const res = parseMultiLevelBomRoutingFile(fileContent, {
        skus: master?.skus || [],
        wips: availableWips,
        materials: availableMaterials,
        machines: master?.machines || [],
        tanks: master?.tanks || []
      });
      setRoutingParseResult(res);
      setParseResult(null);
    } else {
      const res = parseRecipeFile(fileContent, availableWips, availableMaterials);
      setParseResult(res);
      setRoutingParseResult(null);
    }
  }, [fileContent, importKind, availableWips, availableMaterials, master]);

  // Local file upload handlers
  const handleFileUpload = async (file: File) => {
    setFileName(file.name);
    setSelectedDriveFile(null);
    setLocalFileError(null);
    setFileContent('');
    setParseResult(null);
    setRoutingParseResult(null);
    setIsReadingFile(true);
    try {
      const text = await readLocalBomFile(file);
      if (!text || !text.trim()) {
        throw new Error(`File "${file.name}" kosong atau tidak berisi data.`);
      }
      setFileContent(text);
    } catch (err: any) {
      const msg = err?.message || 'Gagal membaca file lokal';
      setLocalFileError(msg);
      setFileContent('');
      showToast(msg, true);
    } finally {
      setIsReadingFile(false);
    }
  };

  const handleDownloadTemplate = (format: 'csv' | 'json') => {
    const content =
      importKind === 'ROUTING_BOM'
        ? SAMPLE_MULTI_LEVEL_BOM_CSV_TEMPLATE
        : format === 'csv'
        ? SAMPLE_RECIPE_CSV_TEMPLATE
        : SAMPLE_RECIPE_JSON_TEMPLATE;
    const filename =
      importKind === 'ROUTING_BOM'
        ? 'template_multi_level_bom_routing.csv'
        : `template_resep_formulasi.${format}`;
    const blob = new Blob([content], { type: format === 'csv' ? 'text/csv;charset=utf-8;' : 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Template ${filename} berhasil diunduh`);
  };

  const handleExportCurrentRoutingCsv = () => {
    if (!master) return;
    const csv = exportMultiLevelBomRoutingToCsv({
      skus: master.skus,
      master
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `multi_level_bom_routing_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Ekspor CSV Multi-Level Routing BOM berhasil diunduh');
  };

  const handleConfirmImport = () => {
    if (!canEdit) {
      showToast('Akses ditolak: Hanya Super Admin yang dapat mengimpor Master BOM.', true);
      return;
    }
    if (importKind === 'ROUTING_BOM') {
      if (!routingParseResult || routingParseResult.valid.length === 0 || !onImportBomRoutings) {
        showToast('Tidak ada data routing BOM valid untuk diimpor', true);
        return;
      }
      onImportBomRoutings(routingParseResult.valid, importMode, routingParseResult.skuDrafts);
      onClose();
      return;
    }

    if (!parseResult || parseResult.valid.length === 0) {
      showToast('Tidak ada data resep valid untuk diimpor', true);
      return;
    }

    onImportRecipes(parseResult.valid, importMode);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md animate-fade-in">
      <div className="bg-surface border border-border-strong rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-border-subtle bg-canvas gap-3">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-cyan-500/10 text-brand rounded-xl border border-cyan-500/20">
              {importKind === 'ROUTING_BOM' ? <GitBranch className="w-5 h-5" /> : <BookOpen className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-ink-primary flex items-center flex-wrap gap-2">
                <span>
                  {importKind === 'ROUTING_BOM'
                    ? 'Bulk Import / Export Multi-Level BOM & Routing'
                    : 'Import Resep Formulasi WIP'}
                </span>
                <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-cyan-500/20 text-brand">
                  CSV / Excel / JSON &amp; Drive
                </span>
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                {importKind === 'ROUTING_BOM'
                  ? 'Kelola pohon BOM Multi-Level (FG → WIP Lv.1 → WIP Lv.2 → Raw Material), mesin, tangki & toleransi variance secara massal.'
                  : 'Input resep formulasi baru dari Google Drive atau upload file lokal dengan auto-mapping material'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-ink-secondary hover:text-ink-primary p-2 rounded-xl bg-elevated hover:bg-elevated transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher: Resep vs Multi-Level Routing BOM */}
        {onImportBomRoutings && (
          <div className="px-4 sm:px-6 py-2.5 bg-elevated/50 border-b border-border-subtle flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-canvas border border-border-strong p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setImportKind('RECIPE')}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${
                  importKind === 'RECIPE' ? 'bg-cyan-600 text-white' : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Resep Formulasi WIP
              </button>
              <button
                type="button"
                onClick={() => setImportKind('ROUTING_BOM')}
                className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 ${
                  importKind === 'ROUTING_BOM' ? 'bg-cyan-600 text-white' : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>Multi-Level Routing BOM</span>
              </button>
            </div>

            {importKind === 'ROUTING_BOM' && master && (
              <button
                type="button"
                onClick={handleExportCurrentRoutingCsv}
                className="px-3 py-1.5 rounded-xl bg-tint-emerald hover:bg-emerald-500/20 border border-tint-emerald-border text-ink-emerald text-xs font-bold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Routing BOM Aktif (.CSV)</span>
              </button>
            )}
          </div>
        )}

        {/* Source Selector Tabs */}
        <div className="flex border-b border-border-subtle bg-surface px-4 sm:px-6 pt-3 gap-2">
          <button
            type="button"
            onClick={() => setActiveSource('STORAGE')}
            className={`flex items-center space-x-2 pb-3 px-3 text-xs font-bold border-b-2 transition ${
              activeSource === 'STORAGE'
                ? 'border-cyan-400 text-brand'
                : 'border-transparent text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <HardDrive className="w-4 h-4" />
            <span>1. File Lokal &amp; Tempel Teks</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSource('DRIVE')}
            className={`flex items-center space-x-2 pb-3 px-3 text-xs font-bold border-b-2 transition ${
              activeSource === 'DRIVE'
                ? 'border-cyan-400 text-brand'
                : 'border-transparent text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <UploadCloud className="w-4 h-4" />
            <span>2. Google Drive / Spreadsheet</span>
            {hasDriveToken && (
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            )}
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs">
          {/* TAB 1: LOCAL FILE / STORAGE */}
          {activeSource === 'STORAGE' && (
            <div className="space-y-4">
              {/* Drag and Drop Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                    handleFileUpload(e.dataTransfer.files[0]);
                  }
                }}
                className={`border-2 border-dashed rounded-2xl p-6 text-center transition ${
                  isDragging
                    ? 'border-cyan-400 bg-tint-cyan'
                    : 'border-border-strong bg-canvas hover:border-border-strong'
                }`}
              >
                <div className="mx-auto w-12 h-12 rounded-2xl bg-elevated flex items-center justify-center text-brand mb-3 shadow-inner">
                  <UploadCloud className="w-6 h-6" />
                </div>
                <h3 className="font-bold text-ink-primary text-sm mb-1">
                  Tarik &amp; Lepaskan File Resep (.xlsx, .xls, .csv, atau .json)
                </h3>
                <p className="text-ink-secondary text-[11px] mb-3">
                  Atau klik tombol telusuri untuk memilih file dari komputer Anda
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.CSV,.tsv,.TSV,.txt,.TXT,.json,.JSON,.xlsx,.XLSX,.xls,.XLS,.xlsm,.ods,text/csv,text/plain,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) {
                      handleFileUpload(file);
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={isReadingFile}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center space-x-2 px-4 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-60 text-white rounded-xl font-bold cursor-pointer transition shadow-md shadow-cyan-600/20"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>{isReadingFile ? 'Membaca file...' : 'Pilih File dari Komputer'}</span>
                </button>
                {fileName && !localFileError && (
                  <p className="mt-3 text-brand font-mono font-bold">
                    ✓ File dipilih: {fileName}
                  </p>
                )}
                {localFileError && (
                  <div className="mt-3 mx-auto max-w-lg text-left text-[11px] text-ink-rose bg-tint-rose border border-rose-500/40 px-3 py-2 rounded-xl flex items-start space-x-2">
                    <AlertTriangle className="w-4 h-4 text-ink-rose shrink-0 mt-0.5" />
                    <span>{localFileError}</span>
                  </div>
                )}
              </div>

              {/* Download Sample Templates & Paste Option */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 bg-canvas p-3 rounded-xl border border-border-subtle">
                <span className="text-ink-secondary font-semibold text-[11px]">
                  Format File Standar Pabrik:
                </span>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadTemplate('csv')}
                    className="flex items-center space-x-1 px-2.5 py-1.5 bg-elevated hover:bg-accent text-ink-primary rounded-lg transition border border-border-strong"
                  >
                    <Download className="w-3.5 h-3.5 text-brand" />
                    <span>
                      {importKind === 'ROUTING_BOM' ? 'Template Routing BOM CSV' : 'Download Template CSV'}
                    </span>
                  </button>
                  {importKind === 'RECIPE' && (
                    <button
                      type="button"
                      onClick={() => handleDownloadTemplate('json')}
                      className="flex items-center space-x-1 px-2.5 py-1.5 bg-elevated hover:bg-accent text-ink-primary rounded-lg transition border border-border-strong"
                    >
                      <Download className="w-3.5 h-3.5 text-ink-amber" />
                      <span>Download Template JSON</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Raw Text Input (Paste CSV / JSON) */}
              <div>
                <label className="block text-ink-secondary font-medium mb-1">
                  Atau Tempel (Paste) Isi Teks CSV / JSON Resep di Bawah:
                </label>
                <textarea
                  rows={4}
                  value={fileContent}
                  onChange={(e) => {
                    setLocalFileError(null);
                    setFileContent(e.target.value);
                    setFileName('Data Tempel Manual');
                  }}
                  placeholder="Tempel baris data CSV (Kode Resep, Nama Resep, Target WIP, ...) atau format array JSON di sini..."
                  className="w-full bg-canvas border border-border-strong rounded-xl p-3 font-mono text-[11px] text-brand focus:outline-none focus:border-accent-primary"
                />
              </div>
            </div>
          )}

          {/* TAB 2: GOOGLE DRIVE IMPORT */}
          {activeSource === 'DRIVE' && (
            <GoogleDriveFileBrowser
              description="Akses file Google Spreadsheet, Excel (.xlsx), CSV, atau JSON resep formulasi yang tersimpan di Google Drive atau Shared Drive perusahaan Anda."
              searchPlaceholder="Cari file resep di Google Drive (tekan Enter)..."
              selectedFileId={selectedDriveFile?.id}
              onFileLoaded={(content, loadedName, file) => {
                setLocalFileError(null);
                setSelectedDriveFile(file);
                setFileName(loadedName);
                setFileContent(content);
              }}
              onSwitchToLocal={() => setActiveSource('STORAGE')}
              onConnectionChange={setHasDriveToken}
              showToast={showToast}
            />
          )}

          {/* PARSE PREVIEW & VALIDATION RESULTS */}
          {parseResult && (
            <div className="space-y-3 pt-2 border-t border-border-subtle">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-canvas p-3.5 rounded-xl border border-border-subtle">
                <div className="flex items-center space-x-2">
                  <div className="p-1.5 rounded-lg bg-emerald-500/10 text-ink-emerald">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-bold text-ink-primary text-xs sm:text-sm">
                      Hasil Pemeriksaan: {parseResult.valid.length} Resep Terbaca
                    </h4>
                    <span className="text-[11px] text-ink-secondary font-mono">
                      Total {parseResult.valid.reduce((acc, r) => acc + r.items.length, 0)} komponen material formulasi
                    </span>
                  </div>
                </div>

                {/* Import Mode Selector */}
                <div className="flex items-center space-x-2">
                  <span className="text-[11px] text-ink-secondary font-medium">Mode Import:</span>
                  <select
                    value={importMode}
                    onChange={(e) => setImportMode(e.target.value as 'append' | 'replace')}
                    className="bg-elevated border border-border-strong rounded-lg px-2.5 py-1 text-xs text-ink-primary focus:outline-none focus:border-accent-primary font-semibold"
                  >
                    <option value="append">Gabungkan (Append / Update)</option>
                    <option value="replace">Ganti Seluruh Data (Replace)</option>
                  </select>
                </div>
              </div>

              {parseResult.errors.length > 0 && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl space-y-1">
                  <div className="flex items-center space-x-1.5 text-ink-amber font-bold">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Catatan Validasi ({parseResult.errors.length}):</span>
                  </div>
                  <ul className="list-disc list-inside text-[11px] text-ink-amber space-y-0.5">
                    {parseResult.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Table of Parsed Recipes */}
              <div className="border border-border-subtle rounded-xl overflow-hidden bg-canvas max-h-56 overflow-y-auto no-scrollbar">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface border-b border-border-subtle text-[10px] text-ink-secondary uppercase font-semibold">
                    <tr>
                      <th className="py-2 px-3">Kode Resep</th>
                      <th className="py-2 px-3">Nama Resep</th>
                      <th className="py-2 px-3">Target WIP</th>
                      <th className="py-2 px-3 text-center">Bahan</th>
                      <th className="py-2 px-3 text-right">Total Berat</th>
                      <th className="py-2 px-3 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {parseResult.valid.map((r, i) => {
                      const wipMatch = availableWips.find(w => w.id === r.wipId);
                      return (
                        <tr key={i} className="hover:bg-surface">
                          <td className="py-2 px-3 font-mono font-bold text-ink-amber">
                            {r.recipeCode}
                          </td>
                          <td className="py-2 px-3 text-ink-primary font-medium">
                            {r.recipeName}
                            {r.description && (
                              <span className="block text-[10px] text-ink-secondary truncate max-w-xs">
                                {r.description}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-ink-secondary">
                            <span className="text-brand font-medium">
                              {wipMatch?.name || 'WIP Terkait'}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-center font-mono text-ink-secondary">
                            {r.items.length} item
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-brand">
                            {r.totalWeightKg.toFixed(4)} kg
                          </td>
                          <td className="py-2 px-3 text-center">
                            {r.isDefault ? (
                              <span className="px-2 py-0.5 rounded bg-cyan-500/10 text-brand border border-cyan-500/30 text-[10px] font-semibold">
                                Resep Utama
                              </span>
                            ) : (
                              <span className="text-ink-muted text-[10px]">Standar</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {/* PARSE PREVIEW & VALIDATION RESULTS: MULTI-LEVEL ROUTING BOM */}
          {importKind === 'ROUTING_BOM' && routingParseResult && (
            <div className="space-y-3 pt-2 border-t border-border-subtle">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-canvas p-3.5 rounded-xl border border-border-subtle">
                <div className="flex items-center space-x-2">
                  <div className="p-1.5 rounded-lg bg-emerald-500/10 text-ink-emerald">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-bold text-ink-primary text-xs sm:text-sm">
                      Hasil Pemeriksaan Routing BOM: {routingParseResult.valid.length} SKU Terbaca
                    </h4>
                    <span className="text-[11px] text-ink-secondary font-mono">
                      Total {routingParseResult.totalNodes} node proses &amp; material multi-level
                    </span>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <span className="text-[11px] text-ink-secondary font-medium">Mode Import:</span>
                  <select
                    value={importMode}
                    onChange={(e) => setImportMode(e.target.value as 'append' | 'replace')}
                    className="bg-elevated border border-border-strong rounded-lg px-2.5 py-1 text-xs text-ink-primary focus:outline-none focus:border-accent-primary font-semibold"
                  >
                    <option value="append">Gabungkan / Update SKU (Append)</option>
                    <option value="replace">Ganti Seluruh Konfigurasi Routing (Replace)</option>
                  </select>
                </div>
              </div>

              {routingParseResult.errors.length > 0 && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl space-y-1">
                  <div className="flex items-center space-x-1.5 text-ink-amber font-bold">
                    <AlertTriangle className="w-4 h-4" />
                    <span>Catatan Validasi ({routingParseResult.errors.length}):</span>
                  </div>
                  <ul className="list-disc list-inside text-[11px] text-ink-amber space-y-0.5">
                    {routingParseResult.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="border border-border-subtle rounded-xl overflow-hidden bg-canvas max-h-56 overflow-y-auto no-scrollbar">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface border-b border-border-subtle text-[10px] text-ink-secondary uppercase font-semibold">
                    <tr>
                      <th className="py-2 px-3">Kode SKU</th>
                      <th className="py-2 px-3">Nama Produk</th>
                      <th className="py-2 px-3 text-center">Status BOM</th>
                      <th className="py-2 px-3 text-center">Nodes</th>
                      <th className="py-2 px-3">Bottleneck Line</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle">
                    {routingParseResult.valid.map((r, idx) => {
                      const bn = getBottleneckCycleTime(r.nodes);
                      return (
                        <tr key={`${r.skuCode}_${idx}`} className="hover:bg-surface">
                          <td className="py-2 px-3 font-mono font-bold text-brand">{r.skuCode}</td>
                          <td className="py-2 px-3 font-semibold text-ink-primary">{r.skuName}</td>
                          <td className="py-2 px-3 text-center">
                            <span className="px-2 py-0.5 rounded font-mono text-[10px] font-bold bg-elevated border border-border-strong text-ink-amber">
                              {r.bomStatus || 'ACTIVE'}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-center font-mono">{r.nodes.length} node</td>
                          <td className="py-2 px-3 font-mono text-[11px] text-ink-emerald">
                            {bn.hasProductionLineNodes
                              ? `${bn.bottleneckMachineName} (${bn.bottleneckCapacityPerHour}/jam)`
                              : `${r.targetPerHour || 0}/jam`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-t border-border-subtle bg-canvas">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-elevated hover:bg-accent text-ink-secondary rounded-xl font-medium transition"
          >
            Batal
          </button>

          <button
            type="button"
            onClick={handleConfirmImport}
            disabled={
              !canEdit ||
              (importKind === 'ROUTING_BOM'
                ? !routingParseResult || routingParseResult.valid.length === 0
                : !parseResult || parseResult.valid.length === 0)
            }
            className="flex items-center space-x-2 px-5 py-2.5 bg-cyan-600 hover:bg-cyan-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl font-bold transition shadow-xs active:scale-95"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {importKind === 'ROUTING_BOM'
                ? routingParseResult && routingParseResult.valid.length > 0
                  ? `Impor ${routingParseResult.valid.length} Routing BOM ke Sistem`
                  : 'Pilih File Routing BOM Terlebih Dahulu'
                : parseResult && parseResult.valid.length > 0
                ? `Impor ${parseResult.valid.length} Resep Formulasi ke Sistem`
                : 'Pilih File Resep Terlebih Dahulu'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
