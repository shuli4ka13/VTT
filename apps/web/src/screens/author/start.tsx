import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useWorld, emptySystem, publicationOf } from '../../store/world.ts';
import { Button, DangerButton, Card, CardHead, Empty, Field, Input, Segmented, Verdict } from '../../ui/primitives.tsx';
import { RowsTable } from '../../ui/layout.tsx';
import { MineGroups } from '../../ui/mine-groups.tsx';
import { stampOf } from '../../ui/stamp.ts';
import { listSystems, getSystem, createSystem, deleteSystem, listCompendiums, listWorlds, copyCompendium, deleteCompendium, getCompendium } from '../../api/client.ts';
import { writePlan } from '../../store/copy-plan.ts';
import { rememberVersion, markClean, useAutosave } from '../../store/autosave.ts';
import { useGuide } from '../../store/guide.ts';
import { lessonsNow } from '../../guide/lessons/index.ts';
import type { SystemSummary, CompendiumSummary, WorldSummary, System, Compendium } from '@vtt/schema';
import { t, useT } from '../../i18n/author.ts';

type Mode = 'edit' | 'copy' | 'blank' | null;

type Order = 'time' | 'title' | 'author';

export type Carry = {
  title: string;
  system: System;
  books: CompendiumSummary[];
  worlds: WorldSummary[];
  pickedBooks: string[];
  pickedWorlds: string[];
};

const ORDER_KEYS = ['time', 'title', 'author'] as const;

export const matchTitle = <T extends { title: string }>(items: readonly T[], query: string): T[] => {
  const needle = query.trim().toLowerCase();
  return needle ? items.filter(item => item.title.toLowerCase().includes(needle)) : [...items];
};

const byText = (x: string, y: string): number => x.localeCompare(y, 'ru');

export function sortSystems(items: readonly SystemSummary[], order: Order): SystemSummary[] {
  return [...items].sort((x, y) =>
    (order === 'author' ? byText(x.authorName, y.authorName) : 0)
    || (order === 'time' ? y.updatedAt.localeCompare(x.updatedAt) : 0)
    || byText(x.title, y.title));
}

export const stateOf = (status: 'draft' | 'published', behind?: boolean): string =>
  status === 'published' ? (behind ? t('author:state.publishedBehind') : t('author:state.published')) : t('author:state.draft');

