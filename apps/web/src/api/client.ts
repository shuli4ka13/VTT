import { api } from '@vtt/schema';
import type { Session, SystemSummary, PublishedSystem, CompendiumSummary, PublishedCompendium, WorldSummary, RoomSummary, CreateRoomRequest, WorldSheets, RoomState, ActIntent, RoomDelta, System, Compendium, Sheet, SavedRef, UpgradePlan, LogPage, BookMisfit } from '@vtt/schema';
import { z } from 'zod';
import type { ZodType } from 'zod';
import { t } from '../i18n/index.ts';
import { useLocale } from '../store/locale.ts';

export const BASE = '/api';

let token: string | null = localStorage.getItem('vtt.token');

export const currentToken = () => token;

let lost: (() => void) | null = null;

export const onSessionLost = (listener: () => void): void => { lost = listener; };

const changed = new Set<() => void>();

export const onTokenChange = (listener: () => void): (() => void) => {
  changed.add(listener);
  return () => { changed.delete(listener); };
};

export function setToken(next: string | null): void {
  const was = token;
  token = next;
  if (next) localStorage.setItem('vtt.token', next);
  else localStorage.removeItem('vtt.token');
  if (was !== next) for (const listener of [...changed]) listener();
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly issues: string[] = [], readonly code: string | null = null) {
    super(message);
    this.name = 'ApiError';
  }
}

async function call<S extends ZodType>(path: string, schema: S, init?: RequestInit): Promise<z.infer<S>> {
  const sent = token;
  const response = await fetch(BASE + path, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'accept-language': useLocale.getState().lang,
      ...(sent ? { authorization: `Bearer ${sent}` } : {}),
      ...init?.headers,
    },
  }).catch(() => { throw new ApiError(t('app:net.offline'), 0); });

  const body = await response.json().catch(() => null);

  if (!response.ok) {

    if (response.status === 401 && token === sent) { setToken(null); lost?.(); }
    const message = typeof body?.message === 'string' ? body.message : t('app:net.failed', { status: response.status });
    throw new ApiError(message, response.status, body?.issues ?? [], typeof body?.code === 'string' ? body.code : null);
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(
      t('app:net.shape'),
      response.status,
      parsed.error.issues.slice(0, 3).map((i: { path: PropertyKey[]; message: string }) =>
        `${i.path.join('.')}: ${i.message}`),
    );
  }
  return parsed.data;
}

const post = <S extends ZodType>(path: string, schema: S, body: unknown) =>
  call(path, schema, { method: 'POST', body: JSON.stringify(body) });

const put = <S extends ZodType>(path: string, schema: S, body: unknown) =>
  call(path, schema, { method: 'PUT', body: JSON.stringify(body) });

export const login = (name: string): Promise<Session> =>
  post('/auth/login', api.session, { name });

export const whoAmI = (): Promise<{ userId: string; name: string }> =>
  call('/auth/me', z.object({ userId: z.string(), name: z.string() }));

export const listSystems = (): Promise<SystemSummary[]> =>
  call('/systems', api.systemSummary.array());

export const getSystem = (id: string): Promise<PublishedSystem> =>
  call(`/systems/${id}`, api.publishedSystem);

export const createSystem = (title: string, system: System): Promise<SavedRef> =>
  post('/systems', api.savedRef, { title, system });

export const saveSystem = (
  id: string, title: string, system: System, since?: string,
): Promise<SavedRef> => put(`/systems/${id}`, api.savedRef, { title, system, since });

export const publishSystem = (id: string, since?: string): Promise<SavedRef & { version?: number }> =>
  post(`/systems/${id}/publish`, api.savedRef.extend({ version: z.number().int().positive().optional() }), { since });

export const misfitBooks = (systemId: string): Promise<BookMisfit[]> =>
  call(`/systems/${systemId}/books`, api.bookMisfit.array());

export const getUpgradePlan = (roomId: string): Promise<UpgradePlan> =>
  call(`/rooms/${roomId}/upgrade`, api.upgradePlan);

