// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SheetView } from './sheet-view.tsx';
import { pickCombo } from '../testing/cards.ts';
import type { System, Sheet } from '@vtt/schema';
import type { Reader } from '../engine/use-calc.ts';

const system = { tables: { лист: { shape: 'single', columns: [{ key: 'хиты', label: 'Хиты', kind: 'number', default: 20 }] } } } as unknown as System;
const reader: Reader = { valueOf: () => ({ ok: true, value: 1 }), rollOf: () => null };
const plain = { id: 'а', name: 'Арвен', values: {} } as unknown as Sheet;
const two = {
  ...plain,
  looks: [
    { id: 'bez', label: 'В плаще', token: 'https://img.test/a.png', art: 'https://img.test/big.png' },
    { id: 'bronya', label: 'В броне', token: 'https://img.test/b.png' },
  ],
} as unknown as Sheet;

describe('заголовок листа: облики', () => {
  afterEach(cleanup);

  it('без обликов лица нет', () => {
    const { container } = render(<SheetView system={system} sheet={plain} reader={reader} />);
    expect(container.querySelector('.sheet__top .face')).toBeNull();
  });

  it('с обликами рядом с именем — лицо; выбор зовёт onLook с ключом', () => {
    const picked: string[] = [];
    const { container } = render(<SheetView system={system} sheet={two} reader={reader} onLook={id => picked.push(id)} />);
    expect(container.querySelector('.sheet__top img')).not.toBeNull();
    pickCombo(screen.getByLabelText('Облик'), 'В броне');
    expect(picked).toEqual(['bronya']);
  });

  it('без onLook выбора нет', () => {
    render(<SheetView system={system} sheet={two} reader={reader} />);
    expect(screen.queryByLabelText('Облик')).toBeNull();
  });

  it('арт открывается по касанию лица и закрывается по Esc', () => {
    render(<SheetView system={system} sheet={two} reader={reader} />);
    fireEvent.click(document.querySelector('.face__btn')!);
    expect(screen.getByRole('dialog').querySelector('img')!.getAttribute('src')).toBe('https://img.test/big.png');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('крупный облик подписан именем и номером облика', () => {
    render(<SheetView system={system} sheet={two} reader={reader} />);
    fireEvent.click(document.querySelector('.face__btn')!);
    expect(document.querySelector('.art-view__name')!.textContent).toBe('Арвен');
    expect(screen.getByText('облик «В плаще» · 1 из 2')).toBeTruthy();
  });
});
