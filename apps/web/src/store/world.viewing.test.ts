// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { System } from '@vtt/schema';

const sample = (): System => ({ id: 'sample', name: 'Образец', effects: {}, grants: [], constants: {}, tables: {} });

const load = async () => {
  vi.resetModules();
  const world = await import('./world.ts');
  const fresh = await import('./fresh.ts');
  const history = await import('./history.ts');
  return { ...world, ...fresh, ...history };
};

describe('просмотр образца: стор не принимает правок', () => {
  beforeEach(() => { localStorage.clear(); });

  const open = (m: Awaited<ReturnType<typeof load>>) =>
    m.useWorld.getState().viewWorld(
      { system: sample(), compendium: { records: [] }, sheets: [] },
      { id: 'sample', title: 'Образец' },
      { mode: 'system', systemTitle: 'Образец', systemMine: false },
    );

  it('все правки стора ничего не меняют и не пишут стек отмены', async () => {
    const m = await load();
    open(m);
    const before = m.useWorld.getState().system;
    const { editSystem, editEffect, editColumn, editRules, editCompendium, editSheets } = m.useWorld.getState();
    editSystem(draft => { draft.name = 'Взлом'; });
    editEffect('x', draft => { draft.label = 'Взлом'; });
    editColumn('t', 'c', draft => { draft.label = 'Взлом'; });
    editRules(draft => { draft.name = 'Взлом'; });
    editCompendium(draft => { draft.records = [{ id: 'a', table: 't', label: 'A', cells: {} }]; });
    editSheets(draft => { draft.push({ id: 's' } as never); });
    const state = m.useWorld.getState();
    expect(state.system).toBe(before);
    expect(state.compendium.records).toEqual([]);
    expect(state.sheets).toEqual([]);
    expect(m.useHistory.getState().canBack({ system: state.system, compendium: state.compendium })).toBe(false);
  });

  it('Ctrl/Cmd+Z и кнопки отмены не действуют; редактор истории говорит «нельзя»', async () => {
    const m = await load();
    m.useWorld.getState().editSystem(draft => { draft.name = 'Первая'; });
    open(m);
    expect(m.undoEdit()).toBe(false);
    expect(m.redoEdit()).toBe(false);
    expect(m.useWorld.getState().system.name).toBe('Образец');
  });

  it('привоз готового отказывает: система не меняется, «Что добавилось» не появляется', async () => {
    const m = await load();
    open(m);
    const before = m.useWorld.getState().system;
    m.bring('Набор', system => ({ system: { ...system, name: 'Привезено' }, added: [{ kind: 'table', key: 'k' } as never] }));
    expect(m.useWorld.getState().system).toBe(before);
    expect(m.useFresh.getState().fresh).toBeNull();
  });

  it('запись системы напрямую через setState отказывает, а сведения об источнике пишутся', async () => {
    const m = await load();
    open(m);
    const before = m.useWorld.getState().system;
    m.useWorld.setState({ system: { ...before, name: 'Взлом' } });
    m.useWorld.setState(state => ({ system: { ...state.system, name: 'Взлом' }, activeTab: 'effects' }));
    expect(m.useWorld.getState().system).toBe(before);
    expect(m.useWorld.getState().activeTab).toBe('effects');
  });

  it('признак переживает перезагрузку, replaceWorld его снимает', async () => {
    const first = await load();
    open(first);
    await new Promise(resolve => setTimeout(resolve, 700));
    const second = await load();
    expect(second.useWorld.getState().viewing).toEqual({ id: 'sample', title: 'Образец' });
    expect(second.useWorld.getState().system.name).toBe('Образец');
    second.useWorld.getState().replaceWorld({ system: sample(), compendium: { records: [] }, sheets: [] });
    expect(second.useWorld.getState().viewing).toBeNull();
    second.useWorld.getState().editSystem(draft => { draft.name = 'Своя'; });
    expect(second.useWorld.getState().system.name).toBe('Своя');
  });
});
