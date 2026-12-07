import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useWorld, emptySystem, publicationOf } from '../../store/world.ts';
import { Button, DangerButton, Card, CardHead, Empty, Input, Verdict } from '../../ui/primitives.tsx';
import { FindTable, Pill } from '../../ui/find-table.tsx';
import type { TableColumn } from '../../ui/find-table.tsx';
import { Page, PageHead } from '../../ui/page-head.tsx';
import { kinOf } from '../../ui/mine-groups.tsx';
import type { Kin } from '../../ui/mine-groups.tsx';
import { whenOf } from '../../ui/stamp.ts';
import { useSession } from '../../store/session.ts';
import { useLocale } from '../../store/locale.ts';
import { listSystems, getSystem, createSystem, deleteSystem, listCompendiums, listWorlds, copyCompendium, deleteCompendium, getCompendium } from '../../api/client.ts';
import { writePlan } from '../../store/copy-plan.ts';
import { rememberVersion, markClean, useAutosave } from '../../store/autosave.ts';
import { useGuide } from '../../store/guide.ts';
import { lessonsNow } from '../../guide/lessons/index.ts';
import type { SystemSummary, CompendiumSummary, WorldSummary, System, Compendium } from '@vtt/schema';
import { t, useT } from '../../i18n/author.ts';

type Mode = 'copy' | 'blank' | null;

export type Carry = {
  title: string;
  system: System;
  books: CompendiumSummary[];
  worlds: WorldSummary[];
  pickedBooks: string[];
  pickedWorlds: string[];
};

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

const KINDS: Kin[] = ['mine', 'samples', 'others'];

export function SystemStart() {
  const replaceWorld = useWorld(s => s.replaceWorld);
  const setOrigin = useWorld(s => s.setOrigin);
  const viewWorld = useWorld(s => s.viewWorld);
  const navigate = useNavigate();
  const t = useT('author');
  const me = useSession(s => s.name);
  const lang = useLocale(s => s.lang);

  const [mode, setMode] = useState<Mode>(null);
  const [systems, setSystems] = useState<SystemSummary[]>([]);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [carry, setCarry] = useState<Carry | null>(null);

  useEffect(() => {
    listSystems().then(list => { setSystems(list); setLoaded(true); }).catch(err => setTrouble((err as Error).message));
  }, []);

  useEffect(() => { setCarry(null); }, [mode]);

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

  const copyFrom = async (summary: SystemSummary) => {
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
  };

  const open = async (summary: SystemSummary) => {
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

  const own = systems.filter(item => item.mine !== false);
  const columns: TableColumn<SystemSummary>[] = [
    { key: 'title', head: t('head.system'), width: 'minmax(0, 1.6fr)', text: item => item.title },
    {
      key: 'state', head: t('head.state'), width: '150px', minor: true,
      text: item => stateOf(item.status, item.behind),
      cell: (item, mark) => <Pill tone={item.status === 'published' ? (item.behind ? 'warn' : 'ok') : undefined}>{mark(stateOf(item.status, item.behind))}</Pill>,
    },
    { key: 'author', head: t('head.author'), width: '150px', minor: true, text: item => (item.mine ? t('you') : item.authorName) },
    { key: 'changed', head: t('head.changed'), width: '150px', minor: true, kind: 'date', text: item => whenOf(item.updatedAt, lang), order: item => item.updatedAt },
  ];
  const count = (n: number) => t('list.count', { count: n });
  const noSystems = (
    <Empty title={t('list.emptyTitle')} hint={t('list.emptyHint')}
      action={<Button variant="primary" disabled={busy} onClick={() => setMode('blank')}>{t('blank.name')}</Button>} />
  );
  const first = (
    <Empty title={t('list.emptyTitle')} hint={t('list.firstHint')} action={
      <div className="inline">
        <Button variant="primary" disabled={busy} onClick={() => void lesson()}>{t('list.firstLesson')}</Button>
        <Button disabled={busy} onClick={() => setMode('copy')}>{t('list.firstSample')}</Button>
        <Button disabled={busy} onClick={() => setMode('blank')}>{t('blank.name')}</Button>
      </div>} />
  );

  return (
    <Page section="system">
      <PageHead crumb={t('page.crumb')} title={t('page.title')} lead={t('page.lead')} actions={
        <>
          <Button onClick={() => setMode(mode === 'copy' ? null : 'copy')}>{t('sample')}</Button>
          <Button variant="primary" onClick={() => setMode('blank')}>{t('blank.add')}</Button>
        </>
      } />
      {trouble ? <Verdict tone="bad">{trouble}</Verdict> : null}

      {mode === 'blank' ? (
        <Card>
          <CardHead title={t('naming.title')} sub={t('naming.sub')}
            actions={<Button size="sm" variant="ghost" onClick={() => setMode(null)}>{t('common:cancel')}</Button>} />
          <div className="gate__form">
            <Input value={title} onChange={setTitle} autoFocus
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
      ) : mode === 'copy' ? (
        <>
          <CardHead title={t('list.copyTitle')} sub={t('list.copyHint')}
            actions={<Button size="sm" variant="ghost" onClick={() => setMode(null)}>{t('list.back')}</Button>} />
          <FindTable
            items={systems} columns={columns} rowKey={item => item.id} count={count} placeholder={t('list.find')}
            initial={{ key: 'changed', dir: 'desc' }} busy={busy} empty={loaded ? noSystems : null}
            groups={KINDS.map(kind => ({ key: kind, label: t(`ui:groups.${kind}`) }))}
            groupOf={item => kinOf(item.authorName, item.mine === true || (Boolean(me) && item.authorName === me))}
            acts={item => (
              <>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void look(item)}>{t('act.view')}</Button>
                <Button size="sm" disabled={busy} onClick={() => void copyFrom(item)}>{t('act.copy')}</Button>
              </>
            )}
          />
        </>
      ) : loaded ? (
        <FindTable
          items={own} columns={columns} rowKey={item => item.id} count={count} placeholder={t('list.find')}
          initial={{ key: 'changed', dir: 'desc' }} busy={busy} empty={first}
          onOpen={item => void open(item)}
          acts={item => (
            <>
              <Button size="sm" disabled={busy} onClick={() => void open(item)}>{t('act.open')}</Button>
              {item.mine ? <DangerButton size="sm" onConfirm={() => remove(item)}>{t('act.remove')}</DangerButton> : null}
            </>
          )}
        />
      ) : null}
    </Page>
  );
}
