import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { Backdrop, RoomState } from '@vtt/schema';
import { prefixOf } from '@vtt/engine';
import { tableSocket } from '../../api/socket.ts';
import { useActive, elementsOf, pathUrl } from '../../store/modules.ts';
import { useRoom } from '../../store/room.ts';
import { useLocale } from '../../store/locale.ts';
import { Picture, usePicture } from '../../ui/face.tsx';
import { Button, Card, CardHead, Verdict } from '../../ui/primitives.tsx';
import { useT } from '../../i18n/play.ts';
import { freshKey } from './fresh-key.ts';

const MAX = 24;
const LABEL_MAX = 64;
const LINK_MAX = 2048;
const LINK = /^https?:\/\/\S+$/u;
const PREVIEW_MS = 400;
const CELL_MIN = 8;
const CELL_MAX = 512;

export const cellOf = (text: string): number | null | undefined => {
  const word = text.trim();
  if (!word) return null;
  if (!/^\d+$/u.test(word)) return undefined;
  const n = Number(word);
  return n >= CELL_MIN && n <= CELL_MAX ? n : undefined;
};

function CellInput({ id, name, value, onCommit }: { id: string; name: string; value: number | undefined; onCommit: (cell: number | null) => void }) {
  const t = useT('play');
  const [draft, setDraft] = useState(value === undefined ? '' : String(value));
  useEffect(() => { setDraft(value === undefined ? '' : String(value)); }, [value]);
  const commit = () => {
    const next = cellOf(draft);
    if (next === undefined) { setDraft(value === undefined ? '' : String(value)); return; }
    if ((next ?? undefined) !== value) onCommit(next);
  };
  return (
    <label className="backdrop__cell" htmlFor={`cell-${id}`}>
      <span className="faint">{t('backdrop.cell')}</span>
      <input
        id={`cell-${id}`}
        className="input"
        inputMode="numeric"
        value={draft}
        aria-label={t('backdrop.cellOf', { name })}
        title={t('backdrop.cellHint')}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') commit(); }}
      />
    </label>
  );
}

