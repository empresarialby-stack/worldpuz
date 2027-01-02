import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';

// «Continuar con Google» con el diseño de la web. El ID de cliente llega del servidor (GOOGLE_CLIENT_ID);
// sin él no hay botón. Abre la ventana de Google y entrega { access }, que comprueba el servidor.
// Si esa ventana no funciona en algún navegador, queda el botón de Google, que entrega { credential }.
const GSI_SRC = 'https://accounts.google.com/gsi/client';
// Google no deja entrar desde el navegador que llevan dentro algunas aplicaciones.
const IN_APP = /FBAN|FBAV|Instagram|; wv\)/.test(navigator.userAgent);

let gsiPromise = null;
function loadGsi() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  gsiPromise ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GSI_SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { gsiPromise = null; s.remove(); reject(new Error('no carga')); };
    document.head.appendChild(s);
  });
  return gsiPromise;
}

const GoogleLogo = () => (
  <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

export default function GoogleButton({ onGoogle, busy = false }) {
  const clientId = useApp().config?.google?.clientId;
  const hostRef = useRef(null);
  const client = useRef(null);
  const latest = useRef();
  latest.current = onGoogle;
  const [state, setState] = useState('loading'); // loading | ready | failed
  const [closed, setClosed] = useState(false);
  const [classic, setClassic] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // La ventana solo se abre si se pide en el mismo toque: el código de Google se carga antes.
  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    setState('loading');
    loadGsi().then(() => {
      if (cancelled) return;
      client.current = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId, scope: 'openid email profile', prompt: 'select_account',
        callback: (r) => {
          if (cancelled) return;
          if (r?.access_token) { setClosed(false); latest.current?.({ access: r.access_token }); } else setClosed(true);
        },
        error_callback: (e) => { if (!cancelled) { if (e?.type === 'popup_closed') setClosed(true); else setClassic(true); } }
      });
      setState('ready');
    }).catch(() => { if (!cancelled) setState('failed'); });
    return () => { cancelled = true; };
  }, [clientId, attempt]);

  useEffect(() => {
    if (!classic || state !== 'ready' || !hostRef.current) return;
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: (r) => { if (r?.credential) latest.current?.({ credential: r.credential }); }
    });
    window.google.accounts.id.renderButton(hostRef.current, {
      type: 'standard', theme: document.documentElement.dataset.theme === 'dark' ? 'filled_black' : 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', logo_alignment: 'center',
      width: Math.min(320, hostRef.current.parentElement?.clientWidth || 320)
    });
  }, [classic, state, clientId]);

  if (!clientId) return null;
  return (
    <div className="google-btn-wrap">
      {IN_APP && <p className="note">Google no funciona dentro de esta aplicación. Abre worldpuzz.com en Chrome o Safari para continuar.</p>}
      {state === 'failed'
        ? <p className="note" role="alert">No se pudo cargar el acceso con Google. <button type="button" className="btn btn-soft btn-sm" onClick={() => setAttempt(a => a + 1)}>Reintentar</button></p>
        : classic
          ? <><small>La ventana no se pudo abrir. Prueba con el botón de Google:</small><div ref={hostRef} className="google-btn-host" /></>
          : (
            <button type="button" className="btn btn-lg btn-block btn-google" disabled={busy || state !== 'ready'}
              onClick={() => { setClosed(false); client.current.requestAccessToken(); }}>
              <span className="google-logo"><GoogleLogo /></span>{busy ? 'Comprobando con Google…' : 'Continuar con Google'}
            </button>
          )}
      {closed && !classic && !busy && <button type="button" className="link-btn" onClick={() => setClassic(true)}>¿Se cerró la ventana sin entrar? Prueba de otra forma</button>}
    </div>
  );
}
