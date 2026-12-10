import { create } from 'zustand';
import { useWorld, keepStaleDraft } from './world.ts';
import { saveSystem, createSystem, saveCompendium, getSystem, getCompendium, ApiError } from '../api/client.ts';
import { dataT, t } from '../i18n/author.ts';
import { onOtherUser } from './session.ts';

const PAUSE = 1500;

export type SaveState =
  | { kind: 'idle' }
  | { kind: 'dirty' }
  | { kind: 'saving' }
  | { kind: 'saved'; at: string }
  | { kind: 'failed'; why: string; issues: string[] };

interface AutosaveState {
  state: SaveState;
  set: (next: SaveState) => void;
}

export const useAutosave = create<AutosaveState>()(set => ({
  state: { kind: 'idle' },
  set: next => set({ state: next }),
}));

const clock = () => new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

let versions: { system?: string; compendium?: string } = {};
let sent = '';
let timer: ReturnType<typeof setTimeout> | null = null;
let pending: (() => Promise<void>) | null = null;

let holding = false;
let checked = false;
let checkError: unknown = null;
let checking: Promise<void> | null = null;

const check = (): Promise<void> => (checking ??= reconcile().finally(() => { checking = null; }));

export const knownVersion = (): { system?: string; compendium?: string } => ({ ...versions });

const quietly = (change: () => void): void => {
  holding = true;
  try { change(); } finally { holding = false; }
};

const keepVersion = (patch: { system?: string; compendium?: string }): void => {
  versions = { ...versions, ...patch };
  quietly(() => useWorld.getState().setOrigin({
    ...('system' in patch ? { systemVersion: patch.system } : {}),
    ...('compendium' in patch ? { compendiumVersion: patch.compendium } : {}),
  }));
};

export const rememberVersion = (patch: { system?: string; compendium?: string }): void => {
  keepVersion(patch);
  sent = '';
  checked = true;
  checkError = null;
};

async function flush(): Promise<void> {
  if (!pending) return;
  const job = pending;
  pending = null;
  if (timer) { clearTimeout(timer); timer = null; }
  await job();
}

let ready: Promise<void> = Promise.resolve();

export async function settle(): Promise<boolean> {
  if (typeof document !== 'undefined') (document.activeElement as HTMLElement | null)?.blur?.();
  await ready;
  if (!checked) await check();
  await flush();
  return checked && useAutosave.getState().state.kind !== 'failed';
}

export const saveLabel = (state: SaveState, idle: string): string =>
  state.kind === 'saving' ? t('author:save.saving')
    : state.kind === 'dirty' ? t('author:save.dirty')
      : state.kind === 'saved' ? t('author:save.saved', { at: state.at })
        : state.kind === 'failed' ? t('author:save.failed', { why: [state.why, ...state.issues.slice(0, 2)].join(' · ') })
          : idle;

function snapshotOf(): string {
  const { system, compendium, origin } = useWorld.getState();
  const { mode, compendiumTitle } = origin;
  const td = dataT(system);
  const title = mode === 'system'
    ? (system.name ?? td('author:save.untitled'))
    : (compendiumTitle ?? td('author:save.untitled'));
  return JSON.stringify({ mode, title, body: mode === 'system' ? system : compendium });
}

export function markClean(): void {
  sent = snapshotOf();
  pending = null;
  if (timer) { clearTimeout(timer); timer = null; }
  useAutosave.getState().set({ kind: 'idle' });
}