export function Stage({ art, children }: { art: string | undefined; children: ReactNode }) {
  const { shown, fail } = usePicture(art);
  return (
    <div className={`stage${shown ? ' stage--lit' : ''}`}>
      {shown ? <img className="stage__img" src={shown} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" onError={fail} /> : null}
      {shown ? <span className="stage__veil" aria-hidden="true" /> : null}
      {children}
    </div>
  );
}

const same = (a: Backdrop, b: Backdrop): boolean => a.now === b.now && a.list.length === b.list.length
  && a.list.every((one, at) => one.id === b.list[at]!.id && one.label === b.list[at]!.label && one.art === b.list[at]!.art && one.cell === b.list[at]!.cell);

export interface Pack { id: string; label: string; art: string; cell?: number; from: string }

export function packsOf(actives: ReturnType<typeof useActive>, lang: string): Pack[] {
  const out: Pack[] = [];
  for (const found of elementsOf(actives, 'backdrops')) {
    const art = pathUrl(found, found.element.art);
    const said = found.element.label as { ru: string; en: string } | undefined;
    if (!art || !said) continue;
    const id = `${prefixOf(found.active.id)}${String(found.element.key)}`.slice(0, 64);
    const cell = typeof found.element.cell === 'number' ? found.element.cell : undefined;
    out.push({
      id, art: typeof location === 'undefined' ? art : new URL(art, location.origin).href,
      label: (lang === 'en' ? said.en : said.ru).slice(0, 64), ...(cell ? { cell } : {}),
      from: lang === 'en' ? found.active.manifest.name.en : found.active.manifest.name.ru,
    });
  }
  return out;
}

export function BackdropPanel({ room, onAsking }: { room: RoomState; onAsking?: (on: boolean) => void }) {
  const t = useT('play');
  const lang = useLocale(s => s.lang);
  const actives = useActive();
  const error = useRoom(s => s.error);
  const setError = useRoom(s => s.setError);
  const seen: Backdrop = { list: room.backdrop?.list ?? [], ...(room.backdrop?.now ? { now: room.backdrop.now } : {}) };
  const [ahead, setAhead] = useState<Backdrop | null>(null);
  const [label, setLabel] = useState('');
  const [link, setLink] = useState('');
  const [adding, setAdding] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [previewed, setPreviewed] = useState('');
  const shown = ahead ?? seen;
  const { list, now } = shown;

  useEffect(() => {
    if (!error) return;
    setAhead(null);
    setAdding(null);
  }, [error]);

  useEffect(() => {
    setAhead(was => (was && same(was, seen) ? null : was));
    setSent(false);
    if (adding && seen.list.some(one => one.id === adding)) {
      setAdding(null);
      setLabel('');
      setLink('');
    }
  }, [room.backdrop]);

  useEffect(() => { onAsking?.(sent); }, [sent]);
  useEffect(() => () => onAsking?.(false), []);

  const url = link.trim();
  const valid = LINK.test(url) && url.length <= LINK_MAX;
  useEffect(() => {
    if (!valid) { setPreviewed(''); return undefined; }
    const timer = setTimeout(() => setPreviewed(url), PREVIEW_MS);
    return () => clearTimeout(timer);
  }, [url, valid]);

  const send = (next: Backdrop) => {
    setError(null);
    setSent(true);
    setAhead(next);
    tableSocket.setBackdrop(room.id, next);
  };
  const setCell = (id: string, cell: number | null) => send({
    list: list.map(one => {
      if (one.id !== id) return one;
      const { cell: _was, ...rest } = one;
      return cell === null ? rest : { ...rest, cell };
    }),
    ...(now ? { now } : {}),
  });
  const pick = (id: string | undefined) => send({ list, ...(id ? { now: id } : {}) });
  const drop = (id: string) => send({ list: list.filter(one => one.id !== id), ...(now && now !== id ? { now } : {}) });
  const full = list.length >= MAX;
  const packs = packsOf(actives, lang).filter(one => !list.some(have => have.id === one.id));
  const take = (pack: Pack) => send({ list: [...list, { id: pack.id, label: pack.label, art: pack.art, ...(pack.cell ? { cell: pack.cell } : {}) }], now: pack.id });
  const ready = valid && !full && adding === null;
  const add = () => {
    const name = (label.trim() || t('backdrop.untitled')).slice(0, LABEL_MAX);
    const id = freshKey(name, new Set(list.map(one => one.id)), 'backdrop');
    setAdding(id);
    send({ list: [...list, { id, label: name, art: url }], ...(now ? { now } : {}) });
  };
  return (
    <Card>
      <CardHead title={t('backdrop.title')} />
      <div className="backdrop__tiles">
        <button type="button" className={`backdrop__tile${now ? '' : ' backdrop__tile--now'}`} aria-pressed={!now} onClick={() => pick(undefined)}>
          <span className="backdrop__pic backdrop__pic--none" aria-hidden="true" />
          <span className="backdrop__name">{t('backdrop.none')}</span>
        </button>
        {list.map(one => (
          <div key={one.id} className={`backdrop__tile${now === one.id ? ' backdrop__tile--now' : ''}`}>
            <button type="button" className="backdrop__take" aria-pressed={now === one.id} onClick={() => pick(one.id)}>
              <span className="backdrop__pic" aria-hidden="true"><Picture src={one.art} className="backdrop__img" /></span>
              <span className="backdrop__name">{one.label}</span>
            </button>
            <CellInput id={one.id} name={one.label} value={one.cell} onCommit={cell => setCell(one.id, cell)} />
            <Button size="sm" variant="ghost" ariaLabel={`${t('backdrop.remove')}: ${one.label}`} onClick={() => drop(one.id)}>{t('backdrop.remove')}</Button>
          </div>
        ))}
      </div>
      {packs.length ? (
        <div className="backdrop__tiles">
          {packs.map(pack => (
            <div key={pack.id} className="backdrop__tile">
              <button type="button" className="backdrop__take" disabled={full} aria-label={`${pack.label} · ${t('modules.backdropFrom', { name: pack.from })}`} onClick={() => take(pack)}>
                <span className="backdrop__pic" aria-hidden="true"><Picture src={pack.art} className="backdrop__img" /></span>
                <span className="backdrop__name">{pack.label}</span>
              </button>
              <span className="faint">{t('modules.backdropFrom', { name: pack.from })}</span>
            </div>
          ))}
        </div>
      ) : null}
      {list.length ? <span className="faint">{t('backdrop.cellHint')}</span> : <span className="faint">{t('backdrop.empty')}</span>}
      <div className="backdrop__form">
        <input className="input" value={label} maxLength={LABEL_MAX} placeholder={t('backdrop.labelPh')} aria-label={t('backdrop.label')} onChange={e => setLabel(e.target.value)} />
        <input className="input" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={link} maxLength={LINK_MAX} placeholder={t('backdrop.linkPh')} aria-label={t('backdrop.link')} onChange={e => setLink(e.target.value)} />
        {valid && previewed === url ? <span className="backdrop__pic backdrop__pic--preview" aria-hidden="true"><Picture src={url} className="backdrop__img" /></span> : null}
        <Button variant="primary" disabled={!ready} onClick={add}>{t('backdrop.add')}</Button>
      </div>
      {full ? <span className="faint">{t('backdrop.full')}</span> : null}
      {link && !valid ? <span className="looks-problem" role="alert">{t('backdrop.badLink')}</span> : null}
      {sent && error ? <Verdict tone="bad">{error}</Verdict> : null}
    </Card>
  );
}
