// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { EffectEditor } from './effect-editor.tsx';
import { useWorld, emptySystem } from '../../../store/world.ts';
import type { System, Step } from '@vtt/schema';
import { openAll } from '../../../testing/render-open.tsx';
import { Chain } from './chain.tsx';
import { TrialColumnContext, armVerdicts } from './trial-column.tsx';
import type { TrialColumn } from './trial-column.tsx';

const show = (steps: unknown[], open = true) => {
  useWorld.setState(state => ({
    ...state,
    system: {
      ...emptySystem(),
      effects: { удар: { label: 'Удар', activation: 'manual', params: [{ key: 'действующий', label: 'Кто действует', kind: 'sheet' }], steps } },
    } as unknown as System,
  }));
  function Live() {
    const system = useWorld(st => st.system);
    return <EffectEditor id="удар" effect={system.effects.удар!} system={system} />;
  }
  render(<Live />);
  if (open) openAll();
};

const heads = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.flow-block > .flow-block__part > .flow-head')];
const plate = (el: Element) => el.querySelector('.flow-head__word')!.textContent;

describe('«Если · иначе» по макету', () => {
  afterEach(cleanup);

  it('раскрытое «Если» и «Иначе, если» подсказывают, как править условие', () => {
    show([{ type: 'branch', if: { expr: '1 > 0' } }, { type: 'orElse', if: { expr: '2 > 1' } }, { type: 'end' }] as Step[]);
    const hints = heads().map(head => head.querySelector('.body-row__hint')?.textContent);
    expect(hints).toEqual([
      'щелчок — правка строкой; имена и знаки выбирают из подсказки',
      'щелчок — правка строкой; имена и знаки выбирают из подсказки',
    ]);
  });

  it('«Иначе, если» — строка с плашкой «Иначе» на уровне «Если», а не в ветке; голое «Иначе» — «иначе»', () => {
    show([{ type: 'branch', if: { expr: '1 > 0' } }, { type: 'orElse', if: { expr: '2 > 1' } }, { type: 'orElse' }, { type: 'end' }] as Step[], false);
    const rows = heads();
    expect(rows.map(plate)).toEqual(['Если', 'Иначе', 'Иначе']);
    expect(rows[1]!.querySelector('.step-row__title')!.textContent).toBe('иначе если: 2 > 1');
    expect(rows[2]!.querySelector('.step-row__title')!.textContent).toBe('иначе');
    for (const row of rows) expect(row.closest('.flow-block__arm')).toBeNull();
  });

  it('«+ шаг» в конце ветки не занимает места: кнопка лежит в нулевой по месту обёртке', () => {
    show([{ type: 'branch', if: { expr: '1 > 0' } }, { type: 'stop' }, { type: 'end' }] as Step[], false);
    const add = document.querySelector('.flow-block__add')!;
    expect(add.children).toHaveLength(1);
    expect(add.firstElementChild!.tagName).toBe('BUTTON');
  });

  it('у проверки с подписью свёрнутая строка называет её: «1 · «попадание»»', () => {
    show([{ id: 'popadanie', label: 'попадание', type: 'check', value: { expr: '1' }, versus: { expr: '2' } }] as Step[], false);
    const row = document.querySelector('.step-row')!;
    expect(row.querySelector('.step-plate')!.textContent).toBe('Проверка');
    expect(row.querySelector('.step-row__title')!.textContent).toBe('1 · «попадание»');
  });

  it('у раскрытой проверки под порогом подсказка про формулу', () => {
    show([{ id: 'popadanie', label: 'попадание', type: 'check', value: { expr: '1' }, versus: { expr: '2' } }] as Step[]);
    const hint = [...document.querySelectorAll('.body-row__hint')].map(el => el.textContent);
    expect(hint).toContain('формула: можно «Броня тела + 2» или с «если»');
  });
});

