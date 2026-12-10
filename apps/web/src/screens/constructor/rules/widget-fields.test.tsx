// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import { lintSystem } from '@vtt/engine';
import type { System } from '@vtt/schema';
import { TableColumnCard } from './tables-section.tsx';
import { useWorld } from '../../../store/world.ts';
import { openAll } from '../../../testing/render-open.tsx';
import { forbiddenKeys, shownText, leaks } from '../../../testing/no-keys.tsx';

const world = SAMPLE_WORLDS.find(one => one.system.name === 'Daggerheart')!;

function Live({ id, column }: { id: string; column: string }) {
  const system = useWorld(state => state.system);
  const editSystem = useWorld(state => state.editSystem);
  const table = system.tables![id]!;
  return (
    <TableColumnCard
      id={id} table={table} column={table.columns!.find(c => c.key === column)!} system={system}
      edit={change => editSystem(draft => change(draft.tables![id]!))} onClose={() => {}}
    />
  );
}

const fear = () => useWorld.getState().system.tables!.stol!.columns!.find(c => c.key === 'fear')!;
const box = () => screen.getByLabelText(/Над сценой/) as HTMLInputElement;

describe('конструктор: колонка стола над сценой', () => {
  beforeEach(() => {
    useWorld.setState(state => ({ ...state, system: structuredClone(world.system) as unknown as System, compendium: structuredClone(world.compendium) }));
  });
  afterEach(cleanup);

  it('образец показывает «Над сценой» включённой и сам по себе ничего не меняет', () => {
    const before = structuredClone(useWorld.getState().system);
    render(<Live id="stol" column="fear" />);
    expect(box().checked).toBe(true);
    expect(useWorld.getState().system).toEqual(before);
  });

  it('галочка пишет пустой виджет и снимает ключ', () => {
    render(<Live id="stol" column="fear" />);
    fireEvent.click(box());
    expect(fear()).not.toHaveProperty('widget');
    fireEvent.click(box());
    expect(fear().widget).toEqual({});
  });

  it('«Где»: сбоку пишется, сверху ключ снимает', () => {
    render(<Live id="stol" column="fear" />);
    fireEvent.click(screen.getByText('сбоку'));
    expect(fear().widget).toEqual({ at: 'side', view: { kind: 'pips' } });
    fireEvent.click(screen.getByText('сверху'));
    expect(fear().widget).toEqual({ view: { kind: 'pips' } });
  });

  it('вид и иконки пишут данные, «кружки» и «как у поля» снимают ключи', () => {
    render(<Live id="stol" column="fear" />);
    fireEvent.click(screen.getByRole('radio', { name: 'сердце' }));
    expect(fear().widget).toEqual({ view: { kind: 'pips', icons: 'heart' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Круг зарядов' }));
    expect(fear().widget).toEqual({ view: { kind: 'charges', icons: 'heart' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Полоса' }));
    expect(fear().widget?.view).toEqual({ kind: 'bar' });
    fireEvent.click(screen.getByRole('radio', { name: 'Точки' }));
    fireEvent.click(screen.getByRole('radio', { name: 'череп' }));
    fireEvent.click(screen.getByRole('radio', { name: 'кружки' }));
    expect(fear().widget).toEqual({ view: { kind: 'pips' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Как у поля' }));
    expect(fear().widget).toEqual({});
  });

  it('иконки модуля — под «ещё», проходят проверку «Проблем» как ссылка', () => {
    render(<Live id="stol" column="fear" />);
    openAll();
    const input = screen.getByPlaceholderText('автор/имя:ключ') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'ana/hearts:heart' } });
    fireEvent.blur(input);
    expect(fear().widget?.view?.icons).toBe('ana/hearts:heart');
    expect(lintSystem(useWorld.getState().system).some(p => /иконок «ana\/hearts:heart» нет/.test(p.text))).toBe(false);
  });

  it('поле с виджетом не показывает ключей: ни «pips», ни «heart», ни «top»', () => {
    render(<Live id="stol" column="fear" />);
    fireEvent.click(screen.getByRole('radio', { name: 'сердце' }));
    openAll();
    const seen = shownText();
    expect(leaks(seen, [...forbiddenKeys(world), 'pips', 'heart', 'top', 'side', 'charges'])).toEqual([]);
  });

  it('у колонки листа переключателя нет', () => {
    const name = Object.entries(useWorld.getState().system.tables ?? {}).find(([, t]) => t.shape === 'single' && (t.owner === undefined || t.owner === 'sheet') && t.columns?.length)!;
    render(<Live id={name[0]} column={name[1].columns![0]!.key} />);
    expect(screen.queryByLabelText(/Над сценой/)).toBeNull();
  });
});
