import { Suspense, lazy } from 'react';
import { useErp } from '../../context/ErpContext';
import { ErrorBoundary } from '../ErrorBoundary';
import { GlobalModalManager } from '../GlobalModalManager';
import { ScadaLoadingSpinner } from '../scada/ScadaLoadingSpinner';

const LineStationMonitorView = lazy(() =>
  import('../views/LineStationMonitorView').then(m => ({ default: m.LineStationMonitorView }))
);
const CkStationMonitorView = lazy(() =>
  import('../views/CkStationMonitorView').then(m => ({ default: m.CkStationMonitorView }))
);

export function StationMonitorRoute() {
  const erp = useErp();
  const { state } = erp;
  const themeMode = erp.isDaylightTheme ? 'daylight' : 'midnight';

  return (
    <>
      <ErrorBoundary>
        <Suspense fallback={<ScadaLoadingSpinner />}>
          {erp.activeStation?.type === 'line' ? (
            <LineStationMonitorView
              state={state}
              lineId={erp.activeStation.id}
              theme={themeMode}
              onToggleTheme={erp.handleToggleTheme}
              onExitMonitor={erp.handleExitStationMonitor}
              onRecordMaterialReject={erp.handleRecordMaterialReject}
              onProduceCartons={erp.handleProduceCartons}
            />
          ) : erp.activeStation ? (
            <CkStationMonitorView
              state={state}
              machineId={erp.activeStation.id}
              theme={themeMode}
              onToggleTheme={erp.handleToggleTheme}
              onExitMonitor={erp.handleExitStationMonitor}
              onRecordMaterialReject={erp.handleRecordMaterialReject}
              onCompleteWipBatch={erp.handleCompleteWipBatch}
              onResumeWipBatch={erp.handleResumeWipBatch}
              onPauseWipBatch={erp.handlePauseWipBatch}
            />
          ) : null}
        </Suspense>
      </ErrorBoundary>
      <GlobalModalManager />
    </>
  );
}
