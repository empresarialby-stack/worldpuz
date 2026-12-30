import React, { useEffect, useState } from 'react';
import { get } from '../../api';
import { Tabs, Empty, Loader, PageHead } from '../../components/UI';
import Ranking from '../../components/Ranking';
import { dateShort } from '../../format';

const KIND = { news: 'Noticia', announcement: 'Anuncio', update: 'Novedad', official: 'Comunicado oficial', payment: 'Día de pago' };
const TABS = [{ key: '', label: 'Todo' }, { key: 'news', label: 'Noticias' }, { key: 'announcement', label: 'Anuncios' }, { key: 'update', label: 'Novedades' }, { key: 'official', label: 'Comunicados' }, { key: 'payment', label: 'Pagos' }, { key: 'ranking', label: 'Ranking' }];

export default function Community() {
  const [tab, setTab] = useState('');
  const [items, setItems] = useState(null);
  useEffect(() => { get('/announcements').then(setItems).catch(() => setItems([])); }, []);
  const shown = (items || []).filter(a => !tab || a.kind === tab);
  return (
    <>
      <PageHead title="Comunidad">Noticias y comunicados de Worldpuz.</PageHead>
      <Tabs tabs={TABS} active={tab} onChange={setTab} />
      {tab === 'ranking' ? <section className="card"><Ranking /></section>
        : !items ? <Loader /> : shown.length === 0 ? <Empty icon="globe" title="No hay publicaciones de este tipo" />
          : shown.map(a => (
            <article className="card" key={a.id}>
              <small>{KIND[a.kind] || 'Noticia'}, {dateShort(a.createdAt)}</small>
              <h2>{a.title}</h2>
              <p className="muted" style={{ whiteSpace: 'pre-wrap' }}>{a.body}</p>
            </article>
          ))}
    </>
  );
}
