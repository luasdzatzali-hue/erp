import { lazy } from 'react';
import type { ContactFormData } from '@/components/ui/contact';
import { useErp } from '../../context/ErpContext';

const AdminPortalView = lazy(() => import('./AdminPortalView').then(m => ({ default: m.AdminPortalView })));
const WeeklyPlanningView = lazy(() => import('./WeeklyPlanningView').then(m => ({ default: m.WeeklyPlanningView })));
const DashboardView = lazy(() => import('./DashboardView').then(m => ({ default: m.DashboardView })));
const TankMonitoringView = lazy(() => import('./TankMonitoringView').then(m => ({ default: m.TankMonitoringView })));
const PermintaanView = lazy(() => import('./PermintaanView').then(m => ({ default: m.PermintaanView })));
const PenerimaanView = lazy(() => import('./PenerimaanView').then(m => ({ default: m.PenerimaanView })));
const StockOnHandView = lazy(() => import('./stock/StockOnHandView').then(m => ({ default: m.StockOnHandView })));
const PemakaianView = lazy(() => import('./PemakaianView').then(m => ({ default: m.PemakaianView })));
const MasterBOMView = lazy(() => import('./MasterBOMView').then(m => ({ default: m.MasterBOMView })));
const BOMCalculatorView = lazy(() => import('./BOMCalculatorView').then(m => ({ default: m.BOMCalculatorView })));
const ShiftSummaryView = lazy(() => import('./ShiftSummaryView').then(m => ({ default: m.ShiftSummaryView })));
const GoogleSheetsSyncView = lazy(() => import('./GoogleSheetsSyncView').then(m => ({ default: m.GoogleSheetsSyncView })));
const ContactSection = lazy(() => import('@/components/ui/contact').then(m => ({ default: m.ContactSection })));

