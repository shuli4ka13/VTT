// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { useState } from 'react';
import { Badges, swipeStep } from './badges.tsx';

const items = [{ key: 'a', label: 'Первый' }, { key: 'b', label: 'Второй', count: 2 }, { key: 'c', label: 'Третий' }];

function Harness({ onPick }: { onPick?: (key: string) => void }) {
  const [at, setAt] = useState('b');
  return (
    <Badges items={items} value={at} onChange={key => { setAt(key); onPick?.(key); }}>
      <input aria-label="поле" />
      <div data-noswipe><span>без жеста</span></div>
      <span>тело {at}</span>
    </Badges>
  );
}

const touch = (x: number, y: number) => ({ clientX: x, clientY: y });
const swipe = (target: Element, from: [number, number], to: [number, number]) => {
  fireEvent.touchStart(target, { touches: [touch(...from)] });
  fireEvent.touchEnd(target, { changedTouches: [touch(...to)] });
};

describe('бейджики', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('активный отмечен, счётчик виден, касание переключает', () => {
    render(<Harness />);
    expect(screen.getByRole('tab', { name: /Второй/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: /Второй/ }).textContent).toContain('2');
    fireEvent.click(screen.getByRole('tab', { name: 'Третий' }));
    expect(screen.getByText('тело c')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Третий' }).className).toContain('badge--on');
  });

  it('свайп влево листает вперёд, вправо назад, на краю не уходит дальше', () => {
    render(<Harness />);
    const body = screen.getByText('тело b');
    swipe(body, [200, 100], [100, 110]);
    expect(screen.getByText('тело c')).toBeTruthy();
    swipe(screen.getByText('тело c'), [200, 100], [60, 100]);
    expect(screen.getByText('тело c')).toBeTruthy();
    swipe(screen.getByText('тело c'), [100, 100], [220, 100]);
    expect(screen.getByText('тело b')).toBeTruthy();
  });

  it('короткий и вертикальный жесты не листают', () => {
    const pick = vi.fn();
    render(<Harness onPick={pick} />);
    const body = screen.getByText('тело b');
    swipe(body, [200, 100], [170, 100]);
    swipe(body, [200, 100], [120, 260]);
    expect(pick).not.toHaveBeenCalled();
    expect(swipeStep(-60, 5)).toBe(1);
    expect(swipeStep(60, 5)).toBe(-1);
  });

  it('жест с поля ввода, из блока без жеста и по ряду бейджиков не листает', () => {
    const pick = vi.fn();
    render(<Harness onPick={pick} />);
    swipe(screen.getByLabelText('поле'), [200, 100], [60, 100]);
    swipe(screen.getByText('без жеста'), [200, 100], [60, 100]);
    swipe(screen.getByRole('tablist'), [200, 20], [60, 20]);
    expect(pick).not.toHaveBeenCalled();
  });
});
