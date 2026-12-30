import React, { useEffect, useRef, useState } from 'react';

// Botón «Continuar con Google» (Google Identity Services).
// Requiere la variable de compilación VITE_GOOGLE_CLIENT_ID (ID de cliente
// OAuth de la plataforma). Sin ese ID el botón no se muestra y el acceso
// sigue siendo con usuario/contraseña.
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
export const googleEnabled = !!CLIENT_ID;
const GSI_SRC = 'https://accounts.google.com/gsi/client';

let gsiPromise = null;
function loadGsi() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gsiPromise) return gsiPromise;
  gsiPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GSI_SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => { gsiPromise = null; reject(new Error('No se pudo cargar Google Sign-In (¿sin conexión o contexto no seguro?)')); };
    document.head.appendChild(s);
  });
  return gsiPromise;
}

export default function GoogleButton({ onCredential, onError }) {
  const hostRef = useRef(null);
  const [visible, setVisible] = useState(!!CLIENT_ID);

  useEffect(() => {
    if (!CLIENT_ID) return;
    let cancelled = false;
    loadGsi().then(() => {
      if (cancelled || !window.google?.accounts?.id || !hostRef.current) return;
      window.google.accounts.id.initialize({
        client_id: CLIENT_ID,
        callback: (response) => {
          if (response?.credential) onCredential(response.credential);
        }
      });
      window.google.accounts.id.renderButton(hostRef.current, {
        type: 'standard',
        theme: 'filled_black',
        size: 'large',
        text: 'continue_with',
        shape: 'pill',
        logo_alignment: 'center',
        width: Math.min(320, hostRef.current.parentElement?.clientWidth || 320)
      });
    }).catch((e) => {
      setVisible(false);
      onError && onError(e.message);
    });
    return () => { cancelled = true; };
  }, [onCredential, onError]);

  if (!visible) return null;
  return (
    <div className="google-btn-wrap">
      <div ref={hostRef} className="google-btn-host" />
    </div>
  );
}
