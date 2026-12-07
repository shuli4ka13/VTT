import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button, Card, CardHead, Empty, Input, Verdict } from '../../ui/primitives.tsx';
import { FindTable } from '../../ui/find-table.tsx';
import type { TableColumn } from '../../ui/find-table.tsx';
import { MineGroups, kinOf } from '../../ui/mine-groups.tsx';
import type { Kin } from '../../ui/mine-groups.tsx';
import { listSystems, listCompendiums, publishWorld, editWorld } from '../../api/client.ts';
import type { CompendiumSummary, SystemSummary, WorldSummary } from '@vtt/schema';
import { Trans, useT } from '../../i18n/play.ts';

function ToSystems() {
  const t = useT('play');
  const navigate = useNavigate();
  return <Button size="sm" variant="primary" onClick={() => navigate('/author/start')}>{t('build.noSystems.action')}</Button>;
}

const KINDS: Kin[] = ['mine', 'samples', 'others'];

type Picked = Pick<SystemSummary, 'id' | 'title'>;

export function BuildWorld({ onBuilt, editing, onCancel }: { onBuilt: () => void; editing?: WorldSummary; onCancel?: () => void }) {
  const t = useT('play');
  const [systems, setSystems] = useState<SystemSummary[]>([]);
  const [system, setSystem] = useState<Picked | null>(editing ? { id: editing.systemId, title: editing.systemName } : null);
  const [books, setBooks] = useState<CompendiumSummary[]>([]);
  const [chosen, setChosen] = useState<string[]>(editing?.compendiumIds ?? []);
  const [title, setTitle] = useState(editing?.title ?? '');
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (editing) top.current?.scrollIntoView?.({ block: 'nearest' });
  }, [editing]);

  useEffect(() => {
    if (editing) return;
    listSystems()
      .then(all => setSystems(all.filter(item => item.status === 'published')))
      .catch(err => setTrouble((err as Error).message));
  }, [editing]);

  useEffect(() => {
    if (!system) return;
    listCompendiums(system.id)
      .then(all => setBooks(all.filter(item => item.status === 'published')))
      .catch(err => setTrouble((err as Error).message));
  }, [system]);

  const build = async () => {
    if (!system) return;
    setBusy(true);
    setTrouble(null);
    try {
      const name = title.trim() || system.title;
      if (editing) {
        await editWorld(editing.id, name, chosen);
        setDone(name);
        onBuilt();
        return;
      }
      await publishWorld(name, system.id, chosen, []);
      setDone(name);
      setSystem(null);
      setChosen([]);
      onBuilt();
    } catch (err) {
      setTrouble((err as Error).message);
    } finally { setBusy(false); }
  };

  const columns: TableColumn<SystemSummary>[] = [
    { key: 'title', head: t('col.system'), width: 'minmax(0, 2fr)', text: item => item.title },
    { key: 'author', head: t('col.author'), width: 'minmax(0, 1fr)', text: item => item.authorName },
  ];

  return (
    <div ref={top}>
      <Card>
        <CardHead
          title={editing ? t('build.edit.title') : t('build.title')}
          sub={editing ? t('build.edit.sub') : t('build.sub')}
          actions={onCancel ? <Button size="sm" variant="ghost" onClick={onCancel}>{t('build.edit.cancel')}</Button> : undefined}
        />

        {trouble ? <Verdict tone="bad">{trouble}</Verdict> : null}
        {done ? <Verdict tone="ok">{editing ? t('build.edit.saved', { name: done }) : t('build.built', { name: done })}</Verdict> : null}

        {system === null ? (
          systems.length === 0
            ? <Empty
                title={t('build.noSystems.title')}
                hint={t('build.noSystems.hint')}
                action={<ToSystems />}
              />
            : (
              <div className="stack stack--tight">
                <span className="field__label">{t('build.fromSystem')}</span>
                <FindTable
                  items={systems} columns={columns} rowKey={item => item.id} placeholder={t('build.find')}
                  count={n => t('build.count', { count: n })} initial={{ key: 'title', dir: 'asc' }}
                  onOpen={item => { setSystem(item); setTitle(item.title); }}
                  groups={KINDS.map(kind => ({ key: kind, label: t(`ui:groups.${kind}`) }))}
                  groupOf={item => kinOf(item.authorName, item.mine === true)}
                />
              </div>
            )
        ) : (
          <div className="stack">
            <Verdict tone="ok" action={editing ? undefined : (
              <Button size="sm" variant="ghost" onClick={() => { setSystem(null); setBooks([]); setChosen([]); }}>
                {t('build.otherSystem')}
              </Button>
            )}>
              <Trans i18nKey="play:build.system" values={{ title: system.title }} components={{ b: <b /> }} />
            </Verdict>

            <div className="stack stack--tight">
              <span className="field__label">{t('build.books')}</span>
              {books.length === 0
                ? <span className="faint">
                    {t('build.noBooks')}
                  </span>
                : (
                  <MineGroups items={books} author={book => book.authorName} mine={book => book.mine === true}
                    hot={book => chosen.includes(book.id)}>
                    {part => part.map(book => (
                      <label key={book.id} className="inline">
                        <input
                          type="checkbox"
                          checked={chosen.includes(book.id)}
                          onChange={e => setChosen(ids =>
                            e.target.checked ? [...ids, book.id] : ids.filter(id => id !== book.id))}
                        />
                        <span className="spacer">
                          {book.title}
                          <span className="faint">{t('build.bookMeta', { author: book.authorName, n: book.itemCount })}</span>
                        </span>
                      </label>
                    ))}
                  </MineGroups>
                )}
            </div>

            <div className="gate__form">
              <Input value={title} onChange={setTitle} placeholder={t('build.namePlaceholder')} />
              <Button variant="primary" disabled={busy} onClick={() => void build()}>
                {busy ? (editing ? t('build.edit.busy') : t('build.busy')) : (editing ? t('build.edit.submit') : t('build.submit'))}
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
