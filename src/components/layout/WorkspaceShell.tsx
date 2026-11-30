import { Suspense, lazy } from 'react';
import { useErp } from '../../context/ErpContext';
import { ErrorBoundary } from '../ErrorBoundary';
import { FactoryDispatchStrip } from '../FactoryDispatchStrip';
import { GlobalCommandPalette } from '../GlobalCommandPalette';
import { GlobalModalManager } from '../GlobalModalManager';
import { Header } from '../Header';
import { OperationalWorkflowStepper } from '../OperationalWorkflowStepper';
import { Sidebar } from '../Sidebar';
import { ScadaLoadingSpinner } from '../scada/ScadaLoadingSpinner';
import { ViewRouter } from './ViewRouter';

const OperatorHubView = lazy(() =>
  import('../views/operator/OperatorHubView').then(m => ({ default: m.OperatorHubView }))
);

export function WorkspaceShell() {
  const erp = useErp();
  const { state, authViewKey } = erp;
  const themeMode = erp.isDaylightTheme ? 'daylight' : 'midnight';
  const isOperatorMode = erp.uiMode === 'operator';

  return (
    <div
      key={`app-shell-${authViewKey}`}
      className="h-screen w-screen overflow-hidden flex flex-col md:flex-row bg-background text-foreground font-sans select-none"
    >
      {!isOperatorMode && (
        <Sidebar
          isOpen={erp.isSidebarOpen}
          onClose={() => erp.setIsSidebarOpen(false)}
          onOpenMobileDrawer={() => erp.setIsSidebarOpen(true)}
          state={state}
          onSwitchTab={erp.handleSwitchTab}
          onOpenAdminModal={() => erp.setIsAdminModalOpen(true)}
          onOpenResetModal={() => erp.setIsResetModalOpen(true)}
          onLoadSampleData={erp.handleLoadSampleData}
          onExportData={erp.handleExportJSON}
          onOpenPdfModal={() => erp.setIsPdfReportModalOpen(true)}
          onOpenRoleSwitcher={() => erp.setIsRoleSwitcherOpen(true)}
          onOpenUserManagement={() => erp.setIsUserManagementOpen(true)}
          onSignOut={erp.handleSignOut}
        />
      )}

      <div className="flex-1 flex flex-col h-screen overflow-hidden min-w-0">
        {!isOperatorMode && (
          <Header
            state={state}
            theme={themeMode}
            onToggleTheme={erp.handleToggleTheme}
            onOpenSidebar={() => erp.setIsSidebarOpen(true)}
            onOpenAdminModal={() => erp.setIsAdminModalOpen(true)}
            onOpenTankModal={() => erp.setIsTankModalOpen(true)}
            onLoadSampleData={erp.handleLoadSampleData}
            onOpenPdfModal={() => erp.setIsPdfReportModalOpen(true)}
            onOpenRoleSwitcher={() => erp.setIsRoleSwitcherOpen(true)}
            onOpenUserManagement={() => erp.setIsUserManagementOpen(true)}
            onSwitchTab={erp.handleSwitchTab}
            onSignOut={erp.handleSignOut}
            onOpenCommandMenu={() => erp.setIsCommandMenuOpen(true)}
            isSyncingCloud={erp.isSyncingCloud}
            isCloudConnected={Boolean(erp.firebaseUser && erp.cloudAuthRole)}
            isCloudQuotaExceeded={erp.cloudQuotaStatus.isQuotaExceeded}
            offlinePendingCount={erp.offlineQueueStatus.pendingCount}
            isOfflineFlushing={erp.offlineQueueStatus.isFlushing}
            isNetworkOnline={erp.offlineQueueStatus.isOnline}
            onSyncOfflineQueueNow={() => void erp.handleSyncOfflineQueueNow()}
            currentViewTitle={erp.viewTitles[state.currentTab] || 'ProdTrack MES'}
            uiMode={erp.uiMode}
            onToggleUiMode={erp.toggleUiMode}
            canToggleUiMode={erp.canToggleUiMode}
          />
        )}

        {!isOperatorMode && <FactoryDispatchStrip />}

        {!isOperatorMode && state.currentTab !== 'contact' && (
          <OperationalWorkflowStepper state={state} onSwitchTab={erp.handleSwitchTab} />
        )}

        <main
          ref={erp.mainScrollRef}
          className="flex-1 overflow-y-auto p-3 sm:p-4 pb-20 md:pb-6 bg-background relative"
        >
          <ErrorBoundary>
            <Suspense fallback={<ScadaLoadingSpinner />}>
              {isOperatorMode ? <OperatorHubView /> : <ViewRouter />}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      <GlobalCommandPalette
        open={erp.isCommandMenuOpen}
        onOpenChange={erp.setIsCommandMenuOpen}
        state={state}
        theme={themeMode}
        onSwitchTab={erp.handleSwitchTab}
        onToggleTheme={erp.handleToggleTheme}
        onOpenTankModal={() => erp.setIsTankModalOpen(true)}
        onOpenPdfModal={() => erp.setIsPdfReportModalOpen(true)}
        onOpenStockAdjustment={erp.handleOpenStockAdjustment}
        onOpenRoleSwitcher={() => erp.setIsRoleSwitcherOpen(true)}
        onOpenUserManagement={() => erp.setIsUserManagementOpen(true)}
        onOpenCloudBackup={() => erp.setIsCloudBackupModalOpen(true)}
        onSelectTank={tankId => {
          erp.setFocusedTankId(tankId);
          erp.handleSwitchTab('tank-monitoring');
        }}
        onSelectLine={lineId => {
          erp.setFocusedLineId(lineId);
          erp.handleSwitchTab('dashboard');
        }}
      />

      <GlobalModalManager />
    </div>
  );
}
