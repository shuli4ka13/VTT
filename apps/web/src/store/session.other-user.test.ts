// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const login = vi.fn();
const saveSystem = vi.fn();
vi.mock('../api/client.ts', async () => {
  const real = await vi.importActual<typeof import('../api/client.ts')>('../api/client.ts');
  return {
    ...real,
    login: (...args: unknown[]) => login(...args),
    saveSystem: (...args: unknown[]) => saveSystem(...args),
    getSystem: vi.fn().mockResolvedValue({ id: 'sys-9', title: 'Черновик', updatedAt: 'v1', system: { id: 'new-system', name: 'Черновик', tables: {}, effects: {}, grants: [] } }),
  };
});

const seat = (userId: string) => {
  localStorage.clear();
  localStorage.setItem('vtt.session', JSON.stringify({ state: { name: 'Первый', userId }, version: 0 }));
  localStorage.setItem('vtt.world.broken', JSON.stringify({ name: 'копия первого' }));
  localStorage.setItem('vtt.world', JSON.stringify({
    state: {
      system: { id: 'new-system', name: 'Черновик', tables: {}, effects: {}, grants: [] },
      compendium: { records: [] }, sheets: [],
      origin: { mode: 'system', systemId: 'sys-9', systemVersion: 'v1' },
    },
    version: 0,
  }));
};

describe('черновик и смена пользователя в одном браузере', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.resetModules(); login.mockReset(); saveSystem.mockReset(); });
  afterEach(() => { vi.useRealTimers(); });

  it('другой пользователь не получает черновик и копию прежнего', async () => {
    seat('u1');
    login.mockResolvedValue({ token: 't2', name: 'Второй', userId: 'u2' });
    const { useWorld, brokenDraft } = await import('./world.ts');
    const { settle } = await import('./autosave.ts');
    const { useSession } = await import('./session.ts');
    await settle();
    expect(useWorld.getState().system.name).toBe('Черновик');
    await useSession.getState().enter('Второй');
    expect(useWorld.getState().system.name).not.toBe('Черновик');
    expect(useWorld.getState().origin.systemId).toBeUndefined();
    expect(brokenDraft()).toBeNull();
    expect(localStorage.getItem('vtt.world') ?? '').not.toContain('Черновик');
    await settle();
    expect(saveSystem).not.toHaveBeenCalled();
  });

  it('тот же пользователь входит снова — черновик на месте', async () => {
    seat('u1');
    login.mockResolvedValue({ token: 't1', name: 'Первый', userId: 'u1' });
    const { useWorld } = await import('./world.ts');
    const { useSession } = await import('./session.ts');
    await useSession.getState().enter('Первый');
    expect(useWorld.getState().system.name).toBe('Черновик');
    expect(useWorld.getState().origin.systemId).toBe('sys-9');
  });
});
