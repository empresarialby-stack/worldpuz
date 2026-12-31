import React, { useEffect, useRef, useState } from 'react';
import { get, getToken, post, upload } from '../../api';
import { useChanges } from '../../live';
import { useApp } from '../../context/AppContext';
import { Card, Button, Field, Empty, PrivateFile } from '../../components/UI';
import Icon from '../../components/Icons';
import { dateTime } from '../../format';

// Soporte: tickets con conversación, imágenes adjuntas e historial.
export default function Support() {
  const { toast } = useApp();
  const [tickets, setTickets] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [conversation, setConversation] = useState(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [reply, setReply] = useState('');
  const [image, setImage] = useState(null);
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);

  const load = () => get('/support/tickets').then(setTickets).catch(() => setTickets(t => t || []));
  useEffect(() => { load(); }, []);

  const openTicket = async (id) => {
    setOpenId(id);
    try {
      const c = await get(`/support/tickets/${id}`);
      setConversation(c);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 120);
    } catch (e) { toast(e.message, 'err'); }
  };

  // La respuesta del equipo aparece sola, sin perder lo que se está escribiendo.
  useChanges(['me'], () => {
    load();
    if (!conversation) return;
    get(`/support/tickets/${conversation.ticket.id}`).then(fresh => {
      setConversation(c => (c?.ticket.id === fresh.ticket.id ? fresh : c));
      if (fresh.messages.length > conversation.messages.length) setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 120);
    }).catch(() => {});
  });

  const createTicket = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const out = await post('/support/tickets', { subject, body });
      toast('Ticket creado. El equipo te responderá pronto.');
      setSubject(''); setBody('');
      await load();
      openTicket(out.ticketId);
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async () => {
    if (!reply.trim() && !image) return;
    setBusy(true);
    try {
      const fd = new FormData();
      if (reply.trim()) fd.append('body', reply.trim());
      if (image) fd.append('image', image);
      await upload(`/support/tickets/${openId}/messages`, fd);
      setReply(''); setImage(null);
      openTicket(openId);
      load();
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const closeTicket = async () => {
    try {
      await post(`/support/tickets/${openId}/close`);
      toast('Ticket cerrado');
      setOpenId(null);
      setConversation(null);
      load();
    } catch (e) { toast(e.message, 'err'); }
  };

  if (openId && conversation) {
    return (
      <>
        <div className="page-head">
          <h2 style={{ fontSize: 17 }}>Ticket #{conversation.ticket.id}</h2>
          <p>{conversation.ticket.subject}</p>
        </div>
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span className={`badge st-${conversation.ticket.status}`}>
              {conversation.ticket.status === 'open' ? 'Abierto' : conversation.ticket.status === 'answered' ? 'Respondido' : 'Cerrado'}
            </span>
            {conversation.ticket.status !== 'closed' && <Button variant="ghost" onClick={closeTicket}>Cerrar ticket</Button>}
          </div>
          <div className="chat">
            {conversation.messages.map(m => (
              <div key={m.id} className={`msg msg-${m.sender === 'user' ? 'user' : 'admin'}`}>
                {m.body}
                {m.image && <PrivateFile url={m.image} token={getToken()} alt="Imagen adjunta" />}
                <span className="msg-time">{m.sender === 'user' ? 'Tú' : 'Soporte'} · {dateTime(m.createdAt)}</span>
              </div>
            ))}
            <div ref={endRef} />
          </div>
          {conversation.ticket.status !== 'closed' && (
            <div className="composer">
              <input className="input" type="file" accept="image/*" onChange={e => setImage(e.target.files[0] || null)}
                aria-label="Adjuntar imagen" />
              <textarea className="input" value={reply} onChange={e => setReply(e.target.value)} placeholder="Escribe tu respuesta…" />
              <Button variant="primary" onClick={sendMessage} disabled={busy}><Icon name="send" size={16} /></Button>
            </div>
          )}
        </Card>
        <Button variant="ghost" onClick={() => { setOpenId(null); setConversation(null); }}>Volver a mis consultas</Button>
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <h2>Soporte</h2>
        <p>Envía tu consulta al equipo; recibirás la respuesta aquí mismo.</p>
      </div>
      <Card >
        <form onSubmit={createTicket}>
          <Field label="Asunto">
            <input className="input" value={subject} onChange={e => setSubject(e.target.value)} placeholder="Resume tu consulta" required />
          </Field>
          <Field label="Consulta" hint="Puedes adjuntar imágenes en los mensajes de la conversación.">
            <textarea className="input" value={body} onChange={e => setBody(e.target.value)} placeholder="Describe tu consulta con detalle…" required />
          </Field>
          <Button className="btn-block" variant="primary" disabled={busy}>
            <Icon name="send" size={16} /> Crear consulta
          </Button>
        </form>
      </Card>

      <Card>
        <h3><Icon name="support" size={16} /> Mis conversaciones</h3>
        {!tickets ? <Empty title="Cargando…" /> : tickets.length === 0 ? (
          <Empty icon="support" title="Sin tickets todavía" hint="Cuando crees una consulta aparecerá aquí." />
        ) : tickets.map(t => (
          <button type="button" className="menu-item" key={t.id} onClick={() => openTicket(t.id)}>
            <span className="icon-btn"><Icon name="support" size={16} /></span>
            <div className="grow" style={{ minWidth: 0 }}>
              <b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.subject}</b>
              <small>#{t.id} · {t.messages} mensajes · {dateTime(t.updatedAt)}</small>
            </div>
            <span className={`badge st-${t.status}`}>
              {t.status === 'open' ? 'Abierto' : t.status === 'answered' ? 'Respondido' : 'Cerrado'}
            </span>
          </button>
        ))}
      </Card>
    </>
  );
}
