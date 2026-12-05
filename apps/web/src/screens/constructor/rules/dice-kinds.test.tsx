// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, fireEvent } from '@testing-library/react';
import { pickCombo, comboOptions } from '../../../testing/cards.ts';
import { renderOpen as render } from '../../../testing/render-open.tsx';
import { RollsSection } from './rolls-section.tsx';
import { DiceSection } from './dice-section.tsx';
import { RollEditsSection } from './roll-edits-section.tsx';
import type { System } from '@vtt/schema';

const hits = { label: 'Набор', kind: 'die', dice: [{ sides: 6, count: 3 }], read: { kind: 'count', atLeast: 5 } };
const d20 = { label: 'К20', kind: 'die', dice: [{ sides: 20 }] };

const make = (constants: Record<string, unknown>, rolls: Record<string, unknown> = {}, edits: Record<string, unknown> = {}) =>
  ({ tables: {}, effects: {}, constants, rolls, roll_edits: edits }) as unknown as System;

const options = (combo: HTMLElement): string[] => {
  const lines: { group: string; labels: string[] }[] = [];
  for (const item of comboOptions(combo)) {
    const last = lines[lines.length - 1];
    if (last && item.group && last.group === item.group) last.labels.push(item.label);
    else lines.push({ group: item.group, labels: [item.label] });
  }
  return lines.map(line => (line.group ? `${line.group}: ${line.labels.join(' | ')}` : line.labels[0]!));
};