export function WorkspaceViewRouter() {
  const erp = useErp();
  const { state, showToast } = erp;

  return (
    <>
      {state.currentTab === 'admin-portal' && (
        <AdminPortalView
          state={state}
          onSwitchTab={erp.handleSwitchTab}
          onOpenPdfModal={() => erp.setIsPdfReportModalOpen(true)}
          onOpenTankModal={() => erp.setIsTankModalOpen(true)}
          onOpenUserManagement={() => erp.setIsUserManagementOpen(true)}
          onOpenStockAdjustment={erp.handleOpenStockAdjustment}
          showToast={showToast}
        />
      )}

      {state.currentTab === 'weekly-planning' && (
        <WeeklyPlanningView
          state={state}
          onSaveWeeklyPlan={erp.handleSaveWeeklyPlan}
          onSelectWeeklyPlan={erp.handleSelectWeeklyPlan}
          onDeleteWeeklyPlan={erp.handleDeleteWeeklyPlan}
          onSwitchTab={erp.handleSwitchTab}
          showToast={showToast}
        />
      )}

      {state.currentTab === 'dashboard' && (
        <DashboardView
          state={state}
          liveLineStatus={erp.liveDashboardLineStatus}
          onOpenTankModal={() => erp.setIsTankModalOpen(true)}
          onSwitchTab={erp.handleSwitchTab}
          onTransferStock={erp.handleTransferStock}
          onProduceCartons={erp.handleProduceCartons}
          onStartSkuProduction={erp.handleStartSkuProduction}
          onStartMultipleSkus={erp.handleStartMultipleSkus}
          onStartLineBatchRuns={erp.handleStartLineBatchRuns}
          onCompleteLineRun={erp.handleCompleteLineRun}
          onResumeLineRun={erp.handleResumeLineRun}
          onRecordMaterialShortage={erp.handleTriggerMaterialShortageStop}
          onUpdateRunHoldingTank={erp.handleUpdateRunHoldingTank}
          onStopSkuProduction={erp.handleStopSkuProduction}
          onStopAllSkuProduction={erp.handleStopAllSkuProduction}
          onTriggerShiftHandover={() =>
            erp.handleTriggerShiftHandover({ isAutomatic: false, forceHandoverAll: true })
          }
          onSetRunSpeedMultiplier={erp.handleSetRunSpeedMultiplier}
          onAddProductionLine={erp.handleAddProductionLine}
          onUpdateProductionLine={erp.handleUpdateProductionLine}
          onDeleteProductionLine={erp.handleDeleteProductionLine}
          onSetProductionLinesCount={erp.handleSetProductionLinesCount}
          onOpenPdfModal={() => erp.setIsPdfReportModalOpen(true)}
          onChangeSku={erp.handleSkuChangeover}
          onOpenStationMonitor={erp.handleOpenStationMonitor}
          focusedLineId={erp.focusedLineId}
          onClearFocusedLine={() => erp.setFocusedLineId(null)}
          showToast={showToast}
        />
      )}

      {state.currentTab === 'tank-monitoring' && (
        <TankMonitoringView
          state={state}
          onUpdateTankItem={erp.handleUpdateTankItem}
          onTopUpTank={erp.handleTopUpTank}
          onTransferTanks={erp.handleTransferBetweenTanks}
          showToast={showToast}
          onSwitchTab={erp.handleSwitchTab}
          focusedTankId={erp.focusedTankId}
          onClearFocusedTank={() => erp.setFocusedTankId(null)}
        />
      )}

      {state.currentTab === 'permintaan' && (
        <PermintaanView
          state={state}
          onCreateRequest={erp.handleCreateRequest}
          onCreateMultipleRequests={erp.handleCreateMultipleRequests}
          onJumpToReceive={erp.handleJumpToReceive}
          onSwitchTab={erp.handleSwitchTab}
          onOpenStockAdjustment={erp.handleOpenStockAdjustment}
          deepLinkSlip={erp.deepLinkSlip}
          onClearDeepLinkSlip={() => {
            erp.setDeepLinkSlip(null);
            if (window.location.hash.includes('bon=') || window.location.hash.includes('req=')) {
              window.location.hash = 'tab=permintaan';
            }
          }}
          showToast={showToast}
        />
      )}

      {state.currentTab === 'penerimaan' && (
        <PenerimaanView
          state={state}
          onReceiveMaterial={erp.handleReceiveMaterial}
          preselectedRequestId={erp.preselectedRequestId}
          onOpenStockAdjustment={erp.handleOpenStockAdjustment}
          onSwitchTab={erp.handleSwitchTab}
          showToast={showToast}
        />
      )}

      {state.currentTab === 'stock-onhand' && (
        <StockOnHandView state={state} onSwitchTab={erp.handleSwitchTab} />
      )}

      {state.currentTab === 'pemakaian' && <PemakaianView />}

      {state.currentTab === 'master' && (
        <MasterBOMView
          state={state}
          onAddMaterial={erp.handleAddMaterial}
          onUpdateMaterial={erp.handleUpdateMaterial}
          onDeleteMaterial={erp.handleDeleteMaterial}
          onImportMaterials={erp.handleImportMaterials}
          onOpenStockAdjustment={erp.handleOpenStockAdjustment}
          onAddWip={erp.handleAddWip}
          onUpdateWip={erp.handleUpdateWip}
          onDeleteWip={erp.handleDeleteWip}
          onAddSku={erp.handleAddSku}
          onUpdateSku={erp.handleUpdateSku}
          onDeleteSku={erp.handleDeleteSku}
          onSaveSkuBomRouting={erp.handleSaveSkuBomRouting}
          onCloneSkuBom={erp.handleCloneSkuBom}
          onUpdateSkuBomStatus={erp.handleUpdateSkuBomStatus}
          onImportBomRoutings={erp.handleImportBomRoutings}
          onImportSkus={erp.handleImportSkus}
          onAddSkuWip={erp.handleAddSkuWip}
          onDeleteSkuWip={erp.handleDeleteSkuWip}
          onImportSkuWips={erp.handleImportSkuWips}
          onAddWipMat={erp.handleAddWipMat}
          onDeleteWipMat={erp.handleDeleteWipMat}
          onAddRecipe={erp.handleAddRecipe}
          onUpdateRecipe={erp.handleUpdateRecipe}
          onDeleteRecipe={erp.handleDeleteRecipe}
          onImportRecipes={erp.handleImportRecipes}
          onAddMaterialToRecipe={erp.handleAddMaterialToRecipe}
          onAddMultipleMaterialsToRecipe={erp.handleAddMultipleMaterialsToRecipe}
          onUpdateRecipeItem={erp.handleUpdateRecipeItem}
          onDeleteMaterialFromRecipe={erp.handleDeleteMaterialFromRecipe}
          onAddMachine={erp.handleAddMachine}
          onDeleteMachine={erp.handleDeleteMachine}
          onImportMachines={erp.handleImportMachines}
          onStartMachineChangeover={erp.handleStartMachineChangeover}
          onCompleteMachineChangeover={erp.handleCompleteMachineChangeover}
          onCancelMachineChangeover={erp.handleCancelMachineChangeover}
          onAddTank={erp.handleAddTank}
          onUpdateTank={erp.handleUpdateTankItem}
          onDeleteTank={erp.handleDeleteTank}
          onImportTanks={erp.handleImportTanks}
          onAddOperator={erp.handleAddOperator}
          onUpdateOperator={erp.handleUpdateOperator}
          onDeleteOperator={erp.handleDeleteOperator}
          onAddManagement={erp.handleAddManagement}
          onToggleManagementAccess={erp.handleToggleManagementAccess}
          onDeleteManagement={erp.handleDeleteManagement}
          onChangeAdminPin={erp.handleChangePin}
          onOpenAdminModal={() => erp.setIsAdminModalOpen(true)}
          onOpenUserManagement={() => erp.setIsUserManagementOpen(true)}
          onSwitchTab={erp.handleSwitchTab}
          showToast={showToast}
        />
      )}

      {state.currentTab === 'bom-calculator' && (
        <BOMCalculatorView
          state={state}
          onSwitchTab={erp.handleSwitchTab}
          onQuickGenerateRequest={erp.handleCreateRequest}
          showToast={showToast}
        />
      )}

      {state.currentTab === 'shift-summary' && (
        <ShiftSummaryView
          state={state}
          onSwitchTab={erp.handleSwitchTab}
          onOpenPdfModal={() => erp.setIsPdfReportModalOpen(true)}
          showToast={showToast}
        />
      )}

      {state.currentTab === 'sheets-sync' && (
        <GoogleSheetsSyncView state={state} onSwitchTab={erp.handleSwitchTab} showToast={showToast} />
      )}

      {state.currentTab === 'contact' && (
        <ContactSection
          brandName={state.factoryName || 'ProdTrack MES Support'}
          title="Dukungan Teknis & Integrasi Operasional Pabrik"
          mainMessage="Hubungi Tim Engineering"
          contactEmail="support@prodtrack-mes.local"
          ctaLabel="Kirim Tiket"
          navLinks={[
            { label: 'Dashboard', href: '#tab=dashboard', onClick: () => erp.handleSwitchTab('dashboard') },
            { label: 'Tangki WIP', href: '#tab=tank-monitoring', onClick: () => erp.handleSwitchTab('tank-monitoring') },
            { label: 'Permintaan Material', href: '#tab=permintaan', onClick: () => erp.handleSwitchTab('permintaan') },
            { label: 'Ringkasan Shift', href: '#tab=shift-summary', onClick: () => erp.handleSwitchTab('shift-summary') }
          ]}
          projectTypeOptions={erp.contactProjectTypeOptions}
          onSubmit={(data: ContactFormData) => {
            showToast(`Pesan dukungan dari ${data.name} berhasil dicatat (${data.projectType.length} topik).`);
          }}
        />
      )}
    </>
  );
}
