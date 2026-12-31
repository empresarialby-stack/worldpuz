import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';

// Botón «Continuar con Google» (Google Identity Services). El ID de cliente llega del servidor
// (GOOGLE_CLIENT_ID); sin él no hay botón y se entra con usuario y contraseña.
const GSI_SRC = 'https://accounts.google.com/gsi/client';
// Google no deja entrar desde el navegador que llevan dentro algunas aplicaciones.
const IN_APP = /FBAN|FBAV|Instagram|; wv\)/.test(navigator.userAgent);

let gsiPromise = null;
function loadGsi() {
  if (window.google?.accounts?.id) return Promise.resolve();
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

export default function GoogleButton({ onCredential }) {
  const clientId = useApp().config?.google?.clientId;
  const hostRef = useRef(null);
  const latest = useRef();
  latest.current = onCredential;
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    setFailed(false);
    loadGsi().then(() => {
      if (cancelled || !hostRef.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (response) => { if (response?.credential) latest.current?.(response.credential); }
      });
      window.google.accounts.id.renderButton(hostRef.current, {
        type: 'standard', theme: 'filled_black', size: 'large', text: 'continue_with', shape: 'pill', logo_alignment: 'center',
        width: Math.min(320, hostRef.current.parentElement?.clientWidth || 320)
      });
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [clientId, attempt]);

  if (!clientId) return null;
  return (
    <div className="google-btn-wrap">
      {IN_APP && <p className="note">Google no funciona dentro de esta aplicación. Abre worldpuz en Chrome o Safari para continuar.</p>}
      {failed
        ? <p className="note" role="alert">No se pudo cargar el botón de Google. <button type="button" className="btn btn-soft btn-sm" onClick={() => setAttempt(a => a + 1)}>Reintentar</button></p>
        : <div ref={hostRef} className="google-btn-host" />}
    </div>
  );
}
