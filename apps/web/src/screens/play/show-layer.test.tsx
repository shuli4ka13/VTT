// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, act } from '@testing-library/react';
import type { RoomState, ServerMessage } from '@vtt/schema';
import { useRoom, listenToRoom, forgetPlayed } from '../../store/room.ts';
import { tableSocket } from '../../api/socket.ts';
import { ShowLayer } from './show-layer.tsx';

const deliver = (message: unknown) => {
  act(() => {
    for (const listener of (tableSocket as unknown as { listeners: Set<(m: ServerMessage) => void> }).listeners) listener(message as ServerMessage);
  });
};

const room = { id: 'к', title: 'Стол', members: [], system: { id: 'x', name: 'x', tables: {}, effects: {} }, compendium: { records: [] }, sheets: [{ id: 'а' }, { id: 'б' }], log: [] } as unknown as RoomState;

const reduced = (on: boolean) => {
  window.matchMedia = ((query: string) => ({ matches: on && query.includes('reduce'), media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as never;
};

let numbered = 0;
const shows = (list: Record<string, unknown>[]) => deliver({ type: 'room:delta', delta: { sheets: [], log: [], shows: list.map(one => ({ id: `t${++numbered}`, ...one })) } });
const drawn = () => [...document.querySelectorAll<HTMLElement>('.show')];

describe('показы за столом', () => {
  let rect: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    cleanup();
    vi.useFakeTimers();
    useRoom.setState({ plays: [] });
    forgetPlayed();
    listenToRoom();
    deliver({ type: 'room:state', state: room });
    reduced(false);
    document.body.innerHTML = '';
    rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const at = this.dataset.id === 'а' ? 10 : 200;
      return this.dataset.id ? { left: at, top: 20, width: 40, height: 40, right: at + 40, bottom: 60, x: at, y: 20, toJSON: () => ({}) } : { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) };
    } as never);
  });
  afterEach(() => { rect.mockRestore(); vi.useRealTimers(); cleanup(); });

  const stage = () => render(
    <>
      <button data-id="а" />
      <button data-id="б" />
      <ShowLayer />
    </>,
  );

  it('показ из дельты рисует элемент анимации у цели и встряхивает её', () => {
    stage();
    shows([{ id: 's1', fx: 'hit', from: 'а', to: ['б'] }]);
    expect(useRoom.getState().plays).toHaveLength(1);
    const one = drawn();
    expect(one).toHaveLength(1);
    expect(one[0]!.className).toContain('show--hit');
    expect(one[0]!.dataset.on).toBe('б');
    expect(one[0]!.style.left).toBe('200px');
    expect(document.querySelector('[data-id="б"]')!.classList.contains('show-shake')).toBe(true);
  });

  it('снаряд идёт от «откуда»: слой знает сдвиг до источника', () => {
    stage();
    shows([{ fx: 'bolt', from: 'а', to: ['б'] }]);
    expect(drawn()[0]!.style.getPropertyValue('--show-dx')).toBe('-190px');
  });

  it('фишки нет на экране — ничего не рисуется и очередь пуста', () => {
    stage();
    shows([{ fx: 'hit', from: 'я', to: ['нет'] }]);
    expect(drawn()).toHaveLength(0);
    expect(useRoom.getState().plays).toHaveLength(0);
  });

  it('есть только часть фишек — играет у найденных', () => {
    stage();
    shows([{ fx: 'burst', from: null, to: ['нет', 'а'] }]);
    expect(drawn().map(node => node.dataset.on)).toEqual(['а']);
  });

  it('после окончания очередь пустеет, встряска снимается', () => {
    stage();
    shows([{ fx: 'crit', from: 'а', to: ['б'] }]);
    expect(useRoom.getState().plays).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(1500); });
    expect(useRoom.getState().plays).toHaveLength(0);
    expect(drawn()).toHaveLength(0);
    expect(document.querySelector('[data-id="б"]')!.classList.contains('show-shake')).toBe(false);
  });

  it('при «меньше движения» — короткая подсветка без встряски', () => {
    reduced(true);
    stage();
    shows([{ fx: 'hit', from: 'а', to: ['б'] }]);
    expect(drawn()[0]!.className).toContain('show--calm');
    expect(document.querySelector('[data-id="б"]')!.classList.contains('show-shake')).toBe(false);
    act(() => { vi.advanceTimersByTime(600); });
    expect(useRoom.getState().plays).toHaveLength(0);
  });

  it('несколько показов подряд играют вместе', () => {
    stage();
    shows([{ fx: 'miss', from: 'а', to: ['б'] }, { fx: 'heal', from: null, to: ['а'] }]);
    expect(drawn().map(node => node.dataset.show)).toEqual(['miss', 'heal']);
  });

  it('та же дельта дважды (ответ и рассылка) играет показ один раз; сыгранный id не играется и после окончания', () => {
    stage();
    const same = { id: 's7', fx: 'hit', from: 'а', to: ['б'] };
    shows([same]);
    shows([same]);
    expect(useRoom.getState().plays.map(one => one.id)).toEqual(['s7']);
    expect(drawn()).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(1500); });
    shows([same]);
    expect(useRoom.getState().plays).toHaveLength(0);
    shows([{ ...same, id: 's8' }]);
    expect(useRoom.getState().plays.map(one => one.id)).toEqual(['s8']);
  });
});
