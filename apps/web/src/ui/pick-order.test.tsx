// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { PickOrder, moveKey } from './pick-order.tsx';

describe('что показывать и в каком порядке', () => {
  afterEach(cleanup);

  it('снять — убирает, отметить — ставит в конец, перенос меняет порядок', () => {
    const got: string[][] = [];
    render(<PickOrder keys={['а', 'б', 'в']} chosen={['в', 'а']} labelOf={key => key.toUpperCase()} onChange={next => got.push(next)} />);
    expect([...document.querySelectorAll('.drag-item')].map(node => node.textContent)).toEqual(['⋮⋮В', '⋮⋮А']);
    fireEvent.click(screen.getByLabelText('А'));
    fireEvent.click(screen.getByLabelText('Б'));
    expect(got).toEqual([['в'], ['в', 'а', 'б']]);
    expect(moveKey(['в', 'а', 'б'], 'б', 'в', false)).toEqual(['б', 'в', 'а']);
  });

  it('«отметить все» / «снять все», группа одним выбором, поиск от десяти пунктов', () => {
    const got: string[][] = [];
    const keys = Array.from({ length: 12 }, (_, at) => `k${at}`);
    render(<PickOrder keys={keys} chosen={['k0']} labelOf={key => key.toUpperCase()} onChange={next => got.push(next)}
      groups={[{ title: 'Сила', keys: ['k3', 'k4'] }]} />);
    fireEvent.click(screen.getByText('отметить все'));
    fireEvent.click(screen.getByText('снять все'));
    expect(got).toEqual([keys, []]);
    fireEvent.change(screen.getByPlaceholderText('найти'), { target: { value: 'k1' } });
    expect(screen.queryByLabelText('K5')).toBeNull();
    expect(screen.getByLabelText('K1')).toBeTruthy();
  });
});