export const upgradeRoom = (roomId: string, to: number): Promise<UpgradePlan> =>
  post(`/rooms/${roomId}/upgrade`, api.upgradePlan, { to });

export const listCompendiums = (systemId?: string): Promise<CompendiumSummary[]> =>
  call(`/compendiums${systemId ? `?systemId=${encodeURIComponent(systemId)}` : ''}`,
    api.compendiumSummary.array());

export const getCompendium = (id: string): Promise<PublishedCompendium> =>
  call(`/compendiums/${id}`, api.publishedCompendium);

export const createCompendium = (
  title: string, systemId: string, compendium: Compendium,
): Promise<SavedRef> => post('/compendiums', api.savedRef, { title, systemId, compendium });

export const saveCompendium = (
  id: string, title: string, systemId: string, compendium: Compendium, since?: string,
): Promise<SavedRef> =>
  put(`/compendiums/${id}`, api.savedRef, { title, systemId, compendium, since });

export const publishCompendium = (id: string, since?: string): Promise<SavedRef> =>
  post(`/compendiums/${id}/publish`, api.savedRef, { since });

export const copyCompendium = (id: string, title: string, systemId: string): Promise<SavedRef> =>
  post(`/compendiums/${id}/copy`, api.savedRef, { title, systemId });

export const listWorlds = (): Promise<WorldSummary[]> =>
  call('/worlds', api.worldSummary.array());

export const publishWorld = (
  title: string, systemId: string, compendiumIds: string[], sheets: Sheet[],
): Promise<{ id: string }> => post('/worlds', publishedId,
  { title, systemId, compendiumIds, sheets });

export const editWorld = (id: string, title: string, compendiumIds: string[]): Promise<{ id: string }> =>
  call(`/worlds/${id}`, publishedId, { method: 'PATCH', body: JSON.stringify({ title, compendiumIds }) });

export const copyWorld = (id: string, title: string, systemId: string, compendiumIds: string[]): Promise<{ id: string }> =>
  post(`/worlds/${id}/copy`, publishedId, { title, systemId, compendiumIds });

export const listRooms = (): Promise<RoomSummary[]> =>
  call('/rooms', api.roomSummary.array());

export const listWorldSheets = (worldId: string): Promise<WorldSheets> =>
  call(`/worlds/${worldId}/sheets`, api.worldSheets);

export const createRoom = (worldId: string, title: string, solo?: CreateRoomRequest['solo']): Promise<RoomSummary> =>
  post('/rooms', api.roomSummary, { worldId, title, ...(solo ? { solo } : {}) });

export const closeRoom = (roomId: string): Promise<{ ok: boolean }> =>
  call(`/rooms/${roomId}`, z.object({ ok: z.boolean() }), { method: 'DELETE' });

const removed = z.object({ ok: z.boolean() });

export const deleteSystem = (id: string): Promise<{ ok: boolean }> =>
  call(`/systems/${id}`, removed, { method: 'DELETE' });

export const deleteCompendium = (id: string): Promise<{ ok: boolean }> =>
  call(`/compendiums/${id}`, removed, { method: 'DELETE' });

export const deleteWorld = (id: string): Promise<{ ok: boolean }> =>
  call(`/worlds/${id}`, removed, { method: 'DELETE' });

export const roomState = (roomId: string): Promise<RoomState> =>
  call(`/rooms/${roomId}`, api.roomState);

export const getLogPage = (roomId: string, before: number): Promise<LogPage> =>
  call(`/rooms/${roomId}/log?before=${before}`, api.logPage);

export const act = (intent: ActIntent): Promise<RoomDelta> =>
  post(`/rooms/${intent.roomId}/act`, api.roomDelta, intent);

const publishedId = z.object({ id: z.string() });

export const getJson = <S extends ZodType>(path: string, schema: S): Promise<z.infer<S>> => call(path, schema);
