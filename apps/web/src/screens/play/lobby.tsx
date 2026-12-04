import { useCallback, useEffect, useState } from 'react';
import { useRoom, lastTable } from '../../store/room.ts';
import { Card, CardHead, Button, DangerButton, Verdict, Empty, Segmented, Input, Select } from '../../ui/primitives.tsx';
import { Columns, RowsTable } from '../../ui/layout.tsx';
import { MineGroups } from '../../ui/mine-groups.tsx';
import { listRooms, listWorlds, listWorldSheets, createRoom, closeRoom, deleteWorld } from '../../api/client.ts';
import { BuildWorld } from './build-world.tsx';
import { stampOf } from '../../ui/stamp.ts';
import type { RoomSummary, WorldSummary, WorldSheets } from '@vtt/schema';
import { t as tx, useT } from '../../i18n/play.ts';

export { stampOf };

type Tab = 'rooms' | 'worlds' | 'build';
type Order = 'time' | 'world' | 'system';

const tabs = () => [
  { key: 'rooms', label: tx('play:lobby.tab.rooms') },
  { key: 'worlds', label: tx('play:lobby.tab.worlds') },
  { key: 'build', label: tx('play:lobby.tab.build') },
] as const;

const orders = () => [
  { key: 'time', label: tx('play:lobby.order.time') },
  { key: 'world', label: tx('play:lobby.order.world') },
  { key: 'system', label: tx('play:lobby.order.system') },
] as const;

const byText = (x: string, y: string): number => x.localeCompare(y, 'ru');
const newest = (x: string, y: string): number => y.localeCompare(x);

export function sortRooms(rooms: readonly RoomSummary[], worlds: readonly WorldSummary[], order: Order): RoomSummary[] {
  const world = new Map(worlds.map(one => [one.id, one]));
  const name = (room: RoomSummary) => world.get(room.worldId)?.title ?? '';
  const system = (room: RoomSummary) => world.get(room.worldId)?.systemName ?? '';
  return [...rooms].sort((x, y) =>
    (order === 'world' ? byText(name(x), name(y)) : 0)
    || (order === 'system' ? byText(system(x), system(y)) || byText(name(x), name(y)) : 0)
    || newest(x.createdAt, y.createdAt));
}

