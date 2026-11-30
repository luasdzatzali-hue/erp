import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
  AppState,
  EffectiveRoleResolution,
  UserRole
} from '../types';
import { DEFAULT_STATE } from '../utils/storage';
import { deleteTransactionsByTypes, WorkspaceTransactionDoc } from '../services/transactionService';
import type { AutoCartonBufferEntry } from './useFirebaseSyncManager';

interface Params {
  setState: Dispatch<SetStateAction<AppState>>;
  stateRef: MutableRefObject<AppState>;
  cloudAuthRole: UserRole | null;
  getEffectiveRoleForState: (targetState?: AppState) => EffectiveRoleResolution;
  markExplicitOperationsWrite: () => void;
  autoCartonBufferRef: MutableRefObject<Map<string, AutoCartonBufferEntry>>;
  pendingTxDocsRef: MutableRefObject<Map<string, WorkspaceTransactionDoc>>;
  showToast: (msg: string, isError?: boolean) => void;
}

/** Handler reset kategori 1/3/4/5, dipisah agar hook transaksi tetap tipis. */
export function useProductionResets({
  setState,
  stateRef,
  cloudAuthRole,
  getEffectiveRoleForState,
  markExplicitOperationsWrite,
  autoCartonBufferRef,
  pendingTxDocsRef,
  showToast
}: Params) {
  const handleResetAll = () => {
    autoCartonBufferRef.current.clear();
    pendingTxDocsRef.current.clear();
    markExplicitOperationsWrite();
    if (
      getEffectiveRoleForState().canWriteCloudMaster &&
      cloudAuthRole === 'ADMINISTRATOR' &&
      stateRef.current.cloudWorkspaceId
    ) {
      void deleteTransactionsByTypes(stateRef.current.cloudWorkspaceId, [
        'REQUEST',
        'RECEIPT',
        'USAGE',
        'CARTON_PROD',
        'TANK_LOG',
        'ADJUSTMENT',
        'REJECT_LOG'
      ]).catch(err => console.error('Reset all transactions cloud error:', err));
    }
    setState(prev => ({
      ...DEFAULT_STATE,
      factoryName: prev.factoryName,
      cloudWorkspaceId: prev.cloudWorkspaceId,
      cloudOwnerUid: prev.cloudOwnerUid,
      isAuthenticated: prev.isAuthenticated,
      currentUserRole: prev.currentUserRole,
      currentSession: prev.currentSession,
      adminPin: prev.adminPin,
      adminGoogleEmails: prev.adminGoogleEmails,
      workspaceAccessConfig: prev.workspaceAccessConfig,
      currentAdminUser: prev.currentAdminUser,
      registeredOperators: prev.registeredOperators,
      registeredManagement: prev.registeredManagement,
      tank: {
        ...DEFAULT_STATE.tank,
        level: 0.0
      }
    }));
    showToast('Kategori 1: Semua data sistem (Master & Transaksi) berhasil di-reset bersih');
  };

  const handleResetStockReceipts = () => {
    markExplicitOperationsWrite();
    if (
      getEffectiveRoleForState().canWriteCloudMaster &&
      cloudAuthRole === 'ADMINISTRATOR' &&
      stateRef.current.cloudWorkspaceId
    ) {
      void deleteTransactionsByTypes(stateRef.current.cloudWorkspaceId, ['RECEIPT']).catch(err =>
        console.error('Reset receipts cloud error:', err)
      );
    }
    setState(prev => ({
      ...prev,
      transactions: { ...prev.transactions, receipts: [] },
      tank: { ...prev.tank, level: 0.0 }
    }));
    showToast('Kategori 3: Data stok diterima di CK, WINEROTO, dan Tangki Liquid berhasil di-reset');
  };

  const handleResetRequests = () => {
    markExplicitOperationsWrite();
    if (
      getEffectiveRoleForState().canWriteCloudMaster &&
      cloudAuthRole === 'ADMINISTRATOR' &&
      stateRef.current.cloudWorkspaceId
    ) {
      void deleteTransactionsByTypes(stateRef.current.cloudWorkspaceId, ['REQUEST']).catch(err =>
        console.error('Reset requests cloud error:', err)
      );
    }
    setState(prev => ({
      ...prev,
      transactions: { ...prev.transactions, requests: [] }
    }));
    showToast('Kategori 4: Data pemesanan / permintaan bahan baku (RM) berhasil di-reset');
  };

  const handleResetUsages = () => {
    markExplicitOperationsWrite();
    if (
      getEffectiveRoleForState().canWriteCloudMaster &&
      cloudAuthRole === 'ADMINISTRATOR' &&
      stateRef.current.cloudWorkspaceId
    ) {
      void deleteTransactionsByTypes(stateRef.current.cloudWorkspaceId, ['USAGE']).catch(err =>
        console.error('Reset usages cloud error:', err)
      );
    }
    setState(prev => ({
      ...prev,
      transactions: { ...prev.transactions, usages: [], wipBatches: [] }
    }));
    showToast('Kategori 5: Data pemakaian bahan baku dan perintah kerja batch WIP berhasil di-reset');
  };

  return {
    handleResetAll,
    handleResetStockReceipts,
    handleResetRequests,
    handleResetUsages
  };
}
