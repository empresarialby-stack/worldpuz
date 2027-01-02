import React, { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useApp } from './context/AppContext';
import { Toasts, Loader, Button } from './components/UI';
import TopBar from './components/TopBar';
import ConfirmGoogle from './components/ConfirmGoogle';
import BottomNav from './components/BottomNav';

import { inTelegram, telegramId } from './telegram';
import Payments from './pages/Payments';
import { EnterPass, TelegramEntry } from './pages/Telegram';
import Login from './pages/Login';
import Register from './pages/Register';
import Home from './pages/Home';
import Plans from './pages/Plans';
import { Privacy, Terms } from './pages/Legal';
import Play from './pages/Play';
import Game from './pages/Game';
import Duel from './pages/Duel';
import Tasks from './pages/Tasks';
import Roulette from './pages/Roulette';
import Invite from './pages/Invite';
import ProfileLayout from './pages/profile/ProfileLayout';
import Account from './pages/profile/Account';
import Wallet from './pages/profile/Wallet';
import Swap from './pages/profile/Swap';
import Deposits from './pages/profile/Deposits';
import Withdrawals from './pages/profile/Withdrawals';
import History from './pages/profile/History';
import Support from './pages/profile/Support';
import Community from './pages/profile/Community';

const AdminApp = lazy(() => import('./admin/AdminApp'));

function RequireAuth() {
  const { user, booting } = useApp();
  const location = useLocation();
  if (booting) return <Loader label="Abriendo tu cuenta…" />;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  return <Outlet />;
}

// Lo que no se puede usar sin confirmar Google: queda solo el aviso que pone Layout.
const RequireGoogle = () => (useApp().needsGoogle ? null : <Outlet />);

function Layout() {
  const { needsGoogle } = useApp();
  return (
    <>
      <TopBar />
      <main className="app-shell">{needsGoogle && <ConfirmGoogle />}<Outlet /></main>
      <BottomNav />
    </>
  );
}

// Un fallo al dibujar muestra un mensaje en vez de dejar la pantalla en blanco.
class ErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page-center">
        <div className="card" style={{ maxWidth: 440 }}>
          <h2>Algo falló en esta pantalla</h2>
          <p className="muted">Vuelve a cargar la página. Si se repite, envía este texto a soporte:</p>
          <pre className="error-detail">{String(this.state.error?.message || this.state.error)}</pre>
          <Button onClick={() => window.location.assign('/')}>Volver a Inicio</Button>
        </div>
      </div>
    );
  }
}

function ConnectionBanner() {
  const { slow, offline } = useApp();
  if (!slow && !offline) return null;
  return (
    <div className="conn-banner" role="status">
      <span className="spinner" />
      {offline ? 'Sin conexión con el servidor. Reintentando…' : 'Conectando con el servidor. La primera vez puede tardar un minuto.'}
    </div>
  );
}

export default function App() {
  const { toasts, user, booting } = useApp();
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  // También con una sesión abierta que no es la de este Telegram: hay que unirla.
  const entry = inTelegram && user?.telegramId !== telegramId && !/^\/(privacy|terms|payments|admin)/.test(pathname);
  return (
    <ErrorBoundary>
      <ConnectionBanner />
      {entry ? booting ? <Loader label="Abriendo tu cuenta…" /> : <TelegramEntry /> : (
      <Suspense fallback={<Loader />}>
        <Routes>
          <Route path="/login" element={inTelegram ? <Navigate to="/" replace /> : <Login />} />
          <Route path="/enter" element={<EnterPass />} />
          <Route path="/register" element={<Register />} />
          <Route path="/admin/*" element={<AdminApp />} />
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
            <Route path="/plans" element={<Plans />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/payments" element={<Payments />} />
            <Route element={<RequireAuth />}>
              <Route element={<RequireGoogle />}>
                <Route path="/play" element={<Play />} />
                <Route path="/play/now" element={<Game key="day" />} />
                <Route path="/play/event" element={<Game key="event" event />} />
                <Route path="/play/duel" element={<Duel />} />
                <Route path="/tasks" element={<Tasks />} />
                <Route path="/roulette" element={<Roulette />} />
              </Route>
              <Route path="/invite" element={<Invite />} />
              <Route path="/profile" element={<ProfileLayout />}>
                <Route index element={<Account />} />
                <Route path="wallet" element={<Wallet />} />
                <Route element={<RequireGoogle />}>
                  <Route path="swap" element={<Swap />} />
                  <Route path="deposits" element={<Deposits />} />
                  <Route path="withdrawals" element={<Withdrawals />} />
                </Route>
                <Route path="history" element={<History />} />
                <Route path="support" element={<Support />} />
                <Route path="community" element={<Community />} />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      )}
      <Toasts items={toasts} />
    </ErrorBoundary>
  );
}
