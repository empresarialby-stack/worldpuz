import React, { useEffect, useState } from 'react';
import { assetUrl } from '../asset';
import { adminApi } from './adminApi';
import { useAdmin } from './AdminApp';
import { useLive } from './live';
import { Card, Button, Modal, Field, Empty, Loader } from '../components/UI';
import Icon from '../components/Icons';
import { cpz, dateTime } from '../format';

// Biblioteca de puzzles: subir imágenes (SVG/PNG/JPG/WEBP), editarlas,
// activar/desactivar y consultar estadísticas de uso.
// Sin niveles: cada partida sale un puzzle aleatorio de la biblioteca activa.
export default function Library() {
  const { toast } = useAdmin();
  const [puzzles, setPuzzles] = useState(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [edit, setEdit] = useState(null); // {id, name, coin, image}
  const [form, setForm] = useState({ name: '', coin: '', image: null });
  const [busy, setBusy] = useState(false);

  const load = () => {
    adminApi('/library/puzzles').then(setPuzzles).catch(() => setPuzzles(p => p || []));
  };
  useEffect(() => { load(); }, []);
  useLive(['library', 'play'], load);

  const doUpload = async (e) => {
    e.preventDefault();
    if (!form.image) return toast('Selecciona una imagen', 'err');
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('name', form.name);
      fd.append('coin', form.coin);
      fd.append('image', form.image);
      await adminApi('/library/puzzles', { method: 'POST', formData: fd });
      toast('Imagen añadida a la biblioteca');
      setUploadOpen(false);
      setForm({ name: '', coin: '', image: null });
      load();
    } catch (err) { toast(err.message, 'err'); }
    finally { setBusy(false); }
  };

  const saveEdit = async () => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('name', edit.name);
      fd.append('coin', edit.coin);
      if (edit.imageFile) fd.append('image', edit.imageFile);
      await adminApi(`/library/puzzles/${edit.id}`, { method: 'PUT', formData: fd });
      toast('Puzzle actualizado');
      setEdit(null);
      load();
    } catch (e) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  const togglePuzzle = async (p) => {
    try { await adminApi(`/library/puzzles/${p.id}/toggle`, { method: 'POST' }); load(); }
    catch (e) { toast(e.message, 'err'); }
  };

  return (
    <>
      <div className="page-head">
        <h2>Puzzles</h2>
        <p>Sube imágenes de criptomonedas: cada partida elige una al azar entre las activas.</p>
      </div>
      <div className="filters">
        <Button variant="primary" onClick={() => setUploadOpen(true)}><Icon name="plus" size={14} /> Subir imagen</Button>
      </div>

      {!puzzles ? <Loader /> : puzzles.length === 0 ? <Empty icon="image" title="Biblioteca vacía" hint="Sube la primera imagen de criptomoneda." /> : (
        <div className="library-grid">
          {puzzles.map(p => (
            <div className="lib-card" key={p.id} style={{ opacity: p.active ? 1 : 0.55 }}>
              <img src={assetUrl(p.image)} alt={p.name} loading="lazy" />
              <div className="lib-body">
                <b style={{ fontSize: 13.5 }}>{p.name}</b>
                <small style={{ display: 'block', color: 'var(--muted)' }}>
                  {p.coin ? `${p.coin}, ` : ''}{p.plays} jugadas, {cpz(p.paid)} CPZ pagados
                </small>
                <small style={{ display: 'block', color: 'var(--muted)', marginTop: 2 }}>{dateTime(p.createdAt)}</small>
                <div className="actions-row" style={{ marginTop: 8 }}>
                  <Button variant={p.active ? 'danger' : 'success'} onClick={() => togglePuzzle(p)}>{p.active ? 'Desactivar' : 'Activar'}</Button>
                  <Button variant="soft" onClick={() => setEdit({ id: p.id, name: p.name, coin: p.coin, image: p.image, imageFile: null })}>
                    <Icon name="edit" size={13} /> Editar
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Subir imagen de puzzle" wide>
        <form onSubmit={doUpload}>
          <Field label="Nombre de la imagen"><input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Ej: Bitcoin" required /></Field>
          <Field label="Criptomoneda / temática"><input className="input" value={form.coin} onChange={e => setForm(f => ({ ...f, coin: e.target.value }))} placeholder="Ej: BTC" /></Field>
          <Field label="Archivo" hint="SVG, PNG, JPG o WEBP · máximo 3 MB">
            <input className="input" type="file" accept=".svg,.png,.jpg,.jpeg,.webp" onChange={e => setForm(f => ({ ...f, image: e.target.files[0] || null }))} required />
          </Field>
          <Button className="btn-block" variant="primary" disabled={busy}>{busy ? 'Subiendo…' : 'Subir a la biblioteca'}</Button>
        </form>
      </Modal>

      <Modal open={!!edit} onClose={() => setEdit(null)} title="Editar puzzle" wide>
        {edit && (
          <>
            <img src={assetUrl(edit.image)} alt="" style={{ width: 140, borderRadius: 14, display: 'block', margin: '0 auto 12px' }} />
            <Field label="Nombre"><input className="input" value={edit.name} onChange={e => setEdit(s => ({ ...s, name: e.target.value }))} /></Field>
            <Field label="Criptomoneda / temática"><input className="input" value={edit.coin} onChange={e => setEdit(s => ({ ...s, coin: e.target.value }))} /></Field>
            <Field label="Reemplazar imagen (opcional)" hint="SVG, PNG, JPG o WEBP · máximo 3 MB">
              <input className="input" type="file" accept=".svg,.png,.jpg,.jpeg,.webp" onChange={e => setEdit(s => ({ ...s, imageFile: e.target.files[0] || null }))} />
            </Field>
            <Button className="btn-block" variant="primary" onClick={saveEdit} disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</Button>
          </>
        )}
      </Modal>
    </>
  );
}
