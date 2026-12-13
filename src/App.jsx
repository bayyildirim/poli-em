import { lazy, Suspense } from 'react';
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

// İkincil sayfalar yalnızca ziyaret edildiğinde yüklenir — ilk açılış paketini küçültür
const Companies = lazy(() => import('./pages/Companies'));
const MainCategories = lazy(() => import('./pages/MainCategories'));
const ZeyilDefinitions = lazy(() => import('./pages/ZeyilDefinitions'));
const Branches = lazy(() => import('./pages/Branches'));
const Users = lazy(() => import('./pages/Users'));
const WatcherSetup = lazy(() => import('./pages/WatcherSetup'));
const ChangeLog = lazy(() => import('./pages/ChangeLog'));
const QuotaTracking = lazy(() => import('./pages/QuotaTracking'));
const QuotaWidget = lazy(() => import('./pages/QuotaWidget'));
const ProductionShare = lazy(() => import('./pages/ProductionShare'));
const QuotaMatrix = lazy(() => import('./pages/QuotaMatrix'));
const QuotaAlerts = lazy(() => import('./pages/QuotaAlerts'));
const Maintenance = lazy(() => import('./pages/Maintenance'));
const ThemeSettings = lazy(() => import('./pages/ThemeSettings'));
const Duplicates = lazy(() => import('./pages/Duplicates'));
const MonthlyReports = lazy(() => import('./pages/MonthlyReports'));
const TargetManagement = lazy(() => import('./pages/TargetManagement'));
const MyTargets = lazy(() => import('./pages/MyTargets'));
const Feedback = lazy(() => import('./pages/Feedback'));
const ExtractionPatterns = lazy(() => import('./pages/ExtractionPatterns'));
const Finance = lazy(() => import('./pages/Finance'));
const CommissionReconciliation = lazy(() => import('./pages/CommissionReconciliation'));

const RouteLoader = () => (
  <div className="flex items-center justify-center py-20">
    <div className="w-7 h-7 border-3 border-primary/25 border-t-primary rounded-full animate-spin" />
  </div>
);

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
      <Suspense fallback={<RouteLoader />}>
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
      </Suspense>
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