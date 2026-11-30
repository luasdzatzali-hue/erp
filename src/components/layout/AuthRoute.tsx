import { useErp } from '../../context/ErpContext';
import { AuthPortalView } from '../views/AuthPortalView';

export function AuthRoute() {
  const erp = useErp();
  const { state, setupStatus, authViewKey, showToast } = erp;
  const themeMode = erp.isDaylightTheme ? 'daylight' : 'midnight';

  return (
    <div
      key={`auth-portal-shell-${authViewKey}`}
      className="min-h-screen w-full overflow-y-auto bg-background text-foreground font-sans"
    >
      <AuthPortalView
        key={`auth-portal-${authViewKey}`}
        state={state}
        theme={themeMode}
        onToggleTheme={erp.handleToggleTheme}
        setupStatus={setupStatus}
        cloudFactoryName={erp.cloudFactoryName}
        firebaseUser={erp.firebaseUser}
        cloudAuthRole={erp.cloudAuthRole}
        isSyncingCloud={erp.isSyncingCloud}
        authError={erp.authErrorBanner}
        onClearAuthError={() => erp.setAuthErrorBanner(null)}
        onRetryCheckSetup={erp.runSetupCheck}
        onCompleteFirstAdminSetup={erp.handleCompleteFirstAdminSetup}
        onGoogleCloudLogin={erp.handleGoogleCloudLogin}
        onFirebaseSignOut={erp.handleFirebaseSignOut}
        onLoginSuccess={erp.handleLoginSuccess}
        showToast={showToast}
      />
    </div>
  );
}
