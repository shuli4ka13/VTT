import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { POINTS } from '@vtt/engine';
import { Button, Card, CardHead, Chip, Empty, Field, Input, Select, Verdict } from '../../ui/primitives.tsx';
import { useT } from '../../i18n/catalog.ts';
import { useLocale } from '../../store/locale.ts';
import { listRooms, listSystems } from '../../api/client.ts';
import { getModuleManifest, getModulePage, listModules } from '../../api/workshop.ts';
import type { ModuleCard, ModulePage } from '../../api/workshop.ts';
import { listenToRoom, useRoom } from '../../store/room.ts';
import type { RoomSummary } from '@vtt/schema';
import './catalog.css';

const nameOf = (card: Pick<ModuleCard, 'name' | 'id'>, lang: string): string =>
  (lang === 'en' ? card.name.en || card.name.ru : card.name.ru || card.name.en) || card.id;

const textOf = (card: Pick<ModuleCard, 'description'>, lang: string): string =>
  (lang === 'en' ? card.description.en || card.description.ru : card.description.ru || card.description.en) || '';

export function Catalog() {
  const t = useT('catalog');
  const lang = useLocale(state => state.lang);
  const [cards, setCards] = useState<ModuleCard[] | null>(null);
  const [query, setQuery] = useState('');
  const [point, setPoint] = useState('');
  const [system, setSystem] = useState('');
  const [systems, setSystems] = useState<[string, string][]>([]);
  const [trouble, setTrouble] = useState<string | null>(null);

  useEffect(() => {
    listSystems().then(list => setSystems(list.map(one => [one.id, one.title] as [string, string]))).catch(() => {});
  }, []);

  useEffect(() => {
    setCards(null);
    listModules({ ...(point ? { point } : {}), ...(system ? { system } : {}) })
      .then(setCards)
      .catch(err => { setCards([]); setTrouble((err as Error).message); });
  }, [point, system]);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (cards ?? []).filter(card => !needle || `${nameOf(card, lang)} ${card.id}`.toLowerCase().includes(needle));
  }, [cards, query, lang]);

  return (
    <div className="start__scroll"><div className="start catalog">
      <h1 className="start__title">{t('title')}</h1>
      {trouble ? <Verdict tone="bad">{trouble}</Verdict> : null}
      <Card>
        <div className="catalog__filters">
          <Field label={t('search')}><Input value={query} onChange={setQuery} placeholder={t('searchHint')} /></Field>
          <Field label={t('point')}>
            <Select value={point} onChange={setPoint}
              options={[['', t('anyPoint')] as const, ...Object.keys(POINTS).map(one => [one, t(`pointName.${one}`)] as const)]} />
          </Field>
          <Field label={t('system')}>
            <Select value={system} onChange={setSystem} options={[['', t('anySystem')] as const, ...systems]} />
          </Field>
        </div>
      </Card>
      {cards === null ? <span className="faint">{t('loading')}</span> : shown.length === 0 ? <Empty title={t('none')} hint={t('noneHint')} /> : (
        <div className="catalog__grid">
          {shown.map(card => (
            <Link key={card.id} to={`/play/modules/${card.id}`} className="catalog__card">
              <strong>{nameOf(card, lang)}</strong>
              <span className="faint">{t('by', { author: card.author })} · {card.version}</span>
              <span>{textOf(card, lang)}</span>
              <span className="catalog__points">{card.points.map(one => t(`pointName.${one}`)).join(', ')}</span>
            </Link>
          ))}
        </div>
      )}
    </div></div>
  );
}

type Said = { ru?: string; en?: string };
type Entry = Record<string, unknown>;

const saidOf = (value: unknown, lang: string): string => {
  const said = (value ?? {}) as Said;
  return (lang === 'en' ? said.en || said.ru : said.ru || said.en) || '';
};

