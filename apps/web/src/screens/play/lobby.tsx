import { useCallback, useEffect, useState } from 'react';
import { useRoom, lastTable } from '../../store/room.ts';
import { useNavigate } from 'react-router';
import { Card, CardHead, Button, DangerButton, Verdict, Empty, Input, Select } from '../../ui/primitives.tsx';
import { RowsTable, Tabs } from '../../ui/layout.tsx';
import { FindTable } from '../../ui/find-table.tsx';
import type { TableColumn } from '../../ui/find-table.tsx';
import { Page, PageHead } from '../../ui/page-head.tsx';
import { kinOf } from '../../ui/mine-groups.tsx';
import type { Kin } from '../../ui/mine-groups.tsx';
import { useLocale } from '../../store/locale.ts';
import { listRooms, listWorlds, listWorldSheets, createRoom, closeRoom, deleteWorld } from '../../api/client.ts';
import { BuildWorld } from './build-world.tsx';
import { whenOf } from '../../ui/stamp.ts';
import type { RoomSummary, WorldSummary, WorldSheets } from '@vtt/schema';
import { t as tx, useT } from '../../i18n/play.ts';

const KINDS: Kin[] = ['mine', 'samples', 'others'];
const SEATS = ['gm', 'play', 'otherRooms'] as const;

type Tab = 'rooms' | 'worlds' | 'build';

const tabs = () => [
  { key: 'rooms', label: tx('play:lobby.tab.rooms') },
  { key: 'worlds', label: tx('play:lobby.tab.worlds') },
  { key: 'build', label: tx('play:lobby.tab.build') },
] as const;

function SoloStart({ world, onDone, onError }: { world: WorldSummary; onDone: () => void; onError: (message: string) => void }) {
  const t = useT('play');
  const join = useRoom(s => s.join);
  const [name, setName] = useState('');
  const [offer, setOffer] = useState<WorldSheets>({ sheets: [], kinds: [] });
  const [of, setOf] = useState('');

  useEffect(() => {
    let live = true;
    listWorldSheets(world.id).then(found => { if (live) setOffer(found); }).catch(() => undefined);
    return () => { live = false; };
  }, [world.id]);

  const open = async (title: string, solo: { sheetId?: string; of?: string }) => {
    try {
      const room = await createRoom(world.id, title, solo);
      onDone();
      join(room.id);
    } catch (err) { onError((err as Error).message); }
  };
  const create = () => {
    const title = name.trim();
    if (title) void open(title, of ? { of } : {});
  };

  return (
    <Card>
      <CardHead title={t('lobby.solo.title', { world: world.title })} actions={<Button size="sm" onClick={onDone}>{t('lobby.solo.close')}</Button>} />
      <div className="stack stack--tight">
        {offer.sheets.length ? (
          <>
            <span className="field__label">{t('lobby.solo.ready')}</span>
            <div className="solo-ready">
              {offer.sheets.map(sheet => (
                <Button key={sheet.id} size="sm" onClick={() => void open(sheet.name, { sheetId: sheet.id })}>
                  {sheet.kind ? `${sheet.name} · ${sheet.kind}` : sheet.name}
                </Button>
              ))}
            </div>
            <span className="field__label">{t('lobby.solo.fresh')}</span>
          </>
        ) : null}
        <Input value={name} onChange={setName} placeholder={t('lobby.solo.name')} autoFocus={!offer.sheets.length}
          onKeyDown={e => { if (e.key === 'Enter') create(); }} />
        {offer.kinds.length ? (
          <Select
            value={of} label={t('lobby.solo.kind')}
            options={[['', t('sheet.noKind')], ...offer.kinds.map(kind => [kind.key, kind.label] as const)] as never}
            onChange={setOf}
          />
        ) : null}
        <Button variant="primary" disabled={!name.trim()} onClick={create}>{t('lobby.solo.create')}</Button>
      </div>
    </Card>
  );
}

