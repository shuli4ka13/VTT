// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { RollsSection } from './rolls-section.tsx';
import { within, pickCombo } from '../../../testing/cards.ts';
import { openRows } from '../../../testing/render-open.tsx';
import type { System } from '@vtt/schema';
import { LITE_WORLDS } from '@vtt/engine/samples';

const make = (roll: Record<string, unknown>) => ({
  tables: { outcome: { label: 'Исходы', shape: 'rows', columns: [{ key: 'name', label: 'Название' }], rows: [] } }, effects: {},
  constants: { d: { label: 'Кость', kind: 'die', dice: [{ sides: 20 }] } },
  rolls: { r: { die: 'd', fields: [], ...roll } },
}) as unknown as System;

const run = (roll: Record<string, unknown>) => {
  const system = make(roll);
  render(<RollsSection system={system} editSystem={change => change(system as never)} />);
  openRows();
  return { system, view: { container: document.body } };
};

const card = (title: string): HTMLButtonElement =>
  [...document.body.querySelectorAll<HTMLButtonElement>('.choice-card')].find(b => b.querySelector('.choice-card__title')?.textContent === title)!;

const decideSelf = () => fireEvent.click(card('Решает сам'));

const MARGIN = 'Степени — число, в формулах «степени»';
const openGrades = () => fireEvent.click([...document.body.querySelectorAll('button')].find(b => b.textContent === 'Степени и ступени…')!);
const part = (label: string): HTMLElement => document.body.querySelector<HTMLElement>(`section[aria-label="${label}"], aside[aria-label="${label}"]`)!;

const row = (root: HTMLElement, label: string): HTMLElement =>
  [...root.querySelectorAll<HTMLElement>('.dict-row, .setting-row')].find(r => r.querySelector('.dict-row__label, .setting-row__label')?.textContent === label)!;

describe('«Правила → Броски»: успех и степени числом', () => {
  afterEach(cleanup);

  it('у броска «не больше» правила пишутся и снимаются пустыми', () => {
    const { system, view } = run({ number: 'under' });
    within(view.container).formula(row(view.container, 'Успех, если'), '@rolled <= @threshold');
    expect(system.rolls!.r).toMatchObject({ success: { expr: '@rolled <= @threshold' } });
    cleanup();
    const live = make({ number: 'under' });
    const shown = render(<RollsSection system={live} editSystem={change => redraw(change)} />);
    const redraw: Parameters<typeof RollsSection>[0]['editSystem'] = change => { change(live as never); shown.rerender(<RollsSection system={live} editSystem={redraw} />); };
    openRows();
    openGrades();
    const preset = (label: string) => fireEvent.click([...part(MARGIN).querySelectorAll('button')].find(b => b.textContent === label)!);
    expect(part(MARGIN).querySelector('[aria-pressed="true"]')!.textContent).toBe('порог − выпало');
    preset('разница десятков');
    expect(live.rolls!.r).toMatchObject({ margin: { expr: 'floor(@threshold / 10) - floor(@rolled / 10)' } });
    preset('порог − выпало');
    expect(live.rolls!.r).not.toHaveProperty('margin');
    cleanup();
    const again = run({ number: 'under', success: { expr: '@threshold' } });
    within(again.view.container).formula(row(again.view.container, 'Успех, если'), '');
    expect(again.system.rolls!.r).not.toHaveProperty('success');
  });

  it('у обычного броска выбрано «Отдаёт число» и строк успеха нет; после «Решает сам» они появляются и подсказывают, кто считает успех', () => {
    const { view } = run({});
    expect(card('Отдаёт число').getAttribute('aria-pressed')).toBe('true');
    expect(card('Решает сам').getAttribute('aria-pressed')).toBe('false');
    for (const label of ['Успех, если', 'Насколько хорошо']) expect(row(view.container, label)).toBeUndefined();
    decideSelf();
    expect(card('Решает сам').getAttribute('aria-pressed')).toBe('true');
    for (const label of ['Успех, если', 'Насколько хорошо']) expect(row(view.container, label)).toBeTruthy();
    expect(view.container.textContent).not.toContain('успеха и степеней правило не считает');
    expect(view.container.innerHTML).toContain('пусто — успех считает «Проверка» в эффекте');
    expect(view.container.textContent).toContain('бросок');
  });

  it('«Отдаёт число» у самостоятельного броска стирает успех, степени, ступени и «не больше»', () => {
    const { system, view } = run({ number: 'under', success: { expr: 'true' }, margin: { expr: '1' }, degrees: [{ label: 'Успех', if: { expr: 'true' } }] });
    expect(card('Решает сам').getAttribute('aria-pressed')).toBe('true');
    expect(row(view.container, 'Успех, если')).toBeTruthy();
    fireEvent.click(card('Отдаёт число'));
    for (const key of ['success', 'margin', 'degrees', 'number']) expect(system.rolls!.r).not.toHaveProperty(key);
  });

  it('ступени пишутся списком и снимаются вместе с ключом', () => {
    const { system, view } = run({});
    decideSelf();
    openGrades();
    fireEvent.click([...part('Ступени').querySelectorAll('button')].find(b => b.textContent === '+ ступень')!);
    expect(system.rolls!.r!.degrees).toHaveLength(1);
    cleanup();
    const again = run({ degrees: [{ label: 'Успех', if: { expr: 'true' } }] });
    openGrades();
    fireEvent.click(again.view.container.querySelector('[aria-label="убрать ступень"]')!);
    expect(again.system.rolls!.r).not.toHaveProperty('degrees');
  });
});