const WORDS: Record<string, string> = { yes: 'да', no: 'нет', unchecked: 'не проверялось' };
const say = (word: string, list?: string): string => (word === 'noMany' ? `нет, шаги ${list} пропущены` : word === 'noOne' ? `нет, шаг ${list} пропущен` : WORDS[word]!);
const spans = [{ from: 1, to: 3 }, { from: 4, to: 6 }, { from: 7, to: 8 }];
const numbers = [null, 1, 2, null, 3, 4, null, 5, null];
const said = (index: number, skipped = false, sheetId = 'a') => ({ part: 'steps' as const, index, sheetId, text: skipped ? '' : 'ok', ...(skipped ? { skipped: true as const } : {}) });
const column = (steps: TrialColumn['steps'], hidden = false): TrialColumn => ({ steps, hidden, names: { a: 'Аня', b: 'Борис' } });
const rowsOf = (col: TrialColumn | null) => armVerdicts(col, 'steps', spans, numbers, say as never).map(one => one?.row);

describe('вердикт рук «Если» по пробе', () => {
  it('взята первая: «да», дальше «не проверялось»', () => {
    const col = column([said(1), said(2), said(4, true), said(5, true), said(7, true)]);
    expect(rowsOf(col)).toEqual(['да', 'не проверялось', 'не проверялось']);
  });

  it('взята вторая: первая «нет» с номерами пропущенных шагов, третья «не проверялось»', () => {
    const col = column([said(1, true), said(2, true), said(4), said(5), said(7, true)]);
    const out = armVerdicts(col, 'steps', spans, numbers, say as never);
    expect(out.map(one => one!.row)).toEqual(['нет', 'да', 'не проверялось']);
    expect(out[0]!.proof).toBe('нет, шаги 1, 2 пропущены');
    expect(out[1]!.proof).toBe('да');
  });

  it('ни одна не взята: все «нет», один пропущенный шаг — в единственном числе', () => {
    const col = column([said(1, true), said(2, true), said(4, true), said(5, true), said(7, true)]);
    const out = armVerdicts(col, 'steps', spans, numbers, say as never);
    expect(out.map(one => one!.row)).toEqual(['нет', 'нет', 'нет']);
    expect(out[2]!.proof).toBe('нет, шаг 5 пропущен');
  });

  it('блок не исполнялся — «—»; проба скрыта или её нет — ничего; несколько листов — с именами', () => {
    expect(rowsOf(column([said(0)]))).toEqual(['—', '—', '—']);
    expect(rowsOf(column([said(1)], true))).toEqual([undefined, undefined, undefined]);
    expect(rowsOf(null)).toEqual([undefined, undefined, undefined]);
    const two = column([said(1, false, 'a'), said(4, true, 'a'), said(1, true, 'b'), said(4, false, 'b')]);
    expect(rowsOf(two)).toEqual(['Аня: да · Борис: нет', 'Аня: не проверялось · Борис: да', 'Аня: не проверялось · Борис: не проверялось']);
  });
});

describe('«Если» в цепочке с пробой', () => {
  afterEach(cleanup);

  it('у второй руки в колонке «не проверялось», у «Иначе» тоже; раскрытое «Если» несёт блок «В пробе»', () => {
    const steps = [
      { type: 'branch', if: { expr: '1 > 0' } }, { type: 'stop' },
      { type: 'orElse', if: { expr: '2 > 1' } }, { type: 'stop' },
      { type: 'orElse' }, { type: 'stop' },
      { type: 'end' },
    ] as Step[];
    const effect = { label: 'Удар', steps } as unknown as Effect;
    const col = column([said(1), said(3, true), said(5, true)]);
    render(
      <TrialColumnContext.Provider value={col}>
        <Chain id="удар" placeAt={index => ({ part: 'steps', index })} effect={effect} system={{ ...emptySystem(), effects: { удар: effect } } as unknown as System} edit={() => {}} />
      </TrialColumnContext.Provider>,
    );
    const trials = [...document.querySelectorAll('.flow-block > .flow-block__part > .flow-head .step-row__trial')].map(el => el.textContent);
    expect(trials).toEqual(['да', 'не проверялось', 'не проверялось']);
    openAll();
    const proof = document.querySelector('.flow-block > .flow-block__part > .flow-head .step-frame__trial');
    expect(proof!.querySelector('.step-frame__trial-title')!.textContent).toBe('В пробе');
    expect(proof!.querySelector('.step-frame__trial-text')!.textContent).toBe('да');
  });
});