export function copyTitle(title: string, taken: readonly string[]): string {
  const word = t('author:copySuffix');
  const base = `${title.replace(new RegExp(` — ${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: \\d+)?$`, 'u'), '')} — ${word}`;
  if (!taken.includes(base)) return base;
  let n = 2;
  while (taken.includes(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
}

export async function loadCarry(id: string, taken: readonly string[]): Promise<Carry> {
  const [saved, books, worlds] = await Promise.all([getSystem(id), listCompendiums(id), listWorlds()]);
  const usable = books.filter(book => book.systemId === id && (book.status === 'published' || book.mine));
  const built = worlds.filter(world => world.systemId === id);
  return {
    title: copyTitle(saved.title, taken), system: saved.system, books: usable, worlds: built,
    pickedBooks: usable.map(book => book.id),
    pickedWorlds: built.filter(world => world.mine).map(world => world.id),
  };
}

export async function makeCopy(name: string, system: System, take?: Carry): Promise<void> {
  let createdId: string | null = null;
  const madeIds: string[] = [];
  try {
    const named = { ...system, name };
    const saved = await createSystem(name, named);
    createdId = saved.id;
    if (take) {
      const results = await Promise.allSettled(take.books.filter(book => take.pickedBooks.includes(book.id)).map(async book => {
        const title = copyTitle(book.title, []);
        const made = await copyCompendium(book.id, title, saved.id);
        madeIds.push(made.id);
        return { from: book.id, to: made.id, title };
      }));
      const failed = results.find((one): one is PromiseRejectedResult => one.status === 'rejected');
      if (failed) throw failed.reason;
      const books = results.map(one => (one as PromiseFulfilledResult<{ from: string; to: string; title: string }>).value);
      const worlds = take.worlds.filter(world => take.pickedWorlds.includes(world.id))
        .map(world => ({ id: world.id, title: copyTitle(world.title, []), compendiumIds: world.compendiumIds }));
      writePlan(saved.id, { books, worlds });
    }
    rememberVersion({ system: saved.updatedAt, compendium: undefined });
    useWorld.getState().replaceWorld({ system: named, compendium: { records: [] }, sheets: [] });
    useWorld.getState().setOrigin({
      mode: 'system', systemId: saved.id, systemTitle: name, systemMine: true, publication: 'draft',
      compendiumId: undefined, compendiumTitle: undefined, lesson: undefined,
    });
    markClean();
  } catch (err) {
    if (createdId) {
      try {
        for (const id of madeIds) await deleteCompendium(id);
        await deleteSystem(createdId);
      } catch (left) {
        throw new Error(`${(err as Error).message}; ${(left as Error).message}`);
      }
    }
    throw err;
  }
}

export function SystemStart() {
  const replaceWorld = useWorld(s => s.replaceWorld);
  const setOrigin = useWorld(s => s.setOrigin);
  const viewWorld = useWorld(s => s.viewWorld);
  const navigate = useNavigate();
  const t = useT('author');
  const orders = ORDER_KEYS.map(key => ({ key, label: t(`order.${key}`) }));

  const [mode, setMode] = useState<Mode>(null);
  const [systems, setSystems] = useState<SystemSummary[]>([]);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [order, setOrder] = useState<Order>('time');
  const [loaded, setLoaded] = useState(false);
  const [carry, setCarry] = useState<Carry | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    setCarry(null);
    setQuery('');
    if (mode !== 'edit' && mode !== 'copy') return;
    setLoaded(false);
    listSystems().then(list => { setSystems(list); setLoaded(true); }).catch(err => setTrouble((err as Error).message));
  }, [mode]);

  const start = async (name: string, system = emptySystem(), take?: Carry) => {
    setBusy(true);
    setTrouble(null);
    try {
      await makeCopy(name, system, take);
      navigate('/author/system');
    } catch (err) {
      setTrouble((err as Error).message);
    } finally { setBusy(false); }
  };

  const open = async (summary: SystemSummary) => {
    if (mode === 'copy') {
      setBusy(true);
      setTrouble(null);
      try {
        const found = await loadCarry(summary.id, systems.map(item => item.title));
        setBusy(false);
        if (!found.books.length && !found.worlds.length) return start(found.title, found.system);
        setCarry(found);
      } catch (err) {
        setBusy(false);
        setTrouble((err as Error).message);
      }
      return undefined;
    }
    setBusy(true);
    try {
      const saved = await getSystem(summary.id);
      rememberVersion({ system: saved.updatedAt, compendium: undefined });
      replaceWorld({ system: saved.system, compendium: { records: [] }, sheets: [] });
      setOrigin({
        mode: 'system', systemId: saved.id, systemTitle: saved.title, systemMine: true, publication: publicationOf(saved.behind),
        compendiumId: undefined, compendiumTitle: undefined, lesson: undefined,
      });
      markClean();
      navigate('/author/system');
    } catch (err) {
      setTrouble((err as Error).message);
    } finally { setBusy(false); }
  };

  const look = async (summary: SystemSummary) => {
    if (['dirty', 'saving', 'failed'].includes(useAutosave.getState().state.kind)) {
      setTrouble(t('view.unsaved'));
      return;
    }
    setBusy(true);
    setTrouble(null);
    try {
      const saved = await getSystem(summary.id);
      const books = (await listCompendiums(summary.id)).filter(book => book.systemId === summary.id && book.status === 'published');
      const loaded = await Promise.all(books.map(book => getCompendium(book.id)));
      viewWorld(
        { system: saved.system, compendium: { records: loaded.flatMap(book => book.compendium.records) as Compendium['records'] }, sheets: [] },
        { id: saved.id, title: saved.title },
        { mode: 'system', systemTitle: saved.title, systemMine: false },
      );
      markClean();
      navigate('/author/system');
    } catch (err) {
      setTrouble((err as Error).message);
    } finally { setBusy(false); }
  };

  const lesson = async () => {
    const first = lessonsNow()[0];
    if (first && await useGuide.getState().start(first.id, false)) navigate('/author/system');
  };

  const remove = (item: SystemSummary) => {
    setTrouble(null);
    deleteSystem(item.id)
      .then(() => listSystems())
      .then(setSystems)
      .catch(err => setTrouble((err as Error).message));
  };

  const listed = mode === 'edit' ? systems.filter(item => item.mine !== false) : systems;
  const shown = matchTitle(listed, query);

  return (
    <div className="start__scroll"><div className="start">
      <h1 className="start__title">{t('title')}</h1>
      {trouble ? <Verdict tone="bad">{trouble}</Verdict> : null}

      <div className="roles__grid">
        <button type="button" className={`role${mode === 'edit' ? ' role--active' : ''}`}
          onClick={() => setMode('edit')}>
          <span className="role__name">{t('continue.name')}</span>
          <span className="role__hint">{t('continue.hint')}</span>
        </button>

        <button type="button" className={`role${mode === 'copy' ? ' role--active' : ''}`}
          onClick={() => setMode('copy')}>
          <span className="role__name">{t('copy.name')}</span>
          <span className="role__hint">{t('copy.hint')}</span>
        </button>

        <button type="button" className={`role${mode === 'blank' ? ' role--active' : ''}`}
          onClick={() => setMode('blank')}>
          <span className="role__name">{t('blank.name')}</span>
          <span className="role__hint">{t('blank.hint')}</span>
        </button>
      </div>

      {mode === 'blank' ? (
        <Card>
          <CardHead title={t('naming.title')} sub={t('naming.sub')} />
          <div className="gate__form">
            <Input value={title} onChange={setTitle}
              onKeyDown={e => { if (e.key === 'Enter' && title.trim()) void start(title.trim()); }} />
            <Button variant="primary" disabled={!title.trim() || busy}
              onClick={() => void start(title.trim())}>
              {busy ? t('creating') : t('create')}
            </Button>
          </div>
        </Card>
      ) : null}

      {mode === 'copy' && carry ? (
        <Card>
          <CardHead title={t('carry.title', { title: carry.title })} sub={t('carry.sub')} />
          {carry.books.length ? (
            <div className="stack stack--tight">
              <span className="field__label">{t('carry.books')}</span>
              {carry.books.map(book => (
                <label key={book.id} className="inline">
                  <input type="checkbox" checked={carry.pickedBooks.includes(book.id)}
                    onChange={e => setCarry({ ...carry, pickedBooks: e.target.checked ? [...carry.pickedBooks, book.id] : carry.pickedBooks.filter(id => id !== book.id) })} />
                  <span className="spacer">{book.title} <span className="faint">{book.status === 'published' ? book.authorName : t('carry.draft', { author: book.authorName })}</span></span>
                </label>
              ))}
            </div>
          ) : null}
          {carry.worlds.length ? (
            <div className="stack stack--tight">
              <span className="field__label">{t('carry.worlds')}</span>
              {carry.worlds.map(world => (
                <label key={world.id} className="inline">
                  <input type="checkbox" checked={carry.pickedWorlds.includes(world.id)}
                    onChange={e => setCarry({ ...carry, pickedWorlds: e.target.checked ? [...carry.pickedWorlds, world.id] : carry.pickedWorlds.filter(id => id !== world.id) })} />
                  <span className="spacer">{world.title} <span className="faint">{world.authorName}</span></span>
                </label>
              ))}
              <span className="faint">{t('carry.worldsHint')}</span>
            </div>
          ) : null}
          <div className="inline">
            <Button variant="primary" disabled={busy} onClick={() => void start(carry.title, carry.system, carry)}>
              {busy ? t('creating') : t('carry.make')}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setCarry(null)}>{t('common:cancel')}</Button>
          </div>
        </Card>
      ) : mode === 'edit' || mode === 'copy' ? (
        <Card>
          <CardHead
            title={mode === 'edit' ? t('list.openTitle') : t('list.copyTitle')}
            sub={mode === 'copy' ? t('list.copyHint') : undefined}
            actions={<Segmented value={order} options={orders} onChange={setOrder} />}
          />
          {listed.length > 0 ? (
            <Field label={t('list.search')}>
              <Input value={query} onChange={setQuery} placeholder={t('list.searchHint')} />
            </Field>
          ) : null}
          {shown.length === 0
            ? (listed.length > 0
              ? <Empty title={t('list.searchNone')} action={<Button onClick={() => setQuery('')}>{t('list.searchClear')}</Button>} />
              : mode === 'edit' && loaded
                ? <Empty title={t('list.emptyTitle')} hint={t('list.firstHint')} action={
                  <div className="inline">
                    <Button variant="primary" disabled={busy} onClick={() => void lesson()}>{t('list.firstLesson')}</Button>
                    <Button disabled={busy} onClick={() => setMode('copy')}>{t('list.firstSample')}</Button>
                    <Button disabled={busy} onClick={() => setMode('blank')}>{t('blank.name')}</Button>
                  </div>} />
                : <Empty title={t('list.emptyTitle')} hint={t('list.emptyHint')}
                  action={<Button variant="primary" disabled={busy} onClick={() => setMode('blank')}>{t('blank.name')}</Button>} />)
            : (
              <MineGroups items={shown} author={item => item.authorName} mine={item => item.mine === true}>
                {part => (
                  <SystemList items={sortSystems(part, order)} busy={busy} act={mode === 'copy' ? t('act.copy') : t('act.open')} onOpen={item => void open(item)} onView={mode === 'copy' ? item => void look(item) : undefined}
                    onRemove={mode === 'edit' ? remove : undefined} />
                )}
              </MineGroups>
            )}
        </Card>
      ) : null}
    </div></div>
  );
}