export function sortWorlds(worlds: readonly WorldSummary[], order: Order): WorldSummary[] {
  return [...worlds].sort((x, y) =>
    (order === 'time' ? newest(x.updatedAt, y.updatedAt) : 0)
    || (order === 'system' ? byText(x.systemName, y.systemName) : 0)
    || byText(x.title, y.title));
}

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
      <CardHead title={t('lobby.solo.title', { world: world.title })} actions={<Button size="sm" variant="ghost" onClick={onDone}>{t('lobby.solo.close')}</Button>} />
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
  const [roomOrder, setRoomOrder] = useState<Order>('time');
  const [worldOrder, setWorldOrder] = useState<Order>('time');
  const worldOf = new Map(worlds.map(world => [world.id, world]));
  const [soloFor, setSoloFor] = useState<WorldSummary | null>(null);
  const [editing, setEditing] = useState<WorldSummary | null>(null);
  const resume = lastTable();
  const tables = rooms.filter(room => !room.solo);
  const sheets = rooms.filter(room => room.solo);

  return (
    <Columns main={{
      body: (
        <>
          {error ? <Verdict tone="bad">{error}</Verdict> : null}

          {sheets.length ? (
            <Card className="solo-mine lobby-list">
              <CardHead title={t('lobby.mine.title')} />
              <span className="faint solo-mine__hint">{t('lobby.mine.gone')}</span>
              <RowsTable
                columns={[
                  { head: t('lobby.mine.sheet'), width: 'minmax(0, 2fr)' },
                  { head: t('col.world'), width: 'minmax(0, 1fr)', minor: true },
                  { head: t('col.created'), width: '132px', minor: true },
                  { head: '', width: 'auto' },
                ]}
                rows={sortRooms(sheets, worlds, 'time').map(room => ({
                  key: room.id,
                  onOpen: () => join(room.id),
                  cells: [
                    room.title,
                    worldOf.get(room.worldId)?.title ?? '',
                    stampOf(room.createdAt),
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

          <Segmented value={tab} options={tabs()} onChange={setTab} />

          {tab === 'rooms' ? <Card className="lobby-list">
            <CardHead
              title={t('lobby.rooms.title')}
              actions={<>
                <Segmented value={roomOrder} options={orders()} onChange={setRoomOrder} />
                <Button size="sm" onClick={refresh}>{t('lobby.rooms.refresh')}</Button>
              </>}
            />
            {tables.length === 0
              ? <Empty
                  title={t('lobby.rooms.none')}
                  hint={t('lobby.rooms.noneHint')}
                  action={<Button size="sm" onClick={() => setTab('worlds')}>{t('lobby.tab.worlds')}</Button>}
                />
              : (
                <>
                  <span className="faint">{t('lobby.rooms.gmDeletes')}</span>
                  <MineGroups items={tables} author={room => room.gmName} mine={room => room.gm || room.seat === true}>
                    {part => (
                      <RowsTable
                        columns={[
                          { head: t('col.table'), width: 'minmax(0, 2fr)' },
                          { head: t('col.world'), width: 'minmax(0, 1fr)', minor: true },
                          { head: t('col.system'), width: 'minmax(0, 1fr)', minor: true },
                          { head: t('col.gm'), width: 'minmax(0, 1fr)', minor: true },
                          { head: t('col.atTable'), width: '88px', minor: true },
                          { head: t('col.created'), width: '132px', minor: true },
                          { head: '', width: 'auto' },
                        ]}
                        rows={[...sortRooms(part, worlds, roomOrder)].sort((x, y) => Number(y.id === resume) - Number(x.id === resume)).map(room => ({
                          key: room.id,
                          onOpen: () => join(room.id),
                          cells: [
                            room.behind ? <>{room.title} <span className="lobby-behind">{t('lobby.rooms.behind')}</span></> : room.title,
                            worldOf.get(room.worldId)?.title ?? '',
                            worldOf.get(room.worldId)?.systemName ?? '',
                            room.gmName,
                            room.memberCount,
                            stampOf(room.createdAt),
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
                            </>,
                          ],
                        }))}
                      />
                    )}
                  </MineGroups>
                </>
              )}
          </Card> : null}

          {tab === 'build' ? <BuildWorld onBuilt={() => { void refresh(); setTab('worlds'); }} /> : null}

          {tab === 'worlds' && editing ? <BuildWorld key={editing.id} editing={editing} onCancel={() => setEditing(null)} onBuilt={() => { void refresh(); }} /> : null}

          {tab === 'worlds' ? <Card className="lobby-list">
            <CardHead
              title={t('lobby.worlds.title')}
              actions={<Segmented value={worldOrder} options={orders()} onChange={setWorldOrder} />}
            />
            {worlds.length === 0
              ? <Empty
                  title={t('lobby.worlds.none')}
                  action={<Button size="sm" onClick={() => setTab('build')}>{t('lobby.tab.build')}</Button>}
                />
              : (
                <MineGroups items={worlds} author={world => world.authorName} mine={world => world.mine === true}>
                  {part => (
                    <RowsTable
                      columns={[
                        { head: t('col.world'), width: 'minmax(0, 2fr)' },
                        { head: t('col.system'), width: 'minmax(0, 1fr)', minor: true },
                        { head: t('col.author'), width: 'minmax(0, 1fr)', minor: true },
                        { head: t('col.changed'), width: '132px', minor: true },
                        { head: '', width: 'auto' },
                      ]}
                      rows={sortWorlds(part, worldOrder).map(world => ({
                        key: world.id,
                        cells: [
                          world.title,
                          world.systemName,
                          world.authorName,
                          stampOf(world.updatedAt),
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
                          </>,
                        ],
                      }))}
                    />
                  )}
                </MineGroups>
              )}
          </Card> : null}

          {tab === 'worlds' && soloFor ? <SoloStart key={soloFor.id} world={soloFor} onDone={() => { setSoloFor(null); void refresh(); }} onError={setError} /> : null}
        </>
      ),
    }} />
  );
}
