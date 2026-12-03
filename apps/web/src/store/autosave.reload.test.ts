// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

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
  beforeEach(() => { vi.resetModules(); saveSystem.mockClear(); getSystem.mockReset(); });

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
