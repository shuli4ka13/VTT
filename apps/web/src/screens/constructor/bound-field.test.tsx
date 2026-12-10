// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, screen } from '@testing-library/react';
import { emptySystem } from '../../store/world.ts';
import { BoundFormula } from './bound-field.tsx';

const draw = (value: unknown) => {
  const onChange = vi.fn();
  render(<BoundFormula value={value} system={emptySystem()} where="x" onChange={onChange} />);
  return onChange;
};

describe('граница: число или формула', () => {
  afterEach(() => { cleanup(); });

  it('число вводится числом, пустое — нет границы', () => {
    const onChange = draw(undefined);
    const input = screen.getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '3' } });
    expect(onChange).toHaveBeenLastCalledWith(3);
    fireEvent.change(input, { target: { value: '' } });
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('«формула» открывает редактор формулы', () => {
    draw(5);
    expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('5');
    fireEvent.click(screen.getByRole('button', { name: 'формула' }));
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.getByRole('button', { name: 'числом' })).toBeTruthy();
  });

  it('значение-формула открывается редактором, «числом» закрыто', () => {
    draw({ expr: '@уровень + 1' });
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect((screen.getByRole('button', { name: 'числом' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
