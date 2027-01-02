import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { API_BASE, get, post, getToken, setToken, onSlowChange } from '../api';
import { emitChange, useChanges } from '../live';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

let toastSeq = 0;
const TOAST_KINDS = ['deposit', 'withdrawal', 'payment', 'news', 'support', 'spin', 'task', 'event']; // lo demás ya se ve en su pantalla
const DEFAULT_COIN = { name: 'CoinsPuzz', symbol: 'CPZ', value: 0.01 };
const wsUrl = () => {
  const url = new URL(`${API_BASE || window.location.origin}/ws`);
  url.protocol = url.protocol.replace('http', 'ws');
  return url;
};

// Las horas llegan como tiempo restante, para no depender del reloj del dispositivo.
const timed = (e) => e && { ...e, startsAt: Date.now() + e.startsInMs, endsAt: Date.now() + e.endsInMs };
const ends = (r) => r && { ...r, endsAt: Date.now() + r.endsInMs };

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
    const token = getToken();
    if (!token) return true;
    try {
      const me = await get('/auth/me');
      setUser(me.user);
      setWallet(me.wallet);
      setUnread(me.unread || 0);
      return true;
    } catch (e) {
      if (e.code === 'SUSPENDED') toast(e.message, 'err');
      else if (e.status !== 401) return false;
      if (getToken() !== token) return true; // era una sesión anterior: ya hay otra
      setToken(null);
      setUser(null);
      setWallet(null);
      return true;
    }
  }, [toast]);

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

  const loadRanking = useCallback(() => get('/rankings').then(d => setRanking(ends(d))).catch(() => {}), []);

  const loadPublic = useCallback(async () => {
    loadEvent();
    loadRanking();
    try {
      const [c, a] = await Promise.all([get('/config'), get('/activity?limit=30')]);
      setConfig(c);
      setActivity(a);
      setOffline(false);
    } catch (e) {
      setOffline(!!e.network);
    }
  }, [loadEvent, loadRanking]);

  // Respaldo del tiempo real: refresco periódico, más rápido si no hay conexión.
  useEffect(() => { loadPublic(); }, [loadPublic]);
  useEffect(() => {
    const t = setInterval(() => { loadPublic(); if (!live) emitChange('*'); }, offline ? 8000 : live ? 60000 : 20000);
    return () => clearInterval(t);
  }, [loadPublic, offline, live]);

  useChanges(['me', 'day'], refreshMe);
  useChanges(['settings', 'activity'], loadPublic);
  // Al volver a la pestaña o desbloquear el móvil, todo se pone al día.
  useEffect(() => {
    const visible = () => { if (!document.hidden) emitChange('*'); };
    document.addEventListener('visibilitychange', visible);
    return () => document.removeEventListener('visibilitychange', visible);
  }, []);

  // Tiempo real. Se vuelve a abrir al entrar o cambiar de cuenta para recibir sus avisos.
  const userId = user?.id;
  useEffect(() => {
    let closed = false;
    let retry;
    let ws;
    let lost = false;
    const connect = () => {
      ws = new WebSocket(wsUrl());
      ws.onopen = () => { if (getToken()) ws.send(JSON.stringify({ token: getToken() })); setLive(true); if (lost) emitChange('*'); lost = false; }; // lo perdido sin conexión
      ws.onmessage = (ev) => {
        const { type, payload } = JSON.parse(ev.data);
        if (type === 'activity') setActivity(a => [payload, ...(a || []).filter(x => x.id !== payload.id)].slice(0, 30));
        if (type === 'rankings') setRanking(ends(payload));
        if (type === 'event') setEvent(timed(payload));
        if (type === 'changed') emitChange(payload.topic);
        if (type === 'notification') {
          emitChange('me');
          if (TOAST_KINDS.includes(payload.kind)) toast(payload.title);
        }
      };
      ws.onclose = () => {
        if (closed) return;
        setLive(false);
        lost = true;
        refreshMe(); // si la sesión se cerró desde el servidor, aquí se nota
        retry = setTimeout(connect, 12000);
      };
    };
    connect();
    return () => { closed = true; clearTimeout(retry); ws.close(); };
  }, [userId, refreshMe, toast]);

  const enter = useCallback(async (path, body) => {
    const out = await post(path, body);
    if (!out.token) { if (out.user) setUser(out.user); return out; } // falta el código, o ya había sesión
    setToken(out.token);
    setUser(out.user);
    await refreshMe();
    return out;
  }, [refreshMe]);

  return (
    <Ctx.Provider value={{
      user, wallet, unread, booting, live, slow, offline, config, coin: config?.coin || DEFAULT_COIN,
      activity, ranking, loadRanking, event, loadEvent, toasts, toast, refreshMe, setUnread, setWallet,
      login: (identifier, password) => enter('/auth/login', { identifier, password }),
      register: (data) => enter('/auth/register', data),
      changePassword: (current, next) => enter('/auth/password', { current, next }),
      googleLogin: (google, ref, username) => enter('/auth/google', { ...google, ref, username }),
      needsGoogle: !!user && !user.googleLinked && !user.telegramLinked && !!config?.google?.toPlay,
      telegramLogin: (path, data) => enter(`/auth/telegram${path}`, data),
      enterPass: (pass) => enter('/auth/pass/enter', { pass }),
      changeUsername: (username) => enter('/auth/username', { username }),
      linkGoogle: (google, password) => enter('/auth/google/link', { ...google, password }),
      confirmCode: (ticket, code) => enter('/auth/code', { ticket, code }),
      resendCode: (ticket) => post('/auth/code/resend', { ticket })
    }}>
      {children}
    </Ctx.Provider>
  );
}
