// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const saveSystem = vi.fn().mockResolvedValue({ id: 'sys-9', updatedAt: 'v2' });
const getSystem = vi.fn();
vi.mock('../api/client.ts', async () => {
  const real = await vi.importActual<typeof import('../api/client.ts')>('../api/client.ts');
  return { ...real, saveSystem: (...args: unknown[]) => saveSystem(...args), getSystem: (...args: unknown[]) => getSystem(...args), saveCompendium: vi.fn() };
});

const draft = { id: 'new-system', name: 'Черновик', tables: {}, effects: {}, grants: [] };
const server = { id: 'new-system', name: 'С сервера', tables: {}, effects: {}, grants: [] };

const reload = (origin: Record<string, unknown>) => {
  localStorage.clear();
  localStorage.setItem('vtt.world', JSON.stringify({
    state: { system: draft, compendium: { records: [] }, sheets: [], origin: { mode: 'system', systemId: 'sys-9', ...origin } },
    version: 0,
  }));
};

describe('автосохранение после перезагрузки страницы', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.resetModules(); saveSystem.mockClear(); getSystem.mockReset(); });
  afterEach(() => { vi.useRealTimers(); });

  it('черновик, не успевший уйти на сервер, уходит до публикации — поверх той же версии', async () => {
    reload({ systemVersion: 'v1' });
    getSystem.mockResolvedValue({ id: 'sys-9', title: 'С сервера', updatedAt: 'v1', system: server });
    const { settle } = await import('./autosave.ts');
    expect(await settle()).toBe(true);
    expect(saveSystem).toHaveBeenCalledTimes(1);
    expect(saveSystem.mock.calls[0]!.slice(0, 2)).toEqual(['sys-9', 'Черновик']);
    expect(saveSystem.mock.calls[0]![3]).toBe('v1');
  });

  it('на сервере версия новее черновика — черновик не затирает её, открывается серверная, черновик остаётся копией', async () => {
    reload({ systemVersion: 'v0' });
    getSystem.mockResolvedValue({ id: 'sys-9', title: 'С сервера', updatedAt: 'v1', system: server });
    const { settle } = await import('./autosave.ts');
    const { useWorld, brokenDraft } = await import('./world.ts');
    expect(await settle()).toBe(true);
    expect(saveSystem).not.toHaveBeenCalled();
    expect(useWorld.getState().system.name).toBe('С сервера');
    expect(brokenDraft()).toContain('Черновик');
  });

  it('черновик совпадает с сервером — ничего не пишется', async () => {
    reload({});
    getSystem.mockResolvedValue({ id: 'sys-9', title: 'Черновик', updatedAt: 'v1', system: draft });
    const { settle } = await import('./autosave.ts');
    expect(await settle()).toBe(true);
    expect(saveSystem).not.toHaveBeenCalled();
  });
});

describe('сверка черновика с сервером', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.resetModules(); saveSystem.mockClear(); getSystem.mockReset(); });
  afterEach(() => { vi.useRealTimers(); });

  it('сверка не удалась — вслепую ничего не пишется; удалась позже — черновик уходит поверх своей версии', async () => {
    reload({ systemVersion: 'v1' });
    getSystem.mockRejectedValueOnce(new Error('нет связи'));
    const { settle, useAutosave } = await import('./autosave.ts');
    getSystem.mockRejectedValueOnce(new Error('нет связи'));
    expect(await settle()).toBe(false);
    expect(useAutosave.getState().state).toMatchObject({ kind: 'failed', why: 'нет связи' });
    expect(saveSystem).not.toHaveBeenCalled();
    getSystem.mockResolvedValue({ id: 'sys-9', title: 'С сервера', updatedAt: 'v1', system: server });
    const { useWorld } = await import('./world.ts');
    useWorld.getState().editSystem(next => { next.name = 'Черновик 2'; });
    expect(await settle()).toBe(true);
    expect(useAutosave.getState().state.kind).toBe('saved');
    expect(saveSystem).toHaveBeenCalledTimes(1);
    expect(saveSystem.mock.calls[0]![1]).toBe('Черновик 2');
    expect(saveSystem.mock.calls[0]![3]).toBe('v1');
  });

  it('правка, сделанная пока шла сверка, не теряется', async () => {
    reload({ systemVersion: 'v1' });
    let answer: (value: unknown) => void = () => undefined;
    getSystem.mockReturnValue(new Promise(resolve => { answer = resolve; }));
    const { settle } = await import('./autosave.ts');
    const { useWorld } = await import('./world.ts');
    await Promise.resolve();
    useWorld.getState().editSystem(next => { next.name = 'Поправлено'; });
    answer({ id: 'sys-9', title: 'Черновик', updatedAt: 'v1', system: draft });
    expect(await settle()).toBe(true);
    expect(saveSystem).toHaveBeenCalledTimes(1);
    expect(saveSystem.mock.calls[0]![1]).toBe('Поправлено');
    expect(useWorld.getState().system.name).toBe('Поправлено');
  });

  it('серверная версия новее — компендиум и листы остаются те, что на экране', async () => {
    reload({ systemVersion: 'v0' });
    let answer: (value: unknown) => void = () => undefined;
    getSystem.mockReturnValue(new Promise(resolve => { answer = resolve; }));
    const { settle } = await import('./autosave.ts');
    const { useWorld } = await import('./world.ts');
    await Promise.resolve();
    const sheets = [{ id: 'hero', name: 'Герой', of: 'pc', has: [], values: {}, effects: [] }];
    useWorld.setState({ sheets: sheets as never });
    answer({ id: 'sys-9', title: 'С сервера', updatedAt: 'v1', system: server });
    expect(await settle()).toBe(true);
    expect(useWorld.getState().system.name).toBe('С сервера');
    expect(useWorld.getState().sheets.map(sheet => sheet.id)).toEqual(['hero']);
  });
});

describe('копии черновика', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.resetModules(); localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); });

  it('вторая копия не затирает первую', async () => {
    const { keepStaleDraft, brokenDraft } = await import('./world.ts');
    keepStaleDraft({ name: 'первая' });
    keepStaleDraft({ name: 'вторая' });
    expect(brokenDraft()).toContain('первая');
    expect(brokenDraft()).toContain('вторая');
  });

  it('после перезагрузки страницы плашка помнит, что копия — от более новой версии на сервере; «Понятно» это снимает', async () => {
    const first = await import('./world.ts');
    first.keepStaleDraft({ name: 'первая' });
    vi.resetModules();
    const second = await import('./world.ts');
    expect(second.useStaleDraft.getState().stale).toBe(true);
    second.forgetBrokenDraft();
    vi.resetModules();
    const third = await import('./world.ts');
    expect(third.useStaleDraft.getState().stale).toBe(false);
  });
});