function schedule(): void {
  if (holding) return;
  if (useWorld.getState().viewing) {
    if (timer) { clearTimeout(timer); timer = null; }
    pending = null;
    return;
  }
  if (timer) { clearTimeout(timer); timer = null; }
  pending = null;

  const { system, compendium, origin } = useWorld.getState();
  const { mode, systemId, compendiumId, compendiumTitle } = origin;

  const target = mode === 'system' ? systemId : compendiumId;
  if (!target) return;

  const td = dataT(system);
  const title = mode === 'system'
    ? (system.name ?? td('author:save.untitled'))
    : (compendiumTitle ?? td('author:save.untitled'));
  const snapshot = JSON.stringify({ mode, title, body: mode === 'system' ? system : compendium });
  if (snapshot === sent) return;

  pending = async () => {
    if (!checked) {
      await check();
      if (checked) await flush();
      else {
        useAutosave.getState().set({
          kind: 'failed',
          why: (checkError as Error | null)?.message ?? '',
          issues: checkError instanceof ApiError ? checkError.issues : [],
        });
      }
      return;
    }
    useAutosave.getState().set({ kind: 'saving' });
    try {
      if (mode === 'system') {
        const saved = await saveSystem(target, title, system, versions.system).catch(async err => {
          if (!(err instanceof ApiError) || err.status !== 404) throw err;
          const fresh = await createSystem(title, system);
          useWorld.getState().setOrigin({ systemId: fresh.id, systemMine: true, publication: 'draft' });
          return fresh;
        });
        sent = snapshot;
        keepVersion({ system: saved.updatedAt });
      } else {
        const book = await saveCompendium(
          target, title, systemId!, compendium, versions.compendium);
        sent = snapshot;
        keepVersion({ compendium: book.updatedAt });
      }
      useAutosave.getState().set({ kind: 'saved', at: clock() });
    } catch (err) {
      useAutosave.getState().set({
        kind: 'failed',
        why: (err as Error).message,
        issues: err instanceof ApiError ? err.issues : [],
      });
    }
  };

  useAutosave.getState().set({ kind: 'dirty' });
  if (mode === 'system' && origin.publication === 'live') useWorld.getState().setOrigin({ publication: 'behind' });

  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { void flush(); }, PAUSE);
}

const canonical = (value: unknown): unknown =>
  (Array.isArray(value) ? value.map(canonical)
    : value && typeof value === 'object'
      ? Object.fromEntries(Object.keys(value as Record<string, unknown>).sort().map(key => [key, canonical((value as Record<string, unknown>)[key])]))
      : value);

const sameData = (a: unknown, b: unknown): boolean => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

async function reconcile(): Promise<void> {
  if (useWorld.getState().viewing) { checked = true; return; }
  const before = useWorld.getState().origin;
  const system$ = before.mode === 'system';
  const id = system$ ? before.systemId : before.compendiumId;
  if (!checked) versions = { ...versions, system: versions.system ?? before.systemVersion, compendium: versions.compendium ?? before.compendiumVersion };
  if (!id || before.lesson) { checked = true; schedule(); return; }
  let server: { updatedAt: string; body: unknown };
  try {
    if (system$) {
      const found = await getSystem(id);
      server = { updatedAt: found.updatedAt, body: found.system };
    } else {
      const found = await getCompendium(id);
      server = { updatedAt: found.updatedAt, body: found.compendium };
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) { checked = true; schedule(); return; }
    checkError = err;
    useAutosave.getState().set({ kind: 'failed', why: (err as Error).message, issues: err instanceof ApiError ? err.issues : [] });
    return;
  }
  checked = true;
  checkError = null;
  const { origin, system, compendium, sheets } = useWorld.getState();
  if (origin.mode !== before.mode || (system$ ? origin.systemId : origin.compendiumId) !== id) { schedule(); return; }
  const patch = system$ ? { system: server.updatedAt } : { compendium: server.updatedAt };
  const known = system$ ? origin.systemVersion : origin.compendiumVersion;
  if (sameData(system$ ? system : compendium, server.body)) {
    rememberVersion(patch);
    markClean();
    return;
  }
  if (known && known === server.updatedAt) {
    rememberVersion(patch);
    schedule();
    return;
  }
  keepStaleDraft({ system, compendium, sheets, origin });
  rememberVersion(patch);
  quietly(() => {
    if (system$) useWorld.getState().replaceWorld({ system: server.body as typeof system, compendium, sheets });
    else useWorld.getState().replaceWorld({ system, compendium: server.body as typeof compendium, sheets });
  });
  markClean();
}

onOtherUser(() => { versions = {}; sent = ''; });

useWorld.subscribe(schedule);
if (useWorld.persist.hasHydrated()) ready = check();
else useWorld.persist.onFinishHydration(() => { ready = check(); });

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush();
  });
  window.addEventListener('pagehide', () => { void flush(); });
}
