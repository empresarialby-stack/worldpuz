import React from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useApp } from './context/AppContext';
import { Toasts, Loader } from './components/UI';
import BottomNav from './components/BottomNav';

import Login from './pages/Login';
import Register from './pages/Register';
import Home from './pages/Home';
import Plans from './pages/Plans';
import Play from './pages/Play';
import Game from './pages/Game';
import Invite from './pages/Invite';
import ProfileLayout from './pages/profile/ProfileLayout';
import Account from './pages/profile/Account';
import Wallet from './pages/profile/Wallet';
import Deposits from './pages/profile/Deposits';
import Withdrawals from './pages/profile/Withdrawals';
import History from './pages/profile/History';
import Support from './pages/profile/Support';
import Community from './pages/profile/Community';
import AdminApp from './admin/AdminApp';
import LocalBanner from './components/LocalBanner';

function RequireAuth({ children }) {
  const { user, booting } = useApp();
  const location = useLocation();
  if (booting) return <div className="page-center"><Loader /></div>;
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />;
  return children;
}

// Red de seguridad de React: un fallo de render no deja la pantalla en
// blanco, muestra el error en pantalla (útil para soporte y depuración).
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ maxWidth: 640, margin: '8vh auto', padding: 20, fontFamily: 'monospace', fontSize: 13 }}>
          <h3 style={{ color: 'var(--red)' }}>Se produjo un error en la aplicación</h3>
          <pre style={{ whiteSpace: 'pre-wrap', background: 'rgba(255,255,255,0.06)', padding: 12, borderRadius: 10 }}>
            {String(this.state.error && (this.state.error.stack || this.state.error.message) || this.state.error)}
          </pre>
          <a href="/">Recargar la aplicación</a>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const { toasts } = useApp();
  const location = useLocation();
  const bare = location.pathname.startsWith('/admin') || location.pathname.startsWith('/login') || location.pathname.startsWith('/register');
  return (
    <>
      <LocalBanner />
      <ErrorBoundary>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/admin/*" element={<AdminApp />} />

        <Route path="/" element={<RequireAuth><Home /></RequireAuth>} />
        <Route path="/plans" element={<RequireAuth><Plans /></RequireAuth>} />
        <Route path="/play" element={<RequireAuth><Play /></RequireAuth>} />
        <Route path="/play/:puzzleId?" element={<RequireAuth><Game /></RequireAuth>} />
        <Route path="/invite" element={<RequireAuth><Invite /></RequireAuth>} />
        <Route path="/profile" element={<RequireAuth><ProfileLayout /></RequireAuth>}>
          <Route index element={<Account />} />
          <Route path="wallet" element={<Wallet />} />
          <Route path="deposits" element={<Deposits />} />
          <Route path="withdrawals" element={<Withdrawals />} />
          <Route path="history" element={<History />} />
          <Route path="support" element={<Support />} />
          <Route path="community" element={<Community />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </ErrorBoundary>

      {!bare && <BottomNav />}
      <Toasts items={toasts} />
    </>
  );
}
