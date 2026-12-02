import React, { useState } from 'react';
import { AppState } from '../types';
import {
  assertPassphraseStrength,
  BACKUP_CIPHER_HEADER,
  decodeLegacySimulatedBackup,
  decryptBackup,
  encryptBackup,
  isEncryptedBackupEnvelope,
  LEGACY_SIMULATED_CIPHER_HEADER
} from '../utils/backupCrypto';

export type BackupScope = 'all' | 'master_bom' | 'transactions';

export interface RestorePreview {
  isEncrypted: boolean;
  cipherHeader?: string;
  isLegacySimulated?: boolean;
  timestamp?: string;
  scope?: string;
  exportedAt?: string;
  materialsCount?: number;
  skusCount?: number;
  wipsCount?: number;
  requestsCount?: number;
  receiptsCount?: number;
  usagesCount?: number;
}

interface UseCloudBackupActionsParams {
  state: AppState;
  onRestoreState: (newState: AppState) => void;
  onClose: () => void;
  showToast: (msg: string, isError?: boolean) => void;
}

function buildBackupPayload(state: AppState, scope: BackupScope, isEncrypted: boolean) {
  const timestamp = new Date().toISOString();
  const dateFormatted = timestamp.slice(0, 10);
  const meta = (scopeName: string) => ({
    system: 'ProdTrack Industrial MES',
    version: '7.0',
    scope: scopeName,
    exportedAt: timestamp,
    exporterRole: 'Administrator',
    isEncrypted
  });

  let payload: Record<string, unknown>;
  if (scope === 'all') {
    payload = { meta: meta('ALL_DATA'), master: state.master, transactions: state.transactions, tank: state.tank };
  } else if (scope === 'master_bom') {
    payload = { meta: meta('MASTER_AND_BOM_HIERARCHY'), master: state.master };
  } else {
    payload = { meta: meta('TRANSACTION_HISTORIES'), transactions: state.transactions, tank: state.tank };
  }

  return { payload, filename: `ProdTrack_${scope.toUpperCase()}_${dateFormatted}.json` };
}

export function summarizeRestoreFile(parsed: Record<string, any>): RestorePreview {
  if (isEncryptedBackupEnvelope(parsed)) {
    return {
      isEncrypted: true,
      cipherHeader: parsed.cipherHeader,
      isLegacySimulated: parsed.cipherHeader === LEGACY_SIMULATED_CIPHER_HEADER,
      timestamp: parsed.timestamp
    };
  }
  return {
    isEncrypted: false,
    scope: parsed.meta?.scope || 'UNKNOWN',
    exportedAt: parsed.meta?.exportedAt || 'UNKNOWN',
    materialsCount: parsed.master?.materials?.length || 0,
    skusCount: parsed.master?.skus?.length || 0,
    wipsCount: parsed.master?.wips?.length || 0,
    requestsCount: parsed.transactions?.requests?.length || 0,
    receiptsCount: parsed.transactions?.receipts?.length || 0,
    usagesCount: parsed.transactions?.usages?.length || 0
  };
}

export function useCloudBackupActions({
  state,
  onRestoreState,
  onClose,
  showToast
}: UseCloudBackupActionsParams) {
  const [backupScope, setBackupScope] = useState<BackupScope>('all');
  const [encryptWithPin, setEncryptWithPin] = useState(false);
  const [customPassphrase, setCustomPassphrase] = useState('');
  const [restoreFileText, setRestoreFileText] = useState('');
  const [restorePreview, setRestorePreview] = useState<RestorePreview | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const handleDownloadForDrive = async (): Promise<boolean> => {
    if (isProcessing) return false;
    const { payload, filename } = buildBackupPayload(state, backupScope, encryptWithPin);
    let contentString = JSON.stringify(payload, null, 2);

    try {
      if (encryptWithPin) {
        const key = customPassphrase.trim();
        assertPassphraseStrength(key);
        setIsProcessing(true);
        const envelope = await encryptBackup(contentString, key);
        contentString = JSON.stringify(envelope, null, 2);
      }
    } catch (err) {
      setIsProcessing(false);
      showToast(err instanceof Error ? err.message : 'Gagal mengenkripsi berkas backup.', true);
      return false;
    }
    setIsProcessing(false);

    const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(contentString);
    const downloadLink = document.createElement('a');
    downloadLink.setAttribute('href', dataUri);
    downloadLink.setAttribute('download', filename);
    document.body.appendChild(downloadLink);
    downloadLink.click();
    downloadLink.remove();

    showToast(
      encryptWithPin
        ? `File backup "${filename}" terenkripsi AES-GCM 256-bit berhasil dibuat.`
        : `File backup "${filename}" berhasil dibuat (TIDAK terenkripsi).`
    );
    return true;
  };

  const handleOpenGoogleDrive = async () => {
    const downloaded = await handleDownloadForDrive();
    if (!downloaded) return;
    window.open('https://drive.google.com/drive/my-drive', '_blank', 'noopener,noreferrer');
    showToast('File diunduh. Silakan simpan / seret file ke folder Google Drive perusahaan Anda');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = event => {
      try {
        const text = event.target?.result as string;
        setRestoreFileText(text);
        setRestorePreview(summarizeRestoreFile(JSON.parse(text)));
      } catch {
        showToast('Format file JSON tidak valid atau rusak', true);
      }
    };
    reader.readAsText(file);
  };

  const handleExecuteRestore = async () => {
    if (!restoreFileText) {
      showToast('Pilih file cadangan terlebih dahulu', true);
      return;
    }
    if (isProcessing) return;

    try {
      let parsed = JSON.parse(restoreFileText);

      if (isEncryptedBackupEnvelope(parsed)) {
        const key = customPassphrase.trim();
        if (!key) {
          showToast('Masukkan kunci sandi dekripsi terlebih dahulu!', true);
          return;
        }
        setIsProcessing(true);
        let decryptedJson: string;
        if (parsed.cipherHeader === BACKUP_CIPHER_HEADER) {
          decryptedJson = await decryptBackup(parsed, key);
        } else if (parsed.cipherHeader === LEGACY_SIMULATED_CIPHER_HEADER) {
          decryptedJson = decodeLegacySimulatedBackup(parsed, key);
          showToast(
            'File ini memakai format backup lama yang tidak terenkripsi nyata. Segera buat backup baru.',
            true
          );
        } else {
          throw new Error(`Header enkripsi tidak didukung: ${parsed.cipherHeader}`);
        }
        parsed = JSON.parse(decryptedJson);
        setIsProcessing(false);
      }

      onRestoreState({
        ...state,
        master: parsed.master || state.master,
        transactions: parsed.transactions || state.transactions,
        tank: parsed.tank || state.tank
      });
      onClose();
      showToast('Data sistem berhasil dipulihkan dari cadangan Cloud / Drive!');
    } catch (err) {
      setIsProcessing(false);
      showToast(
        err instanceof Error
          ? `Gagal memulihkan data: ${err.message}`
          : 'Gagal memulihkan data: Format atau kunci tidak cocok',
        true
      );
    }
  };

  return {
    backupScope,
    setBackupScope,
    encryptWithPin,
    setEncryptWithPin,
    customPassphrase,
    setCustomPassphrase,
    restoreFileText,
    restorePreview,
    isProcessing,
    handleDownloadForDrive,
    handleOpenGoogleDrive,
    handleFileUpload,
    handleExecuteRestore
  };
}