export function Lobby() {
  const t = useT('play');
  const join = useRoom(s => s.join);
  const error = useRoom(s => s.error);
  const setError = useRoom(s => s.setError);
  const lang = useLocale(s => s.lang);
  const navigate = useNavigate();

  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [worlds, setWorlds] = useState<WorldSummary[]>([]);

  const refresh = useCallback(() => Promise
    .all([listWorlds(), listRooms()])
    .then(([nextWorlds, nextRooms]) => {
      setWorlds(nextWorlds);
      setRooms(nextRooms);
    })
    .catch(err => setError((err as Error).message)), [setError]);

  useEffect(() => { void refresh(); }, [refresh]);

  const [tab, setTab] = useState<Tab>('rooms');
  const worldOf = new Map(worlds.map(world => [world.id, world]));
  const [soloFor, setSoloFor] = useState<WorldSummary | null>(null);
  const [editing, setEditing] = useState<WorldSummary | null>(null);
  const resume = lastTable();
  const tables = rooms.filter(room => !room.solo);
  const sheets = rooms.filter(room => room.solo);

  const roomColumns: TableColumn<RoomSummary>[] = [
    {
      key: 'title', head: t('col.table'), width: 'minmax(0, 1.4fr)', text: room => room.title,
      cell: (room, mark) => (room.behind ? <>{mark(room.title)} <span className="lobby-behind">{t('lobby.rooms.behind')}</span></> : mark(room.title)),
    },
    { key: 'world', head: t('col.world'), width: 'minmax(0, 1fr)', minor: true, text: room => worldOf.get(room.worldId)?.title ?? '' },
    { key: 'system', head: t('col.system'), width: 'minmax(0, 1fr)', minor: true, text: room => worldOf.get(room.worldId)?.systemName ?? '' },
    { key: 'gm', head: t('col.gm'), width: '110px', minor: true, text: room => (room.gm ? t('lobby.rooms.you') : room.gmName) },
    { key: 'members', head: t('col.atTable'), width: '100px', minor: true, kind: 'number', text: room => String(room.memberCount), order: room => room.memberCount },
    { key: 'created', head: t('col.created'), width: '110px', minor: true, kind: 'date', text: room => whenOf(room.createdAt, lang), order: room => room.createdAt },
  ];

  const worldColumns: TableColumn<WorldSummary>[] = [
    { key: 'title', head: t('col.world'), width: 'minmax(0, 1.6fr)', text: world => world.title },
    { key: 'system', head: t('col.system'), width: 'minmax(0, 1fr)', minor: true, text: world => world.systemName ?? '' },
    { key: 'author', head: t('col.author'), width: '150px', minor: true, text: world => world.authorName },
    { key: 'changed', head: t('col.changed'), width: '140px', minor: true, kind: 'date', text: world => whenOf(world.updatedAt, lang), order: world => world.updatedAt },
  ];

  const seatOf = (room: RoomSummary): string => (room.gm ? 'gm' : room.seat === true ? 'play' : 'otherRooms');

  return (
    <Page section="play">
      <PageHead crumb={t('lobby.page.crumb')} title={t('lobby.page.title')} lead={t('lobby.page.lead')} actions={
        <>
          <Button onClick={() => navigate('/play/modules')}>{t('app:nav.catalog')}</Button>
          <Button onClick={refresh}>{t('lobby.rooms.refresh')}</Button>
        </>
      } />
      {error ? <Verdict tone="bad">{error}</Verdict> : null}

      {sheets.length ? (
        <Card className="solo-mine lobby-list">
          <CardHead title={t('lobby.mine.title')} />
          <span className="faint solo-mine__hint">{t('lobby.mine.gone')}</span>
          <RowsTable
            columns={[
              { head: t('lobby.mine.sheet'), width: 'minmax(0, 2fr)' },
              { head: t('col.world'), width: 'minmax(0, 1fr)', minor: true },
              { head: t('col.created'), width: '150px', minor: true },
              { head: '', width: 'auto' },
            ]}
            rows={[...sheets].sort((x, y) => y.createdAt.localeCompare(x.createdAt)).map(room => ({
              key: room.id,
              onOpen: () => join(room.id),
              cells: [
                room.title,
                worldOf.get(room.worldId)?.title ?? '',
                whenOf(room.createdAt, lang),
                <>
                  <Button size="sm" onClick={() => join(room.id)}>{t('lobby.mine.open')}</Button>
                  <DangerButton size="sm" onConfirm={() => {
                    closeRoom(room.id)
                      .then(() => refresh())
                      .catch(err => setError((err as Error).message));
                  }}>
                    {t('common:delete')}
                  </DangerButton>
                </>,
              ],
            }))}
          />
        </Card>
      ) : null}

      <div className="page-tabs"><Tabs value={tab} options={tabs()} onChange={setTab} /></div>

      {tab === 'rooms' ? (
        <FindTable
          className="lobby-list" items={tables} columns={roomColumns} rowKey={room => room.id}
          count={n => t('lobby.rooms.count', { count: n })} placeholder={t('lobby.rooms.find')}
          initial={{ key: 'created', dir: 'desc' }}
          onOpen={room => join(room.id)}
          groups={SEATS.map(key => ({ key, label: t(`ui:groups.${key}`) }))}
          groupOf={seatOf}
          empty={
            <Card className="lobby-list">
              <Empty
                title={t('lobby.rooms.none')}
                hint={t('lobby.rooms.noneHint')}
                action={<Button variant="secondary" size="sm" onClick={() => setTab('worlds')}>{t('lobby.tab.worlds')}</Button>}
              />
            </Card>
          }
          acts={room => (
            <>
              <Button size="sm" variant={room.id === resume ? 'primary' : undefined} onClick={() => join(room.id)}>{t(room.id === resume ? 'lobby.rooms.continue' : 'lobby.rooms.enter')}</Button>
              {room.gm ? (
                <DangerButton size="sm" onConfirm={() => {
                  closeRoom(room.id)
                    .then(() => refresh())
                    .catch(err => setError((err as Error).message));
                }}>
                  {t('common:delete')}
                </DangerButton>
              ) : null}
            </>
          )}
        />
      ) : null}

      {tab === 'build' ? <BuildWorld onBuilt={() => { void refresh(); setTab('worlds'); }} /> : null}

      {tab === 'worlds' && editing ? <BuildWorld key={editing.id} editing={editing} onCancel={() => setEditing(null)} onBuilt={() => { void refresh(); }} /> : null}

      {tab === 'worlds' ? (
        <FindTable
          className="lobby-list" items={worlds} columns={worldColumns} rowKey={world => world.id}
          count={n => t('lobby.worlds.count', { count: n })} placeholder={t('lobby.worlds.find')}
          initial={{ key: 'changed', dir: 'desc' }}
          groups={KINDS.map(kind => ({ key: kind, label: t(`ui:groups.${kind}`) }))}
          groupOf={world => kinOf(world.authorName, world.mine === true)}
          empty={
            <Card className="lobby-list">
              <Empty
                title={t('lobby.worlds.none')}
                action={<Button variant="secondary" size="sm" onClick={() => setTab('build')}>{t('lobby.tab.build')}</Button>}
              />
            </Card>
          }
          acts={world => (
            <>
              <Button size="sm" onClick={async () => {
                try {
                  const room = await createRoom(world.id, t('lobby.worlds.roomTitle', { title: world.title }));
                  void refresh();
                  join(room.id);
                } catch (err) { setError((err as Error).message); }
              }}>
                {t('lobby.worlds.createRoom')}
              </Button>
              <Button size="sm" onClick={() => { setEditing(null); setSoloFor(world); }}>{t('lobby.solo.start')}</Button>
              {world.mine ? <Button size="sm" onClick={() => { setSoloFor(null); setEditing(world); }}>{t('lobby.worlds.edit')}</Button> : null}
              {world.mine ? (
                <DangerButton size="sm" onConfirm={() => {
                  deleteWorld(world.id)
                    .then(() => refresh())
                    .catch(err => setError((err as Error).message));
                }}>
                  {t('common:delete')}
                </DangerButton>
              ) : null}
            </>
          )}
        />
      ) : null}

      {tab === 'worlds' && soloFor ? <SoloStart key={soloFor.id} world={soloFor} onDone={() => { setSoloFor(null); void refresh(); }} onError={setError} /> : null}
    </Page>
  );
}
