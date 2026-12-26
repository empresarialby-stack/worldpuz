import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, get, post, setToken, getToken, isLocalMode, whenModeReady } from '../api';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

let toastSeq = 0;

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [wallet, setWallet] = useState(null);
  const [gameStatus, setGameStatus] = useState(null);
  const [unread, setUnread] = useState(0);
  const [booting, setBooting] = useState(true);
  const [connected, setConnected] = useState('off'); // ws | poll | local | off
  const [activity, setActivity] = useState([]);
  const [ranking, setRanking] = useState([]);
  const [toasts, setToasts] = useState([]);
  const wsRef = useRef(null);
  const pollRef = useRef(null);

  const toast = useCallback((message, type = 'ok') => {
    const id = ++toastSeq;
    setToasts(t => [...t, { id, message, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4200);
  }, []);

  const refreshMe = useCallback(async () => {
    if (!getToken()) { setBooting(false); return; }
    try {
      const me = await get('/auth/me');
      setUser(me.user);
      setWallet(me.wallet);
      setGameStatus(me.game);
      setUnread(me.unread || 0);
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => { refreshMe(); }, [refreshMe]);

  // Actividad y ranking (carga inicial + respaldo por sondeo)
  const loadPublic = useCallback(async () => {
    try {
      const [a, r] = await Promise.all([get('/activity?limit=30'), get('/ranking')]);
      setActivity(a);
      setRanking(r);
    } catch {}
  }, []);

  useEffect(() => { loadPublic(); }, [loadPublic]);

  // WebSocket en tiempo real con respaldo por sondeo.
  useEffect(() => {
    let closed = false;
    let retryTimer = null;

    const connect = () => {
      if (closed) return;
      // Con despliegue dividido (VITE_API_URL) el WebSocket vive en el dominio del backend.
      const apiBase = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
      const proto = (apiBase ? apiBase : location.protocol === 'https:' ? 'https' : 'http').replace(/^http/, 'ws');
      const host = apiBase || `${location.host}`;
      const url = `${proto}://${host.replace(/^wss?:\/\//, '')}/ws${getToken() ? `?token=${encodeURIComponent(getToken())}` : ''}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;
      ws.onopen = () => { setConnected('ws'); if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'activity') setActivity(a => [msg.payload, ...a].slice(0, 30));
          if (msg.type === 'ranking') setRanking(msg.payload);
          if (msg.type === 'notification') {
            setUnread(u => u + 1);
            toast(`🔔 ${msg.payload.title}${msg.payload.body ? ' — ' + msg.payload.body : ''}`, 'info');
          }
          if (msg.type === 'wallet') refreshMe();
        } catch {}
      };
      ws.onclose = () => {
        setConnected(c => (c === 'ws' ? 'off' : c));
        wsRef.current = null;
        if (!closed) {
          if (!pollRef.current) {
            setConnected('poll');
            pollRef.current = setInterval(loadPublic, 8000);
          }
          retryTimer = setTimeout(connect, 20000);
        }
      };
      ws.onerror = () => { try { ws.close(); } catch {} };
    };

    connect();
    // Modo local (sitio estático sin backend): sin WebSocket, sondeo del motor local.
    let localPoll = null;
    whenModeReady().then((mode) => {
      if (closed) return;
      if (mode === 'local' || isLocalMode()) {
        if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
        setConnected('local');
        localPoll = setInterval(loadPublic, 8000);
      }
    });
    const slow = setInterval(loadPublic, 30000); // refresco de ranking/activity aunque haya WS
    return () => {
      closed = true;
      clearInterval(slow);
      if (pollRef.current) clearInterval(pollRef.current);
      if (retryTimer) clearTimeout(retryTimer);
      if (localPoll) clearInterval(localPoll);
      try { wsRef.current?.close(); } catch {}
    };
  }, [loadPublic, toast, refreshMe]);

  // En modo local no hay WebSocket: se sondean las notificaciones y se muestran las nuevas.
  useEffect(() => {
    let stop = false;
    let iv = null;
    let lastSeen = null;
    whenModeReady().then(async (mode) => {
      if (stop || mode !== 'local' || !getToken()) return;
      const tick = async () => {
        try {
          const out = await get('/notifications');
          setUnread(out.unread || 0);
          const ids = out.notifications.map(n => n.id);
          if (ids.length) {
            const maxId = Math.max(...ids);
            if (lastSeen !== null && maxId > lastSeen) {
              for (const n of out.notifications.filter(x => x.id > lastSeen).slice(0, 3).reverse()) {
                toast(`🔔 ${n.title}${n.body ? ' — ' + n.body : ''}`, 'info');
              }
            }
            lastSeen = maxId;
          }
        } catch {}
      };
      await tick();
      if (!stop) iv = setInterval(tick, 8000);
    });
    return () => { stop = true; if (iv) clearInterval(iv); };
  }, [toast]);

  const login = useCallback(async (identifier, password) => {
    const out = await post('/auth/login', { identifier, password });
    setToken(out.token);
    setUser(out.user);
    await refreshMe();
    await loadPublic();
    return out;
  }, [refreshMe, loadPublic]);

  const register = useCallback(async (data) => {
    const out = await api('/auth/register', { method: 'POST', body: data });
    setToken(out.token);
    setUser(out.user);
    await refreshMe();
    await loadPublic();
    return out;
  }, [refreshMe, loadPublic]);

  // Acceso con Google: el ID token lo valida el backend (o el motor local en modo demo).
  const googleLogin = useCallback(async (credential, ref) => {
    const out = await api('/auth/google', { method: 'POST', body: { credential, ref: ref || undefined } });
    setToken(out.token);
    setUser(out.user);
    await refreshMe();
    await loadPublic();
    return out;
  }, [refreshMe, loadPublic]);

  const refreshWallet = useCallback(async () => {
    try {
      const me = await get('/auth/me');
      setUser(me.user);
      setWallet(me.wallet);
      setGameStatus(me.game);
      setUnread(me.unread || 0);
    } catch {}
  }, []);

  // Sin cierre de sesión por diseño: la sesión queda fija en el dispositivo
  // para evitar cuentas múltiples (requisito de producto).
  return (
    <Ctx.Provider value={{
      user, wallet, gameStatus, unread, booting, connected, activity, ranking, toasts,
      toast, refreshMe, refreshWallet, login, register, googleLogin, setUnread
    }}>
      {children}
    </Ctx.Provider>
  );
}
