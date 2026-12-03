import { HashRouter, Navigate, Route, Routes } from 'react-router';
import { AppShell } from './components/AppShell';
import { useArise } from './lib/context';
import { AriseProvider } from './lib/store';
import { AdminPage } from './pages/AdminPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { LoginPage } from './pages/LoginPage';
import { PlannerPage } from './pages/PlannerPage';
import { ProfilePage } from './pages/ProfilePage';
import { ResultsPage } from './pages/ResultsPage';
import { TodayPage } from './pages/TodayPage';

function AppRoutes() {
  const { authenticated, authLoading } = useArise();

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center font-mono text-sm text-sky-300">
        Loading ARISE...
      </div>
    );
  }

  if (!authenticated) {
    return <LoginPage />;
  }

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<TodayPage />} />
        <Route path="/planner" element={<PlannerPage />} />
        <Route path="/results" element={<ResultsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/leaderboard" element={<LeaderboardPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <AriseProvider>
      <HashRouter>
        <AppRoutes />
      </HashRouter>
    </AriseProvider>
  );
}
