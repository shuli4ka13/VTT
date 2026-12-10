// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';

const saveSystem = vi.fn();
vi.mock('../api/client.ts', async () => {
  const real = await vi.importActual<typeof import('../api/client.ts')>('../api/client.ts');
  return { ...real, saveSystem: (...args: unknown[]) => saveSystem(...args), createSystem: vi.fn(), saveCompendium: vi.fn() };
});

const { useWorld, emptySystem, undoEdit, redoEdit, setHistoryClock } = await import('./world.ts');
const { useHistory, LIMIT } = await import('./history.ts');
const { useAutosave, settle, rememberVersion, markClean } = await import('./autosave.ts');

let time = 0;
const rename = (name: string) => useWorld.getState().editSystem(draft => { draft.name = name; });
const nameNow = () => useWorld.getState().system.name;

describe('отмена правок системы: один общий стек', () => {
  beforeEach(() => {
    time = 0;
    setHistoryClock(() => time);
    useWorld.getState().replaceWorld({ system: emptySystem(), compendium: { records: [] }, sheets: [] });
    rename('Старт');
    time = 10_000;
    useHistory.getState().clear();
  });

  it('правка поля отменяется к прежней системе, «вернуть» возвращает новую', () => {
    const before = useWorld.getState().system;
    rename('Новая');
    expect(undoEdit()).toBe(true);
    expect(useWorld.getState().system).toBe(before);
    expect(redoEdit()).toBe(true);
    expect(nameNow()).toBe('Новая');
    expect(redoEdit()).toBe(false);
  });

  it('набор текста подряд склеивается в один шаг, пауза начинает новый', () => {
    for (const text of ['Н', 'Но', 'Нов']) { rename(text); time += 100; }
    time += 5_000;
    rename('Нова');
    rename('Новая');
    expect(nameNow()).toBe('Новая');
    undoEdit();
    expect(nameNow()).toBe('Нов');
    undoEdit();
    expect(nameNow()).toBe('Старт');
    expect(undoEdit()).toBe(false);
  });

  it('правки разных полей не склеиваются', () => {
    rename('А');
    useWorld.getState().editSystem(draft => { draft.id = 'other'; });
    undoEdit();
    expect(useWorld.getState().system.id).toBe('new-system');
    expect(nameNow()).toBe('А');
  });

  it('правка эффекта, колонки и компендиума тоже в стеке', () => {
    useWorld.getState().editSystem(draft => { draft.effects.hit = { label: 'Удар', activation: 'manual', steps: [] } as never; });
    useWorld.getState().editEffect('hit', draft => { draft.label = 'Выпад'; });
    useWorld.getState().editCompendium(draft => { draft.records = [{ id: 'r1' } as never]; });
    undoEdit();
    expect(useWorld.getState().compendium.records).toHaveLength(0);
    undoEdit();
    expect(useWorld.getState().system.effects.hit!.label).toBe('Удар');
    undoEdit();
    expect(useWorld.getState().system.effects.hit).toBeUndefined();
  });

  it('шагов не больше предела: самые старые забываются', () => {
    for (let n = 0; n < LIMIT + 10; n++) { time += 5_000; rename(`имя ${n}`); }
    let steps = 0;
    while (undoEdit()) steps++;
    expect(steps).toBe(LIMIT);
  });

  it('новая правка после отмены сбрасывает «вернуть»', () => {
    rename('Один');
    time += 5_000;
    rename('Два');
    undoEdit();
    time += 5_000;
    rename('Три');
    expect(redoEdit()).toBe(false);
  });

  it('изменение мимо стека (например привоз) отменяется целиком, а не вместе с прошлой правкой', () => {
    rename('Правка');
    const kept = useWorld.getState().system;
    const brought = { ...kept, constants: { x: 1 } as never };
    useWorld.setState({ system: brought });
    undoEdit();
    expect(useWorld.getState().system).toBe(kept);
    redoEdit();
    expect(useWorld.getState().system).toBe(brought);
  });

  it('открыли другую систему — стек пуст', () => {
    rename('Правка');
    useWorld.getState().replaceWorld({ system: { ...emptySystem(), name: 'Чужая' }, compendium: { records: [] }, sheets: [] });
    expect(undoEdit()).toBe(false);
    expect(nameNow()).toBe('Чужая');
  });

  it('отмена уходит в автосохранение новой версией', async () => {
    saveSystem.mockReset();
    saveSystem.mockResolvedValue({ id: 'sys-1', updatedAt: 'v2' });
    rememberVersion({ system: undefined });
    useWorld.getState().setOrigin({ mode: 'system', systemId: 'sys-1' });
    markClean();
    rename('Правка');
    expect(await settle()).toBe(true);
    saveSystem.mockClear();
    undoEdit();
    expect(useAutosave.getState().state.kind).toBe('dirty');
    expect(await settle()).toBe(true);
    expect(saveSystem).toHaveBeenCalledTimes(1);
    expect((saveSystem.mock.calls[0]![2] as { name: string }).name).toBe('Старт');
  });
});