function SystemList({ items, busy, act, onOpen, onView, onRemove }: {
  items: SystemSummary[];
  busy: boolean;
  act: string;
  onOpen: (item: SystemSummary) => void;
  onView?: ((item: SystemSummary) => void) | undefined;
  onRemove?: ((item: SystemSummary) => void) | undefined;
}) {
  const t = useT('author');
  return (
    <RowsTable
      columns={[
        { head: t('head.system'), width: 'minmax(0, 2fr)' },
        { head: t('head.state'), width: 'minmax(0, 1.5fr)', minor: true },
        { head: t('head.author'), width: 'minmax(0, 1fr)', minor: true },
        { head: t('head.changed'), width: '132px', minor: true },
        { head: '', width: 'auto' },
      ]}
      rows={items.map(item => ({
        key: item.id,
        onOpen: busy ? undefined : () => onOpen(item),
        cells: [
          item.title,
          stateOf(item.status, item.behind),
          item.authorName,
          stampOf(item.updatedAt),
          <>
            {onView ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => onView(item)}>{t('act.view')}</Button> : null}
            <Button size="sm" disabled={busy} onClick={() => onOpen(item)}>{act}</Button>
            {onRemove && item.mine ? <DangerButton size="sm" onConfirm={() => onRemove(item)}>{t('act.remove')}</DangerButton> : null}
          </>,
        ],
      }))}
    />
  );
}
