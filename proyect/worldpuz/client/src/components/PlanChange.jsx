import React from 'react';
import { cpz, dateShort, usdt } from '../format';
import Icon from './Icons';

// Aviso del cambio que la administración ha programado para el plan del usuario.
export default function PlanChange({ plan }) {
  const c = plan?.change;
  if (!c) return null;
  return (
    <div className="warn" role="status">
      <Icon name="info" size={20} />
      <p>
        <b>{c.action === 'remove' ? `Tu plan ${plan.name} se retira el ${dateShort(c.at)}.` : `Tu plan cambia el ${dateShort(c.at)}.`}</b>{' '}
        {c.action === 'remove' ? <>Hasta ese día sigue igual.{c.refund > 0 && ` Recibirás ${usdt(c.refund)} USDT de devolución.`}</>
          : <>Desde ese día tendrás {c.planName}: {c.puzzlesPerDay} puzzles al día, {cpz(c.rewardCoins)} CPZ por puzzle y {cpz(c.dailyCoins)} CPZ diarios, hasta el {dateShort(c.expiresAt)}.</>}{' '}
        Motivo: {c.reason}
      </p>
    </div>
  );
}
