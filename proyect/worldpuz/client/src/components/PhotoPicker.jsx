import React, { useRef, useState } from 'react';
import { del, upload } from '../api';
import { useApp } from '../context/AppContext';
import { Avatar, Button } from './UI';
import Icon from './Icons';

const SIDE = 320;

// Recorta la foto al centro y la reduce antes de subirla: así pesa poco y vale cualquier foto del móvil.
async function square(file) {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#edf2fc'; // fondo de las fotos con transparencia
    ctx.fillRect(0, 0, SIDE, SIDE);
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, SIDE, SIDE);
    const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', .86));
    if (!blob) throw new Error();
    return blob;
  } catch {
    throw new Error('No se pudo abrir esa foto. Prueba con una JPG o PNG.');
  } finally { URL.revokeObjectURL(src); }
}

export default function PhotoPicker() {
  const { user, toast, refreshMe } = useApp();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn, message) => {
    setBusy(true);
    try { await fn(); await refreshMe(); toast(message); } catch (e) { toast(e.message, 'err'); }
    setBusy(false);
  };
  const pick = (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    run(async () => {
      const form = new FormData();
      form.append('photo', await square(file), 'foto.jpg');
      await upload('/auth/photo', form);
    }, 'Foto guardada');
  };

  return (
    <div className="photo-picker">
      <Avatar name={user.username} photo={user.photo} size={84} />
      <input ref={input} type="file" accept="image/*" hidden onChange={pick} />
      <div>
        <Button variant="soft" className="btn-sm" disabled={busy} onClick={() => input.current.click()}><Icon name="image" size={15} /> {busy ? 'Guardando…' : user.photo ? 'Cambiar foto' : 'Poner foto'}</Button>
        {user.photo && <Button variant="ghost" className="btn-sm" disabled={busy} onClick={() => run(() => del('/auth/photo'), 'Foto quitada')}>Quitar</Button>}
      </div>
    </div>
  );
}
