// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { useState } from 'react';
import { RollEditsSection } from './roll-edits-section.tsx';
import { actionOf } from './roll-edit-dialog.tsx';
import { openRows } from '../../../testing/render-open.tsx';
import type { System } from '@vtt/schema';

const base = {
  constants: { d: { label: 'К20', kind: 'die', dice: [{ sides: 20 }] } },
  tables: { лист: { shape: 'single', owner: 'sheet', columns: [{ key: 'сила', label: 'Сила', kind: 'number' }] } },
  rolls: { r: { label: 'Проверка', die: 'd', fields: [{ table: 'лист', column: 'сила' }] } },
  roll_edits: { фора: { label: 'Фора', ops: [{ op: 'addDie' }, { op: 'keepBest', n: 1 }] } },
  effects: {},
} as unknown as System;

const host = () => {
  let current = base;
  const Host = () => {
    const [sys, setSys] = useState(base);
    current = sys;
    return <RollEditsSection system={sys} usage={new Map()} editSystem={change => setSys(prev => { const next = JSON.parse(JSON.stringify(prev)) as System; change(next); return next; })} />;
  };
  render(<Host />);
  openRows();
  return () => current;
};

const press = (label: string) => fireEvent.click([...document.body.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === label)!);

describe('окно правки броска: действие одним нажатием, проба рядом', () => {
  afterEach(cleanup);

  it('действие узнаётся по данным; несколько разных действий — «своё»', () => {
    expect(actionOf([{ op: 'addDie' }, { op: 'keepWorst', n: 1 }])).toBe('reroll');
    expect(actionOf([{ op: 'reroll', n: 1 }])).toBe('reroll');
    expect(actionOf([{ op: 'dieStep', by: 1 }])).toBe('dieStep');
    expect(actionOf([{ op: 'explode' }])).toBeNull();
    expect(actionOf([{ op: 'addDie' }, { op: 'flip' }])).toBeNull();
    expect(actionOf([{ op: 'addDie', count: 2 }, { op: 'keepBest', n: 1 }])).toBeNull();
    expect(actionOf([{ op: 'dieStep', by: 1, ladder: [4, 6, 8] }])).toBeNull();
  });

  it('«Перебросить … и взять» переписывает действия: худший — keepWorst, новый — переброс не выше числа', () => {
    const now = host();
    const card = [...document.body.querySelectorAll('[role="radio"]')].find(b => b.textContent?.startsWith('Перебросить'))!;
    expect(card.getAttribute('aria-checked')).toBe('true');
    const before = now().roll_edits;
    press('лучший');
    expect(now().roll_edits).toBe(before);
    press('худший');
    expect(now().roll_edits!.фора!.ops).toEqual([{ op: 'addDie' }, { op: 'keepWorst', n: 1 }]);
    press('новый');
    expect(now().roll_edits!.фора!.ops).toEqual([{ op: 'reroll', n: 1 }]);
  });

  it('«Проверим» бросает поле без правки и с ней: с «Форой» костей две, бросок знает о правке', () => {
    host();
    const aside = document.body.querySelector<HTMLElement>('.roll-trial')!;
    const cards = aside.querySelectorAll('.roll-trial__card');
    expect(cards[0]!.querySelectorAll('.roll-trial__die')).toHaveLength(1);
    expect(cards[1]!.textContent).toContain('С «Фора»');
    expect(cards[1]!.querySelectorAll('.roll-trial__die')).toHaveLength(2);
    const edited = [...aside.querySelectorAll('tr')].find(tr => tr.textContent?.startsWith('правили'))!;
    expect(edited.textContent).toContain('да');
  });
});
