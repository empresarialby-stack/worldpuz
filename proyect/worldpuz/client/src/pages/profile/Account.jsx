import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get, post } from '../../api';
import { useApp } from '../../context/AppContext';
import { Avatar, Button, Empty, Loader } from '../../components/UI';
import Icon from '../../components/Icons';
import { Balances } from './Wallet';
import { dateShort, dateTime } from '../../format';

export default function Account() {
  const { user, setUnread, toast } = useApp();
  const [data, setData] = useState(null);
  const [all, setAll] = useState(false);

  const load = useCallback(() => get('/notifications').then(d => { setData(d); setUnread(d.unread); }).catch(() => setData({ unread: 0, notifications: [] })), [setUnread]);
  useEffect(() => { load(); }, [load]);
  const markRead = () => post('/notifications/read').then(load).catch(e => toast(e.message, 'err'));

  return (
    <>
      <section className="card account">
        <Avatar name={user.username} size={60} />
        <div className="grow">
          <h1>{user.username}</h1>
          <small>{user.email}</small>
          <small>Miembro desde el {dateShort(user.createdAt)}, usuario n.º {user.id}</small>
        </div>
        <Link className="btn btn-soft btn-sm" to="/plans"><Icon name="crown" size={16} /> {user.plan ? `${user.plan.name}, hasta el ${dateShort(user.plan.expiresAt)}` : 'Sin plan. Ver planes'}</Link>
      </section>

      <Balances />

      <Link to="/invite" className="card linkcard">
        <Icon name="gift" size={20} /><span className="grow">Tu código para invitar: <b>{user.refCode}</b></span><Icon name="chevron" size={18} />
      </Link>

      <section className="card">
        <div className="card-head"><h2>Avisos</h2>{data?.unread > 0 && <Button variant="soft" className="btn-sm" onClick={markRead}>Marcar como leídos</Button>}</div>
        {!data ? <Loader /> : data.notifications.length === 0 ? <Empty icon="bell" title="No tienes avisos" hint="Aquí verás tus premios, depósitos, retiros y respuestas de soporte." /> : (
          <ul className="rows">
            {(all ? data.notifications : data.notifications.slice(0, 6)).map(n => (
              <li key={n.id} className={n.read ? 'read' : ''}><span className="grow"><b>{n.title}</b><small>{n.body}</small></span><small>{dateTime(n.createdAt)}</small></li>
            ))}
          </ul>
        )}
        {data?.notifications.length > 6 && <Button variant="ghost" className="btn-block" onClick={() => setAll(a => !a)}>{all ? 'Ver menos' : `Ver los ${data.notifications.length}`}</Button>}
      </section>
    </>
  );
}
