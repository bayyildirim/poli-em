import { Toaster } from "@/components/ui/toaster"
import { Toaster as SonnerToaster } from "@/components/ui/sonner"
import { useIsRestoring } from '@tanstack/react-query'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { queryClientInstance, queryPersistenceOptions } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes, Navigate } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import Layout from './components/Layout';
import AnimatedRoutes from './components/AnimatedRoutes';
import InitialRedirect from './components/InitialRedirect';
import Dashboard from './pages/Dashboard';
import Policies from './pages/Policies';
import Companies from './pages/Companies';
import MainCategories from './pages/MainCategories';
import ZeyilDefinitions from './pages/ZeyilDefinitions';
import Branches from './pages/Branches';
import Users from './pages/Users';
import WatcherSetup from './pages/WatcherSetup';
import ChangeLog from './pages/ChangeLog';
import QuotaTracking from './pages/QuotaTracking';
import QuotaWidget from './pages/QuotaWidget';
import ProductionShare from './pages/ProductionShare';
import QuotaMatrix from './pages/QuotaMatrix';
import QuotaAlerts from './pages/QuotaAlerts';

import Maintenance from './pages/Maintenance';
import ThemeSettings from './pages/ThemeSettings';
import Duplicates from './pages/Duplicates';
import MonthlyReports from './pages/MonthlyReports';
import TargetManagement from './pages/TargetManagement';
import MyTargets from './pages/MyTargets';
import Feedback from './pages/Feedback';
import ExtractionPatterns from './pages/ExtractionPatterns';
import Finance from './pages/Finance';
import CommissionReconciliation from './pages/CommissionReconciliation';
import ReconciliationBelgeUpload from './pages/ReconciliationBelgeUpload';
import ReconciliationProgramUpload from './pages/ReconciliationProgramUpload';
import ReconciliationBankaUpload from './pages/ReconciliationBankaUpload';

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin, user } = useAuth();

  const isRestoring = useIsRestoring();

  if (isRestoring || isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      navigateToLogin();
      return null;
    }
  }

  return (
    <AnimatedRoutes>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<InitialRedirect user={user}><Dashboard /></InitialRedirect>} />
          <Route path="/policies" element={<Policies />} />
          <Route path="/companies" element={<Companies />} />
          <Route path="/main-categories" element={<MainCategories />} />
          <Route path="/zeyil-definitions" element={<ZeyilDefinitions />} />
          <Route path="/branches" element={<Branches />} />
          <Route path="/users" element={<Users />} />
          <Route path="/monthly-reports" element={<MonthlyReports />} />
          <Route path="/changelog" element={<ChangeLog />} />
          <Route path="/quota-tracking" element={<QuotaTracking />} />
          <Route path="/production-share" element={<ProductionShare />} />
          <Route path="/watcher" element={<WatcherSetup />} />
          <Route path="/quota-matrix" element={<QuotaMatrix />} />
          <Route path="/quota-alerts" element={<QuotaAlerts />} />
          
          <Route path="/maintenance" element={<Maintenance />} />
          <Route path="/theme-settings" element={<ThemeSettings />} />
          <Route path="/duplicates" element={<Duplicates />} />
          <Route path="/target-management" element={<TargetManagement />} />
          <Route path="/my-targets" element={<MyTargets />} />
          <Route path="/feedback" element={<Feedback />} />
          <Route path="/extraction-patterns" element={<ExtractionPatterns />} />
          <Route path="/finance" element={<Finance />} />
          <Route path="/commission-reconciliation" element={<CommissionReconciliation />} />
          <Route path="/reconciliation-belge" element={<Navigate to="/commission-reconciliation?tab=belge" replace />} />
          <Route path="/reconciliation-program" element={<Navigate to="/commission-reconciliation?tab=program" replace />} />
          <Route path="/reconciliation-banka" element={<Navigate to="/commission-reconciliation?tab=banka" replace />} />
        </Route>
        <Route path="/quota-widget" element={<QuotaWidget />} />
        <Route path="*" element={<PageNotFound />} />
      </Routes>
    </AnimatedRoutes>
  );
};

function App() {
  return (
    <AuthProvider>
      <PersistQueryClientProvider client={queryClientInstance} persistOptions={queryPersistenceOptions}>
        <Router>
          <AuthenticatedApp />
        </Router>
        <Toaster />
        <SonnerToaster position="top-center" richColors />
      </PersistQueryClientProvider>
    </AuthProvider>
  )
}

export default App