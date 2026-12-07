// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import { EffectEditor } from './effect-editor.tsx';
import { useWorld, emptySystem } from '../../../store/world.ts';
import type { System, Step } from '@vtt/schema';
import { openAll } from '../../../testing/render-open.tsx';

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
