import React, { useEffect, useRef, useState } from 'react';
import { adminApi, getAdminToken } from './adminApi';
import { useAdmin } from './AdminApp';
import { useLive } from './live';
import { Card, Button, Empty, Loader, PrivateFile } from '../components/UI';
import Icon from '../components/Icons';
import { dateTime } from '../format';

const STATUS = { open: 'Abierto', answered: 'Respondido', closed: 'Cerrado' };

// Tickets de soporte: responder con texto e imágenes, cerrar conversaciones.
export default function Tickets() {
  const { toast } = useAdmin();
  const [filter, setFilter] = useState('');
  const [list, setList] = useState(null);
  const [current, setCurrent] = useState(null);
  const [reply, setReply] = useState('');
  const [image, setImage] = useState(null);
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);

  const load = () => adminApi(`/tickets${filter ? `?status=${filter}` : ''}`).then(setList).catch(() => setList(d => d || []));
  useEffect(() => { load(); }, [filter]);

  const open = async (id) => {
    try {
      setCurrent(await adminApi(`/tickets/${id}`));
      setImage(null);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 120);
    } catch (e) { toast(e.message, 'err'); }
  };

  // Mensajes nuevos sin perder la respuesta que se está escribiendo.
  useLive(['tickets'], () => {
    load();
    if (!current) return;
    adminApi(`/tickets/${current.ticket.id}`).then(fresh => {
      setCurrent(c => (c?.ticket.id === fresh.ticket.id ? fresh : c));
      if (fresh.messages.length > current.messages.length) setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 120);
    }).catch(() => {});
  });

  const send = async () => {
    if (!reply.trim() && !image) return;
    setBusy(true);
    try {
      const fd = new FormData();
      if (reply.trim()) fd.append('body', reply.trim());
      if (image) fd.append('image', image);
      await adminApi(`/tickets/${current.ticket.id}/reply`, { method: 'POST', formData: fd });
      toast('Respuesta enviada');
      setReply(''); setImage(null);
      open(current.ticket.id);
      load();
    } catch (e) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };

  const close = async () => {
    try {
      await adminApi(`/tickets/${current.ticket.id}/close`, { method: 'POST' });
      toast('Ticket cerrado');
      setCurrent(null);
      load();
    } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <>
      <div className="page-head">
        <h2>Tickets de soporte</h2>
        <p>Responde las consultas de los usuarios y gestiona las conversaciones.</p>
      </div>
      <div className="filters">
        {[['', 'Todos'], ['open', 'Abiertos'], ['answered', 'Respondidos'], ['closed', 'Cerrados']].map(([k, l]) => (
          <button key={k} className={`tab ${filter === k ? 'tab-active' : ''}`} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>

      {current ? (
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <div>
              <b>{current.ticket.subject}</b>
              <small style={{ display: 'block', color: 'var(--muted)' }}>Usuario {current.ticket.username} · #{current.ticket.userId}</small>
            </div>
            <div className="actions-row">
              <span className={`badge st-${current.ticket.status}`}>{STATUS[current.ticket.status]}</span>
              {current.ticket.status !== 'closed' && <Button variant="soft" onClick={close}>Cerrar ticket</Button>}
              <Button variant="ghost" onClick={() => setCurrent(null)}>Volver</Button>
            </div>
          </div>
          <div className="chat">
            {current.messages.map(m => (
              <div key={m.id} className={`msg msg-${m.sender === 'admin' ? 'admin' : 'user'}`}>
                {m.body}
                {m.image && <PrivateFile url={m.image} token={getAdminToken()} alt="Imagen adjunta" />}
                <span className="msg-time">{m.sender === 'admin' ? 'Soporte' : m.sender === 'user' ? current.ticket.username : 'Admin'} · {dateTime(m.createdAt)}</span>
              </div>
            ))}
            <div ref={endRef} />
          </div>
          {current.ticket.status !== 'closed' && (
            <div className="composer">
              <input className="input" type="file" accept="image/*" onChange={e => setImage(e.target.files[0] || null)}
                aria-label="Adjuntar imagen" />
              <textarea className="input" value={reply} onChange={e => setReply(e.target.value)} placeholder="Escribe la respuesta al usuario…" />
              <Button variant="primary" onClick={send} disabled={busy}><Icon name="send" size={16} /></Button>
            </div>
          )}
        </Card>
      ) : (
        !list ? <Loader /> : list.length === 0 ? <Empty icon="support" title="Sin tickets" /> : (
          <Card>
            {list.map(t => (
              <button type="button" className="menu-item" key={t.id} onClick={() => open(t.id)}>
                <span className="icon-btn"><Icon name="support" size={16} /></span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.subject}</b>
                  <small>#{t.id} · {t.username} · {t.messages} mensajes · {dateTime(t.updatedAt)}</small>
                </div>
                <span className={`badge st-${t.status}`}>{STATUS[t.status]}</span>
              </button>
            ))}
          </Card>
        )
      )}
    </>
  );
}
