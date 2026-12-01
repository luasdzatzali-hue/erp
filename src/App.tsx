import { Toaster } from 'sonner';
import { Analytics } from '@vercel/analytics/react';
import { useErp } from './context/ErpContext';
import { LoginScreen } from './components/LoginScreen';
import { AuthRoute } from './components/layout/AuthRoute';
import { StationMonitorRoute } from './components/layout/StationMonitorRoute';
import { WorkspaceShell } from './components/layout/WorkspaceShell';

export default function App() {
  const erp = useErp();
  const { state, setupStatus, isDaylightTheme } = erp;

  return (
    <>
      {!state.isAuthenticated ? (
        setupStatus === 'needs_setup' ? (
          <AuthRoute />
        ) : (
          <LoginScreen />
        )
      ) : erp.activeStation ? (
        <StationMonitorRoute />
      ) : (
        <WorkspaceShell />
      )}
      <Toaster
        position="bottom-right"
        richColors
        theme={isDaylightTheme ? 'light' : 'dark'}
        closeButton
        duration={3200}
        toastOptions={{ className: 'font-sans text-xs border border-border shadow-xl' }}
      />
      <Analytics />
    </>
  );
}