describe('«Правила → Броски»: два поля', () => {
  afterEach(cleanup);

  it('переключатель пишет pair и снимает ключ', () => {
    const system = make({});
    system.constants!.d = { label: 'Кость', kind: 'die', dice: [{ sides: 6, name: 'а' }, { sides: 6, name: 'б' }] } as never;
    render(<RollsSection system={system} editSystem={change => change(system as never)} />);
    openRows();
    const box = () => document.body.querySelector<HTMLElement>('button[role="switch"][aria-label="Бросают два поля"]')!;
    expect(row(document.body, 'Бросают два поля')!.querySelector('.setting-row__hint')!.textContent).toBe('Кость из двух видов; грани каждой — своё поле');
    expect(box().getAttribute('aria-checked')).toBe('false');
    fireEvent.click(box());
    expect(system.rolls!.r!.pair).toBe(true);
    cleanup();
    const again = run({ pair: true, number: 'sides' });
    const on = again.view.container.querySelector<HTMLElement>('button[role="switch"][aria-label="Бросают два поля"]')!;
    expect(on.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(on);
    expect(again.system.rolls!.r).not.toHaveProperty('pair');
  });
});

describe('«Правила → Броски»: ступени таблицей', () => {
  afterEach(cleanup);

  it('таблица выбирается, «по степеням» пишет of, «списком» снимает ключ', () => {
    const system = make({});
    const view = render(<RollsSection system={system} editSystem={change => again(change)} />);
    openRows();
    decideSelf();
    const again: Parameters<typeof RollsSection>[0]['editSystem'] = change => { change(system as never); view.rerender(<RollsSection system={system} editSystem={again} />); };
    openGrades();
    const box = () => part('Ступени');
    const mode = (label: string) => fireEvent.click([...box().querySelectorAll('.segmented button')].find(b => b.textContent === label)!);
    mode('из таблицы по итогу или степеням');
    expect(system.rolls!.r!.degrees).toEqual({ table: 'outcome' });
    within(document.body).select(box().querySelectorAll('[role="combobox"]')[1] as HTMLElement, 'margin');
    expect(system.rolls!.r!.degrees).toEqual({ table: 'outcome', of: 'margin' });
    within(document.body).select(box().querySelectorAll('[role="combobox"]')[1] as HTMLElement, 'total');
    expect(system.rolls!.r!.degrees).toEqual({ table: 'outcome' });
    mode('списком');
    expect(system.rolls!.r).not.toHaveProperty('degrees');
  });
});

describe('«Правила → Броски»: какое поле бросают', () => {
  afterEach(cleanup);
  const sheet = () => ({
    effects: {},
    constants: { d: { label: 'Кость', kind: 'die', dice: [{ sides: 20 }] } },
    tables: {
      лист: { shape: 'single', owner: 'sheet', columns: [
        { key: 'сила', label: 'Сила', kind: 'number' },
        { key: 'память', label: 'Память', kind: 'number' },
        { key: 'запрет', label: 'Нельзя действовать', kind: 'number' },
      ] },
      навыки: { label: 'Навыки', owner: 'sheet', columns: [{ key: 'набор', label: 'Набор', kind: 'number' }], rows: [{ value: 'бег', label: 'Бег' }] },
    },
    blocks: [
      { key: 'Характеристики', parts: [{ table: 'лист', columns: ['сила'] }] },
      { key: 'Наборы кубиков', parts: [{ table: 'лист', columns: ['память'] }, { table: 'навыки' }] },
    ],
    rolls: { r: { die: 'd', fields: [] } },
  }) as unknown as System;
  const pick = (root: HTMLElement) => root.querySelector<HTMLElement>('[role="combobox"][aria-label="+ поля из таблицы…"]')!;
  const listed = (root: HTMLElement) => {
    const lines: { group: string; labels: string[] }[] = [];
    for (const node of pick(root).closest('.combo')!.querySelectorAll<HTMLElement>('.combo__group, .slot__option')) {
      if (node.classList.contains('combo__group')) { lines.push({ group: node.textContent!, labels: [] }); continue; }
      const last = lines[lines.length - 1];
      if (last && last.group && node.dataset.value !== '\u0000more') last.labels.push(node.textContent!); else lines.push({ group: '', labels: [node.textContent!] });
    }
    return lines.map(line => (line.group ? `${line.group}: ${line.labels.join(', ')}` : line.labels[0]!));
  };

  it('поля идут по блокам листа в порядке листа; служебные — за отдельным пунктом', () => {
    const system = sheet();
    const view = { container: document.body };
    render(<RollsSection system={system} editSystem={change => change(system as never)} />);
    openRows();
    expect(pick(view.container).getAttribute('placeholder')).toBe('+ поля из таблицы…');
    act(() => { fireEvent.focus(pick(view.container)); });
    expect(listed(view.container)).toEqual([
      'Характеристики: Сила',
      'Наборы кубиков: Память, Навыки → Набор',
      'служебные поля, которых нет на листе (1)…',
    ]);
    const more = [...pick(view.container).closest('.combo')!.querySelectorAll<HTMLElement>('.slot__option')].find(o => o.dataset.value === '\u0000more')!;
    act(() => { fireEvent.mouseDown(more); });
    expect(listed(view.container).at(-1)).toBe('служебные поля, которых нет на листе: Нельзя действовать');
    act(() => { fireEvent.blur(pick(view.container)); });
    expect(system.rolls!.r!.fields).toEqual([]);
  });

  it('«Проверим» бросает поле движком: итог виден, успех без правила броска считает эффект', () => {
    const system = sheet();
    system.rolls!.r!.fields = [{ table: 'лист', column: 'сила' }];
    render(<RollsSection system={system} editSystem={change => change(system as never)} />);
    openRows();
    const aside = document.body.querySelector<HTMLElement>('.roll-trial')!;
    expect(aside.textContent).toContain('Проверим');
    expect(aside.textContent).toMatch(/итог \d+/);
    expect(aside.querySelectorAll('.roll-trial__die')).toHaveLength(1);
    const outcome = [...aside.querySelectorAll('tr')].find(tr => tr.textContent?.startsWith('пройден'))!;
    expect(outcome.textContent).toContain('считает эффект');
  });

  it('выбранное поле встаёт в бросок', () => {
    const system = sheet();
    render(<RollsSection system={system} editSystem={change => change(system as never)} />);
    openRows();
    const view = { container: document.body };
    pickCombo(pick(view.container), 'навыки\u0000набор');
    expect(system.rolls!.r!.fields).toEqual([{ table: 'навыки', column: 'набор' }]);
  });
});

describe('«Правила → Броски»: ступени и встроенные имена', () => {
  afterEach(cleanup);

  it('последняя ступень «да» показана словом «иначе», новая ступень встаёт перед ней', () => {
    const { system, view } = run({ number: 'under', degrees: [{ label: 'Успех', if: { expr: '@success' } }, { label: 'Провал', if: { expr: 'true' } }] });
    openGrades();
    expect(part('Ступени').textContent).toContain('иначе — во всех остальных случаях');
    expect(view.container.textContent).toContain('Берётся первая подходящая сверху.');
    fireEvent.click([...view.container.querySelectorAll('button')].find(b => b.textContent === '+ ступень')!);
    expect(system.rolls!.r!.degrees!.map(one => one.label)).toEqual(['Успех', 'Новая ступень', 'Провал']);
  });

  it('«Что приходит» называет имена броска со смыслом', () => {
    const { view } = run({ number: 'under' });
    fireEvent.click([...document.body.querySelectorAll('button')].find(b => b.textContent?.startsWith('Ещё:'))!);
    const names = [...view.container.querySelectorAll<HTMLElement>('.roll-arrived__name')];
    expect(names.map(one => one.textContent)).toEqual(['бросок', 'выпало', 'число поля', 'порог', 'успех', 'степени']);
    expect(names[0]!.title).toContain('как у шага «Бросок»');
    expect(names[5]!.title).toContain('«Насколько хорошо вышло»');
  });
});

describe('«Броски» без бросков', () => {
  afterEach(cleanup);

  it('пустое состояние — тем же блоком, что в «Таблицах», и объясняет, что броски не обязательны', () => {
    const system = { tables: {}, effects: {}, constants: { d: { label: 'Кость', kind: 'die', dice: [{ sides: 20 }] } } } as unknown as System;
    const view = render(<RollsSection system={system} editSystem={change => change(system as never)} />);
    expect(view.container.querySelector('.empty')).toBeTruthy();
    expect(view.container.textContent).toContain('Бросков с листа нет');
    expect(view.container.textContent).toContain('«+ бросок»');
  });
});

describe('«Насколько хорошо вышло»: проба на образце', () => {
  afterEach(cleanup);

  it('Warhammer: таблица бросков считает степени и ступени правилом, у ступени — сколько бросков она поймала', () => {
    const world = LITE_WORLDS.find(one => one.system.rolls?.proverka?.degrees)!;
    const system = structuredClone(world.system) as System;
    render(<RollsSection system={system} editSystem={change => change(system as never)} />);
    openRows();
    fireEvent.click([...document.body.querySelectorAll('button')].find(b => b.textContent?.includes('Проверка'))!);
    openGrades();
    const trial = part('Проверим');
    const rows = [...trial.querySelectorAll('tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent));
    expect(rows.map(one => one[0])).toEqual(['3', '12', '23', '44', '52', '97', '99']);
    expect(rows[0]![2]).toMatch(/успех/i);
    expect(rows[6]![2]).toMatch(/провал/i);
    const caught = [...part('Ступени').querySelectorAll('.roll-degree__caught')].map(one => one.textContent);
    expect(caught).toHaveLength((system.rolls!.proverka!.degrees as unknown[]).length);
    expect(caught.some(one => one === 'не ловит')).toBe(true);
    expect(caught.filter(one => one !== 'не ловит').every(one => / из 7$/.test(one ?? ''))).toBe(true);
  });
  it('Warhammer: «Что отдаёт эффектам» — пройден словом, степени числом, ступень названием, а не одна сводка в трёх строках', () => {
    const world = LITE_WORLDS.find(one => one.system.rolls?.proverka?.degrees)!;
    const system = structuredClone(world.system) as System;
    render(<RollsSection system={system} editSystem={change => change(system as never)} />);
    openRows();
    fireEvent.click([...document.body.querySelectorAll('button')].find(b => b.textContent?.includes('Проверка'))!);
    const out = document.body.querySelector<HTMLElement>('.roll-trial__out')!;
    const cell = (label: string) => [...out.querySelectorAll('tr')].find(tr => tr.querySelector('td')?.textContent === label)!.querySelectorAll('td')[1]!.textContent;
    expect(cell('пройден')).toMatch(/^(да|нет)$/);
    expect(cell('степени')).toMatch(/^-?\d+$/);
    expect(cell('ступень')).not.toMatch(/степеней|·/);
  });
});
