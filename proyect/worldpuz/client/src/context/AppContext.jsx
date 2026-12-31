import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { API_BASE, get, post, getToken, setToken, onSlowChange } from '../api';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

let toastSeq = 0;
const TOAST_KINDS = ['deposit', 'withdrawal', 'payment', 'news', 'support', 'spin', 'event']; // lo demás ya se ve en su pantalla
const DEFAULT_COIN = { name: 'CoinsPuzz', symbol: 'CPZ', value: 0.01 };
const wsUrl = () => {
  const url = new URL(`${API_BASE || window.location.origin}/ws`);
  url.protocol = url.protocol.replace('http', 'ws');
  if (getToken()) url.searchParams.set('token', getToken());
  return url;
};

// Las horas llegan como tiempo restante, para no depender del reloj del dispositivo.
const timed = (e) => e && { ...e, startsAt: Date.now() + e.startsInMs, endsAt: Date.now() + e.endsInMs };

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [wallet, setWallet] = useState(null);
  const [unread, setUnread] = useState(0);
  const [booting, setBooting] = useState(() => !!getToken());
  const [live, setLive] = useState(false);
  const [slow, setSlow] = useState(false);
  const [offline, setOffline] = useState(false);
  const [config, setConfig] = useState(null);
  const [activity, setActivity] = useState(null);
  const [ranking, setRanking] = useState(null);
  const [event, setEvent] = useState(null);
  const [toasts, setToasts] = useState([]);

  const toast = useCallback((message, type = 'ok') => {
    const id = ++toastSeq;
    setToasts(t => [...t.slice(-2), { id, message, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4500);
  }, []);

  useEffect(() => onSlowChange(setSlow), []);

  // Solo un 401 cierra la sesión. Un fallo de red la conserva y se reintenta.
  const refreshMe = useCallback(async () => {
    if (!getToken()) return true;
    try {
      const me = await get('/auth/me');
      setUser(me.user);
      setWallet(me.wallet);
      setUnread(me.unread || 0);
      return true;
    } catch (e) {
      if (e.status !== 401) return false;
      setToken(null);
      setUser(null);
      setWallet(null);
      return true;
    }
  }, []);

  useEffect(() => {
    let timer;
    let stop = false;
    const boot = async () => {
      const done = await refreshMe();
      if (stop) return;
      if (done) setBooting(false);
      else timer = setTimeout(boot, 4000);
    };
    boot();
    return () => { stop = true; clearTimeout(timer); };
  }, [refreshMe]);

  // Va aparte: si falla, el resto de la página carga igual.
  const loadEvent = useCallback(() => get('/events/current').then(d => setEvent(timed(d.event))).catch(() => {}), []);

  const loadPublic = useCallback(async () => {
    loadEvent();
    try {
      const [c, a, r] = await Promise.all([get('/config'), get('/activity?limit=30'), get('/ranking')]);
      setConfig(c);
      setActivity(a);
      setRanking(r);
      setOffline(false);
    } catch (e) {
      setOffline(!!e.network);
    }
  }, [loadEvent]);

  // Respaldo del tiempo real: refresco periódico, más rápido si no hay conexión.
  useEffect(() => { loadPublic(); }, [loadPublic]);
  useEffect(() => {
    const t = setInterval(loadPublic, offline ? 8000 : live ? 60000 : 20000);
    return () => clearInterval(t);
  }, [loadPublic, offline, live]);

  // Tiempo real. Se vuelve a abrir al entrar o cambiar de cuenta para recibir sus avisos.
  const userId = user?.id;
  useEffect(() => {
    let closed = false;
    let retry;
    let ws;
    const connect = () => {
      ws = new WebSocket(wsUrl());
      ws.onopen = () => setLive(true);
      ws.onmessage = (ev) => {
        const { type, payload } = JSON.parse(ev.data);
        if (type === 'activity') setActivity(a => [payload, ...(a || []).filter(x => x.id !== payload.id)].slice(0, 30));
        if (type === 'ranking') setRanking(payload);
        if (type === 'event') setEvent(timed(payload));
        if (type === 'notification') {
          refreshMe();
          if (TOAST_KINDS.includes(payload.kind)) toast(payload.title);
        }
      };
      ws.onclose = () => {
        if (closed) return;
        setLive(false);
        retry = setTimeout(connect, 12000);
      };
    };
    connect();
    return () => { closed = true; clearTimeout(retry); ws.close(); };
  }, [userId, refreshMe, toast]);

  const enter = useCallback(async (path, body) => {
    const out = await post(path, body);
    setToken(out.token);
    setUser(out.user);
    await refreshMe();
    return out;
  }, [refreshMe]);

  return (
    <Ctx.Provider value={{
      user, wallet, unread, booting, live, slow, offline, config, coin: config?.coin || DEFAULT_COIN,
      activity, ranking, event, loadEvent, toasts, toast, refreshMe, setUnread, setWallet,
      login: (identifier, password) => enter('/auth/login', { identifier, password }),
      register: (data) => enter('/auth/register', data),
      googleLogin: (credential, ref) => enter('/auth/google', { credential, ref })
    }}>
      {children}
    </Ctx.Provider>
  );
}