describe('виды костей на экране правил', () => {
  afterEach(cleanup);

  const numberRow = (): HTMLElement =>
    [...document.body.querySelectorAll<HTMLElement>('.setting-row')].find(r => r.querySelector('.setting-row__label')?.textContent === 'Число поля — это')!;
  const numberChoices = (): string[] => [...numberRow().querySelectorAll('button')].map(b => b.title);
  const pressedChoice = (): string[] => [...numberRow().querySelectorAll<HTMLElement>('button[aria-pressed="true"]')].map(b => b.title);
  const choose = (label: string) => fireEvent.click([...numberRow().querySelectorAll('button')].find(b => b.title === label)!);
  const ещё = () => fireEvent.click([...document.body.querySelectorAll('button')].find(b => b.textContent?.startsWith('Ещё:'))!);

  it('у набора успехов в «Число поля — это» нет граней и «не больше»; чужое значение видно с пометкой', () => {
    const system = make({ h: hits }, { r: { die: 'h', fields: [], number: 'under' } });
    render(<RollsSection system={system} editSystem={change => change(system as never)} />);
    expect([...numberChoices()].sort()).toEqual(['порог: выпало не больше — не подходит этой кости', 'порог: выпало не меньше', 'прибавка к выпавшему', 'сколько костей бросить'].sort());
    expect(pressedChoice()).toEqual(['порог: выпало не больше — не подходит этой кости']);
    cleanup();
    const sound = make({ h: hits }, { r: { die: 'h', fields: [], number: 'count' } });
    render(<RollsSection system={sound} editSystem={change => change(sound as never)} />);
    expect(numberChoices()).toEqual(['прибавка к выпавшему', 'сколько костей бросить', 'порог: выпало не меньше']);
    expect(pressedChoice()).toEqual(['сколько костей бросить']);
  });

  it('у кости, число которой задаёт бросок, есть подпись, и вид назван словом', () => {
    const system = make({ h: hits }, { r: { die: 'h', fields: [], number: 'count', label: 'Проверка' } });
    render(<DiceSection system={system} editSystem={() => {}} usage={new Map()} />);
    expect(document.body.textContent).toContain('в броске «Проверка» число костей задаёт поле');
    expect(document.body.textContent).toContain('набор: считаем успехи');
  });

  it('у кости нет «ещё» у части и строки «Если костей ноль»', () => {
    const system = make({ h: hits, d: d20 });
    render(<DiceSection system={system} editSystem={() => {}} usage={new Map()} />);
    expect(document.body.textContent).not.toContain('Если костей ноль');
    expect(document.body.querySelector('.dice-term .fold')).toBeNull();
    expect(document.body.textContent).not.toContain('сверх');
  });

  const zeroRow = (root: HTMLElement) => root.querySelector<HTMLElement>('[role="combobox"][aria-label="Если костей ноль"]');

  it('у броска «сколько костей бросить» есть «Если костей ноль»: пишется и снимается', () => {
    const system = make({ h: hits }, { r: { die: 'h', fields: [], number: 'count' } });
    render(<RollsSection system={system} editSystem={change => change(system as never)} />);
    ещё();
    pickCombo(zeroRow(document.body)!, 'worst');
    expect(system.rolls!.r!.zero).toEqual({ count: 2 });
    pickCombo(zeroRow(document.body)!, 'best');
    expect(system.rolls!.r!.zero).toEqual({ count: 2, keep: 'best' });
    cleanup();
    const set = make({ h: hits }, { r: { die: 'h', fields: [], number: 'count', zero: { count: 2 } } });
    render(<RollsSection system={set} editSystem={change => change(set as never)} />);
    ещё();
    pickCombo(zeroRow(document.body)!, '');
    expect(set.rolls!.r).not.toHaveProperty('zero');
  });

  it('при «прибавка к выпавшему» строки «Если костей ноль» нет; смена числа поля снимает zero и keep', () => {
    const plain = make({ h: hits }, { r: { die: 'h', fields: [] } });
    render(<RollsSection system={plain} editSystem={change => change(plain as never)} />);
    ещё();
    expect(zeroRow(document.body)).toBeNull();
    cleanup();
    const system = make({ h: hits }, { r: { die: 'h', fields: [], number: 'count', zero: { count: 2 }, keep: { expr: '2' } } });
    render(<RollsSection system={system} editSystem={change => change(system as never)} />);
    choose('порог: выпало не меньше');
    expect(system.rolls!.r).not.toHaveProperty('zero');
    expect(system.rolls!.r).not.toHaveProperty('keep');
  });

  const palette = (system: System) => {
    const system2 = system;
    render(<RollEditsSection system={system2} editSystem={change => change(system2 as never)} usage={new Map()} />);
    fireEvent.click([...document.body.querySelectorAll('button')].find(b => b.textContent?.startsWith('Другие правки:'))!);
    const select = [...document.body.querySelectorAll<HTMLElement>('[role="combobox"]')].find(one => (one as HTMLInputElement).placeholder === '+ добавить…')!;
    return { select, system: system2 };
  };
  const edit = { label: 'Правка', ops: [] };

  it('в системе с одной к20: одна группа «одна кость», дикий кубик — в «остальные»', () => {
    const { select } = palette(make({ d: d20 }, { r: { die: 'd', fields: [] } }, { e: edit }));
    const groups = options(select);
    expect(groups.filter(line => line.includes(': '))).toHaveLength(2);
    const one = groups.find(line => line.startsWith('одна кость: '))!;
    const other = groups.find(line => line.startsWith('остальные: '))!;
    expect(one).not.toContain('дикий кубик');
    expect(other).toContain('дикий кубик');
  });

  it('с набором успехов и к20 — две группы, «добавить кость в набор» в обеих; выбор добавляет действие', () => {
    const { select, system } = palette(make({ d: d20, h: hits }, { r: { die: 'd', fields: [] }, s: { die: 'h', fields: [], number: 'count' } }, { e: edit }));
    const groups = options(select);
    const one = groups.find(line => line.startsWith('одна кость: '))!;
    const set = groups.find(line => line.startsWith('набор: считаем успехи: '))!;
    expect(one).toContain('добавить кость в набор');
    expect(set).toContain('добавить кость в набор');
    expect(set).toContain('дикий кубик');
    pickCombo(select, 'hits:addDie');
    expect((system.roll_edits as Record<string, { ops: unknown[] }>).e!.ops).toEqual([{ op: 'addDie' }]);
  });
});
