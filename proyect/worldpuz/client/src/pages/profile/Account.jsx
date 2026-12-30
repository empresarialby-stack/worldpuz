import React from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { Avatar } from '../../components/UI';
import Icon from '../../components/Icons';
import { Balances } from './Wallet';
import { dateShort } from '../../format';

export default function Account() {
  const { user } = useApp();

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
    </>
  );
}
