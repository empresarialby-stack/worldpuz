import React, { useEffect, useState } from 'react';
import { get, post } from '../../api';
import { useApp } from '../../context/AppContext';
import { Card, Avatar, Button, Empty } from '../../components/UI';
import Icon from '../../components/Icons';
import { dateShort, dateTime, usdt } from '../../format';

// Información personal + notificaciones.
export default function Account() {
  const { user, wallet, setUnread } = useApp();
  const [notifs, setNotifs] = useState(null);
  const [showAll, setShowAll] = useState(false);

  const load = () => get('/notifications').then(d => { setNotifs(d); setUnread(d.unread); }).catch(() => {});
  useEffect(() => { load(); }, []);

  const markRead = async () => {
    await post('/notifications/read').catch(() => {});
    load();
  };

  return (
    <>
      <Card className="card-glow">
        <div className="profile-head">
          <Avatar name={user?.username} color={user?.avatarColor} size={62} showDot />
          <div style={{ minWidth: 0 }}>
            <div className="profile-name">{user?.username}</div>
            <div className="profile-mail">{user?.email}</div>
            <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span className="badge st-active">Nivel {user?.level || 0}</span>
              {user?.plan ? <span className="badge st-approved">Plan {user.plan.name}</span> : <span className="badge st-closed">Sin plan activo</span>}
            </div>
          </div>
        </div>
        <div className="plan-rows" style={{ marginTop: 14 }}>
          <div className="plan-row"><span>ID de usuario</span><b>#{user?.id}</b></div>
          <div className="plan-row"><span>Fecha de registro</span><b>{dateShort(user?.createdAt)}</b></div>
          <div className="plan-row"><span>Código de invitación</span><b style={{ color: 'var(--green)' }}>{user?.refCode}</b></div>
          <div className="plan-row"><span>Plan activo</span><b>{user?.plan ? `${user.plan.name} (N${user.plan.level})` : '—'}</b></div>
          {user?.plan && <div className="plan-row"><span>Vence</span><b>{dateShort(user.plan.expiresAt)}</b></div>}
          <div className="plan-row"><span>Ganancias acumuladas</span><b className="neon" style={{ color: 'var(--green)' }}>{usdt(wallet?.totalEarned)} USDT</b></div>
        </div>
      </Card>

      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 15 }}>
            <Icon name="bell" size={16} /> Notificaciones {notifs?.unread ? <span className="badge st-pending">{notifs.unread}</span> : null}
          </h3>
          {notifs?.unread ? <Button variant="soft" onClick={markRead}>Marcar leídas</Button> : null}
        </div>
        {!notifs ? <Empty title="Cargando…" /> : notifs.notifications.length === 0 ? (
          <Empty icon="bell" title="Sin notificaciones" hint="Aquí verás recompensas, depósitos y respuestas de soporte." />
        ) : (
          (showAll ? notifs.notifications : notifs.notifications.slice(0, 6)).map(n => (
            <div className="tx-row" key={n.id} style={{ opacity: n.read ? 0.6 : 1 }}>
              <span className="tx-icon plus"><Icon name="info" size={16} /></span>
              <div className="tx-info">
                <b>{n.title}</b>
                <span>{n.body} · {dateTime(n.createdAt)}</span>
              </div>
            </div>
          ))
        )}
        {notifs?.notifications.length > 6 && (
          <Button variant="ghost" style={{ marginTop: 8 }} onClick={() => setShowAll(s => !s)}>
            {showAll ? 'Ver menos' : `Ver todas (${notifs.notifications.length})`}
          </Button>
        )}
      </Card>
    </>
  );
}