export function ModuleCardPage() {
  const params = useParams();
  const id = `${params.author}/${params.name}`;
  const t = useT('catalog');
  const lang = useLocale(state => state.lang);
  const go = useNavigate();
  const [page, setPage] = useState<ModulePage | null>(null);
  const [manifest, setManifest] = useState<Record<string, unknown> | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [room, setRoom] = useState('');
  const [trouble, setTrouble] = useState<string | null>(null);

  useEffect(() => {
    getModulePage(id).then(setPage).catch(err => setTrouble((err as Error).message));
    listRooms().then(list => {
      const mine = list.filter(one => one.gm && !one.solo);
      setRooms(mine);
      setRoom(mine[0]?.id ?? '');
    }).catch(() => {});
  }, [id]);

  const version = page?.card?.version;
  useEffect(() => {
    if (!version) return;
    getModuleManifest(id, version).then(setManifest).catch(() => setManifest(null));
  }, [id, version]);

  if (!page?.card) {
    return <div className="start__scroll"><div className="start">{trouble ? <Verdict tone="bad">{trouble}</Verdict> : <span className="faint">{t('loading')}</span>}</div></div>;
  }
  const card = page.card;
  const provides = (manifest?.provides ?? {}) as Record<string, Entry[]>;
  const settings = ((manifest?.settings ?? []) as Entry[]).filter(one => typeof one.key === 'string');

  const enable = () => {
    listenToRoom();
    useRoom.getState().join(room);
    go(`/play/table?module=${encodeURIComponent(id)}`);
  };

  return (
    <div className="start__scroll"><div className="start catalog catalog--page">
      <div className="catalog__cols">
        <div className="catalog__main">
          <Link className="catalog__back" to="/play/modules">← {t('back')}</Link>
          <Card>
            <div className="catalog__hero">
              <div className="catalog__lead">
                <h1 className="catalog__name">{nameOf(card, lang)}</h1>
                <span className="catalog__by">{t('by', { author: page.author })} · {card.id}</span>
                <p className="catalog__text">{textOf(card, lang)}</p>
                <div className="catalog__chips">
                  {card.points.map(one => <Chip key={one}>{t(`pointName.${one}`)}</Chip>)}
                  {card.levels.map(one => <Chip key={one}>{t(`levelName.${one}`)}</Chip>)}
                  {card.system ? <Chip>{card.system.id}</Chip> : <Chip>{t('anySystem')}</Chip>}
                </div>
              </div>
            </div>
          </Card>
          <Card>
            <CardHead title={t('gives')} />
            <div className="catalog__rows">
              {card.points.map(point => {
                const names = (provides[point] ?? []).map(one => saidOf(one.label, lang)).filter(Boolean);
                return (
                  <div key={point} className="catalog__row">
                    <strong className="catalog__row-name">{t(`pointName.${point}`)}</strong>
                    <span>{names.join(', ')}</span>
                  </div>
                );
              })}
            </div>
            {settings.length ? (
              <>
                <h4 className="catalog__sub">{t('settingsAfter')}</h4>
                <div className="catalog__rows">
                  {settings.map(one => (
                    <div key={String(one.key)} className="catalog__row">
                      <span>{saidOf(one.label, lang) || String(one.key)}{one.personal === true ? ` — ${t('personal')}` : ''}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : null}
          </Card>
          <Card>
            <CardHead title={t('versions')} />
            <div className="catalog__rows">
              {page.versions.map(row => (
                <div key={row.version} className="catalog__row">
                  <strong className="catalog__row-name catalog__row-name--short">{row.version}</strong>
                  <span className={row.status === 'published' ? 'catalog__status catalog__status--ok' : 'catalog__status'}>{t(`status.${row.status}`)}</span>
                  <span className="faint">{row.at.slice(0, 10)}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
        <aside className="catalog__side">
          <Card>
            <CardHead title={t('enable.title')} sub={t('enable.sub')} />
            {rooms.length === 0 ? <p className="faint">{t('enable.none')}</p> : (
              <div className="catalog__enable">
                <Select value={room} onChange={setRoom} options={rooms.map(one => [one.id, one.title] as const)} />
                <div><Button variant="primary" disabled={!room} onClick={enable}>{t('enable.go')}</Button></div>
              </div>
            )}
          </Card>
          <Card>
            <CardHead title={t('try.title')} sub={t('try.sub')} />
            <div><Link className="btn" to={`/play/sandbox?module=${encodeURIComponent(id)}&version=${encodeURIComponent(card.version)}`}>{t('try.open')}</Link></div>
          </Card>
        </aside>
      </div>
    </div></div>
  );
}
