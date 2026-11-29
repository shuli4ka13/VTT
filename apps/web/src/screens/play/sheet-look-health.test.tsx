// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { SheetView } from '../../sheet/sheet-view.tsx';
import { useRoom } from '../../store/room.ts';
import type { System, Sheet } from '@vtt/schema';
import type { Reader } from '../../engine/use-calc.ts';

const system = { tables: { лист: { shape: 'single', columns: [{ key: 'хиты', label: 'Хиты', kind: 'number', default: 20 }] } } } as unknown as System;
const reader: Reader = { valueOf: () => ({ ok: true, value: 1 }), rollOf: () => null };
const two = {
  id: 'а', name: 'Арвен', values: {},
  looks: [
    { id: 'bez', label: 'В плаще', token: 'https://img.test/a.png' },
    { id: 'bronya', label: 'В броне', token: 'https://img.test/b.png' },
  ],
} as unknown as Sheet;

describe('шапка листа: облик по здоровью', () => {
  afterEach(() => { cleanup(); useRoom.setState(state => ({ ...state, room: null })); });

  it('показан облик из сводки, а выбран другой — тусклая строка «по здоровью»', () => {
    useRoom.setState(state => ({ ...state, room: { faces: { а: 'bronya' } } as never }));
    render(<SheetView system={system} sheet={two} reader={reader} onLook={() => {}} />);
    expect(screen.getByText('Сейчас показан облик «В броне» — по здоровью')).toBeTruthy();
  });

  it('показанный совпадает с выбранным — строки нет', () => {
    useRoom.setState(state => ({ ...state, room: { faces: { а: 'bez' } } as never }));
    render(<SheetView system={system} sheet={two} reader={reader} onLook={() => {}} />);
    expect(screen.queryByText(/по здоровью/)).toBeNull();
  });
});
