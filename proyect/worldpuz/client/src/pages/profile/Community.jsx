import React, { useEffect, useState } from 'react';
import { get } from '../../api';
import { Card, Tabs, Empty } from '../../components/UI';
import Icon from '../../components/Icons';
import { dateTime } from '../../format';
import Ranking from '../../components/Ranking';

// Comunidad: noticias, anuncios, novedades, comunicados oficiales y clasificaciones.
const KINDS = [
  { key: 'all', label: 'Todo' },
  { key: 'news', label: 'Noticias' },
  { key: 'announcement', label: 'Anuncios' },
  { key: 'update', label: 'Novedades' },
  { key: 'official', label: 'Comunicados' }
];

const KIND_META = {
  news: { label: 'Noticia', cls: 'ann-news', icon: 'globe' },
  announcement: { label: 'Anuncio', cls: 'ann-announcement', icon: 'info' },
  update: { label: 'Novedad', cls: 'ann-update', icon: 'star' },
  official: { label: 'Comunicado oficial', cls: 'ann-official', icon: 'shield' }
};

export default function Community() {
  const [kind, setKind] = useState('all');
  const [tab, setTab] = useState('news');
  const [items, setItems] = useState(null);

  useEffect(() => {
    get('/announcements').then(setItems).catch(() => setItems([]));
  }, []);

  const filtered = (items || []).filter(a => kind === 'all' || a.kind === kind);

  return (
    <>
      <div className="page-head">
        <h2>Comunidad</h2>
        <p>Noticias, anuncios oficiales y la clasificación de la comunidad.</p>
      </div>

      <Tabs tabs={[{ key: 'news', label: 'Noticias y anuncios' }, { key: 'ranking', label: 'Clasificación' }]} active={tab} onChange={setTab} />

      {tab === 'news' && (
        <>
          <Tabs tabs={KINDS} active={kind} onChange={setKind} />
          {!items ? <Empty title="Cargando…" /> : filtered.length === 0 ? (
            <Empty icon="globe" title="No hay publicaciones de este tipo" />
          ) : filtered.map(a => {
            const meta = KIND_META[a.kind] || KIND_META.news;
            return (
              <Card key={a.id} className={meta.cls}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <Icon name={meta.icon} size={15} />
                  <span className="badge st-active" style={{ background: 'rgba(255,255,255,0.08)', color: 'var(--muted)' }}>{meta.label}</span>
                  <small style={{ marginLeft: 'auto' }}>{dateTime(a.createdAt)}</small>
                </div>
                <h3 style={{ fontSize: 15.5 }}>{a.title}</h3>
                <p style={{ color: 'var(--muted)', fontSize: 13.5 }}>{a.body}</p>
              </Card>
            );
          })}
        </>
      )}

      {tab === 'ranking' && (
        <Card>
          <h3 style={{ fontSize: 15, display: 'flex', gap: 8, alignItems: 'center' }}><Icon name="trophy" size={16} /> Clasificación general</h3>
          <Ranking compact />
        </Card>
      )}
    </>
  );
}
