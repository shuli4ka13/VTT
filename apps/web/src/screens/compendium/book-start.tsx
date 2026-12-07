import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useWorld } from '../../store/world.ts';
import { useSession } from '../../store/session.ts';
import { useLocale } from '../../store/locale.ts';
import { rememberVersion } from '../../store/autosave.ts';
import { Button, DangerButton, Card, CardHead, Empty, Input, Verdict } from '../../ui/primitives.tsx';
import { FindTable, Pill } from '../../ui/find-table.tsx';
import type { TableColumn } from '../../ui/find-table.tsx';
import { Page, PageHead } from '../../ui/page-head.tsx';
import { kinOf } from '../../ui/mine-groups.tsx';
import type { Kin } from '../../ui/mine-groups.tsx';
import { whenOf } from '../../ui/stamp.ts';
import { copyTitle } from '../author/start.tsx';
import {
  listSystems, getSystem, listCompendiums, getCompendium, createCompendium, deleteCompendium,
} from '../../api/client.ts';
import type { Compendium, CompendiumSummary, SystemSummary } from '@vtt/schema';
import { Trans, dataT, useT } from '../../i18n/author.ts';

const KINDS: Kin[] = ['mine', 'samples', 'others'];

const EMPTY: Compendium = { records: [] };

export function BookStart() {
  const t = useT('book');
  const system = useWorld(s => s.system);
  const sheets = useWorld(s => s.sheets);
  const me = useSession(s => s.name);
  const lang = useLocale(s => s.lang);
  const replaceWorld = useWorld(s => s.replaceWorld);
  const setOrigin = useWorld(s => s.setOrigin);
  const navigate = useNavigate();

  const [systems, setSystems] = useState<SystemSummary[]>([]);
  const [books, setBooks] = useState<CompendiumSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [chosen, setChosen] = useState<{ id: string; title: string } | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);

  useEffect(() => {
    listSystems()
      .then(all => setSystems(all.filter(item => item.status === 'published')))
      .catch(err => setTrouble((err as Error).message));
    listCompendiums()
      .then(list => { setBooks(list); setLoaded(true); })
      .catch(err => setTrouble((err as Error).message));
  }, []);

  const close = () => { setAdding(false); setChosen(null); };

  const pickSystem = async (summary: SystemSummary) => {
    setBusy(true);
    setTrouble(null);
    try {
      const saved = await getSystem(summary.id);
      replaceWorld({ system: saved.system, compendium: EMPTY, sheets });
      setOrigin({
        mode: 'compendium', systemId: saved.id, systemTitle: saved.title,
        systemMine: summary.authorName === me,
        compendiumId: undefined, compendiumTitle: undefined,
      });
      setChosen({ id: saved.id, title: saved.title });
      setTitle(dataT(saved.system)('book:start.newTitle', { name: saved.title }));
    } catch (err) {
      setTrouble((err as Error).message);
    } finally { setBusy(false); }
  };

  const create = async () => {
    if (!chosen) return;
    setBusy(true);
    try {
      const td = dataT(useWorld.getState().system);
      const name = title.trim() || td('book:start.newTitle', { name: chosen.title });
      const saved = await createCompendium(name, chosen.id, EMPTY);
      rememberVersion({ compendium: saved.updatedAt });
      setOrigin({ compendiumId: saved.id, compendiumTitle: name });
      navigate('/book/edit');
    } catch (err) {
      setTrouble((err as Error).message);
    } finally { setBusy(false); }
  };

  const remove = (summary: CompendiumSummary) => {
    setTrouble(null);
    deleteCompendium(summary.id)
      .then(() => listCompendiums())
      .then(setBooks)
      .catch(err => setTrouble((err as Error).message));
  };

  const open = async (summary: CompendiumSummary, copy: boolean) => {
    setBusy(true);
    setTrouble(null);
    try {
      const [owner, saved] = await Promise.all([getSystem(summary.systemId), getCompendium(summary.id)]);
      const ground = {
        mode: 'compendium' as const, systemId: owner.id, systemTitle: owner.title,
        systemMine: systems.find(item => item.id === owner.id)?.authorName === me,
      };
      if (copy) {
        const name = copyTitle(saved.title, books.filter(item => item.systemId === owner.id).map(item => item.title));
        const made = await createCompendium(name, owner.id, saved.compendium);
        rememberVersion({ compendium: made.updatedAt });
        replaceWorld({ system: owner.system, compendium: saved.compendium, sheets });
        setOrigin({ ...ground, compendiumId: made.id, compendiumTitle: name });
      } else {
        rememberVersion({ compendium: saved.updatedAt });
        replaceWorld({ system: owner.system, compendium: saved.compendium, sheets });
        setOrigin({ ...ground, compendiumId: saved.id, compendiumTitle: saved.title });
      }
      navigate('/book/edit');
    } catch (err) {
      setTrouble((err as Error).message);
    } finally { setBusy(false); }
  };

  const stateOf = (item: CompendiumSummary) => (item.status === 'published' ? t('start.state.published') : t('start.state.draft'));
  const columns: TableColumn<CompendiumSummary>[] = [
    { key: 'title', head: t('start.head.book'), width: 'minmax(0, 1.6fr)', text: item => item.title },
    { key: 'system', head: t('start.head.system'), width: '220px', minor: true, text: item => item.systemName ?? '' },
    { key: 'items', head: t('start.head.items'), width: '110px', minor: true, kind: 'number', text: item => String(item.itemCount ?? ''), order: item => item.itemCount ?? 0 },
    {
      key: 'state', head: t('start.head.state'), width: '150px', minor: true, text: stateOf,
      cell: (item, mark) => <Pill tone={item.status === 'published' ? 'ok' : undefined}>{mark(stateOf(item))}</Pill>,
    },
    { key: 'changed', head: t('start.head.bookChanged'), width: '140px', minor: true, kind: 'date', text: item => whenOf(item.updatedAt, lang), order: item => item.updatedAt },
  ];
  const systemColumns: TableColumn<SystemSummary>[] = [
    { key: 'title', head: t('start.head.system'), width: 'minmax(0, 2fr)', text: item => item.title },
    { key: 'author', head: t('start.head.author'), width: 'minmax(0, 1fr)', minor: true, text: item => item.authorName },
    { key: 'changed', head: t('start.head.changed'), width: '150px', minor: true, kind: 'date', text: item => whenOf(item.updatedAt, lang), order: item => item.updatedAt },
  ];

  return (
    <Page section="book">
      <PageHead crumb={t('page.crumb')} title={t('page.title')} lead={t('page.lead')} actions={
        adding
          ? <Button onClick={close}>{t('page.close')}</Button>
          : <Button variant="primary" onClick={() => setAdding(true)}>{t('page.new')}</Button>
      } />
      {trouble ? <Verdict tone="bad">{trouble}</Verdict> : null}

      {adding && chosen ? (
        <>
          <Verdict tone="ok" action={
            <Button size="sm" variant="ghost" onClick={() => setChosen(null)}>
              {t('start.chooseOther')}
            </Button>
          }>
            <Trans i18nKey="book:start.system" values={{ name: chosen.title }} components={{ b: <b /> }} />
          </Verdict>
          <Card>
            <CardHead title={t('start.newHead')} />
            <div className="gate__form">
              <Input value={title} onChange={setTitle} placeholder={dataT(system)('book:start.newTitle', { name: chosen.title })}
                onKeyDown={e => { if (e.key === 'Enter') void create(); }} />
              <Button variant="primary" disabled={busy} onClick={() => void create()}>
                {busy ? t('start.creating') : t('start.create')}
              </Button>
            </div>
          </Card>
        </>
      ) : adding ? (
        <>
          <CardHead title={t('start.title')} sub={t('start.lead')} />
          <FindTable
            items={systems} columns={systemColumns} rowKey={item => item.id} placeholder={t('start.findSystem')}
            count={n => t('start.systemCount', { count: n })} initial={{ key: 'changed', dir: 'desc' }} busy={busy}
            onOpen={item => void pickSystem(item)}
            groups={KINDS.map(kind => ({ key: kind, label: t(`ui:groups.${kind}`) }))}
            groupOf={item => kinOf(item.authorName, item.mine === true)}
            empty={
              <Empty title={t('start.noSystems.title')} hint={t('start.noSystems.hint')}
                action={<Button variant="primary" onClick={() => navigate('/author/start')}>{t('start.noSystems.action')}</Button>} />
            }
            acts={item => <Button size="sm" disabled={busy} onClick={() => void pickSystem(item)}>{t('start.pick')}</Button>}
          />
        </>
      ) : loaded ? (
        <FindTable
          items={books} columns={columns} rowKey={item => item.id} placeholder={t('page.find')}
          count={n => t('page.count', { count: n })} initial={{ key: 'changed', dir: 'desc' }} busy={busy}
          onOpen={item => void open(item, false)}
          groups={KINDS.map(kind => ({ key: kind, label: t(`ui:groups.${kind}`) }))}
          groupOf={item => kinOf(item.authorName, item.mine === true || (Boolean(me) && item.authorName === me))}
          empty={
            <Empty title={t('start.noBooks.title')} hint={t('start.noBooks.hint')}
              action={<Button variant="primary" disabled={busy} onClick={() => setAdding(true)}>{t('start.noBooks.action')}</Button>} />
          }
          acts={item => (
            <>
              <Button size="sm" disabled={busy} onClick={() => void open(item, false)}>{t('start.open')}</Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void open(item, true)}>{t('start.copy')}</Button>
              {item.mine ? <DangerButton size="sm" onConfirm={() => remove(item)}>{t('common:delete')}</DangerButton> : null}
            </>
          )}
        />
      ) : null}
    </Page>
  );
}
