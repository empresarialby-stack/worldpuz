import React from 'react';
import { whenModeReady, isLocalMode } from '../api';

// Aviso persistente cuando la aplicación funciona sin backend (sitio estático):
// el motor local guarda los datos solo en este navegador.
export default function LocalBanner() {
  const [local, setLocal] = React.useState(isLocalMode());
  React.useEffect(() => { whenModeReady().then(m => setLocal(m === 'local')); }, []);
  if (!local) return null;
  return (
    <div className="local-banner" role="note">
      <b>Modo demo local</b> — no hay servidor conectado: los datos se guardan solo en este
      navegador y no se comparten entre dispositivos. Para la operación real con base de datos,
      despliega el backend Node (ver DEPLOY.md del proyecto).
    </div>
  );
}
