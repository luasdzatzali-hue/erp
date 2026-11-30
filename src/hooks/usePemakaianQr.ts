import type { usePemakaianBatchActions } from './usePemakaianBatchActions';
import type { usePemakaianSelection } from './usePemakaianSelection';
import { AppState } from '../types';
import { ParsedMaterialQrResult } from '../utils/materialQr';

type PemakaianSelection = ReturnType<typeof usePemakaianSelection>;
type PemakaianBatchActions = ReturnType<typeof usePemakaianBatchActions>;

interface UsePemakaianQrParams {
  state: AppState;
  selection: PemakaianSelection;
  batchActions: PemakaianBatchActions;
  showToast: (msg: string, isError?: boolean) => void;
}

export const usePemakaianQr = ({
  state,
  selection,
  batchActions,
  showToast
}: UsePemakaianQrParams) => {
  const handleQrScanMatched = (result: ParsedMaterialQrResult) => {
    const mat = result.matchedMaterial;
    if (!mat) return;
    const codeLabel = mat.code ? `[${mat.code}] ` : '';

    if (selection.wipId && selection.configuredMaterials.length > 0) {
      const matchedRow = selection.configuredMaterials.find(item => item.materialId === mat.id);
      if (matchedRow) {
        selection.setVerifiedMaterialsMap(prev => ({
          ...prev,
          [mat.id]: {
            verifiedAt: new Date().toLocaleTimeString('id-ID'),
            scannedLot: result.lotNumber
          }
        }));
        if (result.location && result.location !== matchedRow.sourceLocation) {
          batchActions.handleLocationChange(mat.id, result.location);
        }
        const detailText = [
          `Takaran Resep: ${matchedRow.requiredKg.toFixed(4)} kg`,
          `Lokasi: ${result.location || matchedRow.sourceLocation}`,
          result.lotNumber ? `Lot: ${result.lotNumber}` : null
        ]
          .filter(Boolean)
          .join(' · ');

        selection.setQrScanFeedback({
          type: 'success',
          title: `Sesuai Resep WIP: ${codeLabel}${mat.name}`,
          detail: detailText
        });
        showToast(`QR terverifikasi untuk batch: ${codeLabel}${mat.name}`);
      } else {
        selection.setQrScanFeedback({
          type: 'warning',
          title: `Peringatan Poka-Yoke: ${codeLabel}${mat.name} Tidak Ada di Resep`,
          detail: `Material ini bukan komponen dari WIP "${selection.selectedWipObj?.name || '-'}". Periksa kembali kemasan bahan baku sebelum penuangan.`
        });
        showToast(`Peringatan: ${codeLabel}${mat.name} tidak terdaftar pada resep WIP aktif!`, true);
      }
      return;
    }

    const matchingWipIds = new Set<string>();
    (state.master.recipes || []).forEach(rec => {
      if (rec.items?.some(it => it.materialId === mat.id)) {
        matchingWipIds.add(rec.wipId);
      }
    });
    state.master.wipMats.forEach(wm => {
      if (wm.materialId === mat.id) matchingWipIds.add(wm.wipId);
    });

    const candidateWips = selection.availableWips.filter(w => matchingWipIds.has(w.id));
    if (candidateWips.length === 1) {
      const target = candidateWips[0];
      selection.pendingAutoVerifyRef.current = { materialId: mat.id, lotNumber: result.lotNumber };
      selection.setWipId(target.id);
      selection.setSuggestedWipsFromScan(null);
      selection.setQrScanFeedback({
        type: 'success',
        title: `WIP Teridentifikasi: ${target.name}`,
        detail: `${codeLabel}${mat.name} dimuat & diverifikasi otomatis untuk batch ${target.code}.`
      });
      showToast(`Material ${codeLabel}${mat.name} teridentifikasi -> Memuat WIP ${target.name}`);
    } else if (candidateWips.length > 1) {
      selection.setSuggestedWipsFromScan({
        materialId: mat.id,
        materialName: mat.name,
        materialCode: mat.code,
        lotNumber: result.lotNumber,
        wips: candidateWips.map(w => ({ id: w.id, code: w.code, name: w.name }))
      });
      selection.setQrScanFeedback({
        type: 'success',
        title: `Material Teridentifikasi: ${codeLabel}${mat.name}`,
        detail: `Ditemukan di ${candidateWips.length} formula WIP. Pilih WIP target pada daftar yang muncul.`
      });
      showToast(`${codeLabel}${mat.name} cocok dengan ${candidateWips.length} WIP. Silakan pilih target WIP.`);
    } else {
      selection.setQrScanFeedback({
        type: 'warning',
        title: `${codeLabel}${mat.name} Belum Terhubung ke Resep WIP`,
        detail: 'Material ditemukan di database, namun belum ada BOM WIP yang memakai bahan baku ini.'
      });
      showToast(`Material ${codeLabel}${mat.name} ditemukan, namun belum tertaut ke resep WIP.`, true);
    }
  };

  return { handleQrScanMatched };
};
