// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { useModules, activeOf, elementsOf, findRef } from './modules.ts';
import { loadInto, manifestOf, roomWith } from './module-fixture.ts';
import { loadModule, forgetModules, assetUrl } from '../api/modules.ts';
import { tokenStyleOf } from '../screens/play/token-style.ts';

const withSettings = manifestOf('ab/pack', { 'token-style': [{ key: 'look', frame: 'f.png' }] }, {
  settings: [
    { key: 'size', type: 'number', level: 'room', personal: true, default: 1, min: 0, max: 9 },
    { key: 'tone', type: 'choice', level: 'system', options: ['a', 'b'], default: 'a' },
  ],
}, ['f.png']);

describe('реестр модулей', () => {
  beforeEach(() => { useModules.setState({ loaded: {} }); forgetModules(); localStorage.clear(); });
  afterEach(() => vi.unstubAllGlobals());

  it('значение настройки: личное, затем комната, затем система, затем умолчание', () => {
    loadInto(withSettings);
    const uses = (system?: object, room?: object, mine?: object) => roomWith({
      system: { id: 'x', modules: [{ id: 'ab/pack', version: '1.0.0', ...(system ? { values: system } : {}) }] } as never,
      modules: [
        ...(room ? [{ id: 'ab/pack', version: '1.0.0', level: 'room' as const, values: room }] : []),
        ...(mine ? [{ id: 'ab/pack', version: '1.0.0', level: 'personal' as const, by: 'me', values: mine }] : []),
      ],
    });
    const loaded = useModules.getState().loaded;
    const size = (room: ReturnType<typeof uses>) => activeOf(room, loaded, 'me').find(one => one.level !== 'personal')!.values.size;
    expect(size(uses())).toBe(1);
    expect(size(uses({ size: 2 }))).toBe(2);
    expect(size(uses({ tone: 'b' }, { size: 3 }))).toBe(3);
    expect(size(uses({}, { size: 3 }, { size: 5 }))).toBe(5);
    expect(size(uses({}, { size: 3 }, { size: 50 }))).toBe(3);
    expect(activeOf(uses({ tone: 'b' }), loaded, 'me')[0]!.values.tone).toBe('b');
  });

  it('манифест не прошёл проверку: модуль не действует, причина остаётся', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ id: 'ab/pack', version: '1.0.0' }) })));
    const done = await loadModule('ab/pack', '1.0.0');
    expect(done.manifest).toBeNull();
    expect(done.problems.length).toBeGreaterThan(0);
    useModules.setState({ loaded: { 'ab/pack@1.0.0': done } });
    const room = roomWith({ system: { id: 'x', modules: [{ id: 'ab/pack', version: '1.0.0' }] } as never });
    expect(activeOf(room, useModules.getState().loaded, 'me')).toEqual([]);
    expect(localStorage.getItem('vtt.module.ab/pack@1.0.0')).toBeNull();
  });

  it('хороший манифест оседает в кэше и второй раз сеть не зовёт', async () => {
    const fetcher = vi.fn(async () => ({ ok: true, status: 200, json: async () => withSettings }));
    vi.stubGlobal('fetch', fetcher);
    expect((await loadModule('ab/pack', '1.0.0')).manifest?.id).toBe('ab/pack');
    forgetModules();
    expect((await loadModule('ab/pack', '1.0.0')).manifest?.id).toBe('ab/pack');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(assetUrl(withSettings, 'f.png')).toMatch(/^\/api\/m\/[a-f0-9]{64}$/u);
  });

  it('личный модуль чужого игрока ложится на его фишку, а на остальные нет', () => {
    loadInto(withSettings);
    const room = roomWith({
      members: [{ userId: 'u1', name: 'А', role: 'player', sheetId: 's1' }, { userId: 'u2', name: 'Б', role: 'player', sheetId: 's2' }] as never,
      modules: [{ id: 'ab/pack', version: '1.0.0', level: 'personal', by: 'u1' }],
    });
    const actives = activeOf(room, useModules.getState().loaded, 'u2');
    expect(elementsOf(actives, 'token-style')).toHaveLength(1);
    expect(tokenStyleOf(actives, room, 's1').frame).toMatch(/\/m\//u);
    expect(tokenStyleOf(actives, room, 's2').frame).toBeNull();
    expect(findRef(actives, 'token-style', 'ab/pack:look')).not.toBeNull();
  });

  it('модуль уровня «комната» красит все фишки', () => {
    loadInto(withSettings);
    const room = roomWith({
      members: [{ userId: 'u1', name: 'А', role: 'player', sheetId: 's1' }] as never,
      modules: [{ id: 'ab/pack', version: '1.0.0', level: 'room' }],
    });
    const actives = activeOf(room, useModules.getState().loaded, 'u1');
    expect(tokenStyleOf(actives, room, 's1').frame).not.toBeNull();
    expect(tokenStyleOf(actives, room, 'other').frame).not.toBeNull();
  });

  it('временный сбой сети не закрепляется: следующий запрос пробует снова, но не чаще раза в несколько секунд', async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      vi.stubGlobal('fetch', vi.fn(async () => {
        calls += 1;
        if (calls === 1) throw new Error('offline');
        return { ok: true, status: 200, json: async () => withSettings };
      }));
      const ask = async () => { useModules.getState().ensure([{ id: 'ab/pack', version: '1.0.0' }]); await vi.advanceTimersByTimeAsync(0); };
      await ask();
      expect(useModules.getState().loaded['ab/pack@1.0.0']?.manifest).toBeNull();
      await ask();
      expect(calls).toBe(1);
      await vi.advanceTimersByTimeAsync(6000);
      await ask();
      expect(calls).toBe(2);
      expect(useModules.getState().loaded['ab/pack@1.0.0']?.manifest?.id).toBe('ab/pack');
    } finally { vi.useRealTimers(); }
  });

  it('«модуля нет» закрепляется: повторов нет', async () => {
    vi.useFakeTimers();
    try {
      const fetcher = vi.fn(async () => ({ ok: false, status: 404, statusText: 'x', json: async () => ({ message: 'нет' }), text: async () => '{"message":"нет"}' }));
      vi.stubGlobal('fetch', fetcher);
      const ask = async () => { useModules.getState().ensure([{ id: 'ab/pack', version: '1.0.0' }]); await vi.advanceTimersByTimeAsync(0); };
      await ask();
      await vi.advanceTimersByTimeAsync(20000);
      await ask();
      expect(fetcher).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });
});
