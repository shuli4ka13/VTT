// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import type { LogEntry, RoomState } from '@vtt/schema';
import { api } from '@vtt/schema';
import { Journal } from './journal.tsx';
import { useRoom, opensSession, mergeLog } from '../../store/room.ts';

const HOUR = 3600000;
const START = Date.parse('2026-11-20T18:00:00.000Z');
const row = (id: string, hours: number, more: Partial<LogEntry> = {}): LogEntry => ({
  id, at: new Date(START + hours * HOUR).toISOString(), text: `строка ${id}`, ...more,
});

const show = (log: LogEntry[]) => {
  useRoom.setState({ room: { id: 'r' } as unknown as RoomState, log, logMore: false, olderBusy: false, olderError: null });
  return render(<Journal log={log} />);
};

describe('журнал по сессиям: разделители', () => {
  afterEach(cleanup);

  it('разделитель стоит перед каждой строкой, открывающей сессию, и только перед ней', () => {
    const { container } = show([row('а', 0, { opens: true }), row('б', 1), row('в', 30, { opens: true }), row('г', 31)]);
    const marks = [...container.querySelectorAll('.log > *')].map(node => (node.classList.contains('log-session') ? 'сессия' : node.classList.contains('log-line') ? 'строка' : ''));
    expect(marks.filter(Boolean)).toEqual(['сессия', 'строка', 'строка', 'сессия', 'строка', 'строка']);
  });

  it('последняя сессия подписана своими словами и выделена, прежние — «Сессия»', () => {
    const { container } = show([row('а', 0, { opens: true }), row('б', 30, { opens: true }), row('в', 31)]);
    const dividers = [...container.querySelectorAll('.log-session')];
    expect(dividers.map(node => node.textContent!.split(' · ')[0])).toEqual(['Сессия', 'Последняя сессия']);
    expect(dividers.map(node => node.classList.contains('log-session--last'))).toEqual([false, true]);
    expect(dividers.every(node => /\d/.test(node.textContent!))).toBe(true);
  });

  it('без пометок разделителей нет', () => {
    const { container } = show([row('а', 0), row('б', 1)]);
    expect(container.querySelector('.log-session')).toBeNull();
  });
});

describe('журнал по сессиям: пометка строк рассылки', () => {
  const gap = api.SESSION_GAP_HOURS;

  it('перерыв ровно в предел открывает сессию, на секунду меньше — нет', () => {
    const prev = row('а', 0);
    expect(opensSession(prev, row('б', gap)).opens).toBe(true);
    expect(opensSession(prev, { ...row('б', gap), at: new Date(START + gap * HOUR - 1000).toISOString() }).opens).toBeUndefined();
  });

  it('первая строка пустого журнала открывает сессию; пометка сервера не снимается', () => {
    expect(opensSession(undefined, row('а', 0)).opens).toBe(true);
    expect(opensSession(row('а', 0), row('б', 1, { opens: true })).opens).toBe(true);
  });

  it('новые строки помечаются по последней строке журнала; повторная доставка не двоит строку и не снимает пометку', () => {
    const known = [row('а', 0, { opens: true }), row('б', 1)];
    const merged = mergeLog(known, [row('в', 1 + gap), row('г', 2 + gap)]);
    expect(merged.map(entry => [entry.id, Boolean(entry.opens)])).toEqual([['а', true], ['б', false], ['в', true], ['г', false]]);
    const again = mergeLog(merged, [row('в', 1 + gap, { text: 'строка в, поправлена' }), row('а', 0)]);
    expect(again.map(entry => entry.id)).toEqual(['а', 'б', 'в', 'г']);
    expect(again.map(entry => Boolean(entry.opens))).toEqual([true, false, true, false]);
    expect(again[2]!.text).toBe('строка в, поправлена');
  });

  it('журнал, собранный рассылкой после долгого перерыва, рисует разделитель последней сессии', () => {
    const { container } = show(mergeLog([row('а', 0, { opens: true })], [row('б', 40)]));
    const dividers = [...container.querySelectorAll('.log-session')];
    expect(dividers).toHaveLength(2);
    expect(dividers[1]!.classList.contains('log-session--last')).toBe(true);
    cleanup();
  });
});

describe('строка журнала: исход', () => {
  afterEach(cleanup);
  const act = (more: Partial<LogEntry>): LogEntry => ({ ...row('ход', 0), lines: ['Арвен бьёт', 'Бросок: 17', 'Хиты: 59 → 47', 'Показ атаки'], ...more });

  it('с разбором исход — ряд с пометкой исхода, остальное уходит в подробности', () => {
    const { container } = show([act({ card: { rows: [{ kind: 'text', text: 'Хиты: 59 → 47', outcome: true }, { kind: 'text', text: 'Показ атаки' }] } })]);
    expect(container.querySelector('.log-line__outcome')!.textContent).toBe('Хиты: 59 → 47');
    expect([...container.querySelectorAll('.log-line__detail')].map(node => node.textContent)).toEqual(['Бросок: 17', 'Показ атаки']);
  });

  it('без разбора и без пометки исход — последняя строка', () => {
    const plain = show([act({})]);
    expect(plain.container.querySelector('.log-line__outcome')!.textContent).toBe('Показ атаки');
    cleanup();
    const unmarked = show([act({ card: { rows: [{ kind: 'text', text: 'Хиты: 59 → 47' }] } })]);
    expect(unmarked.container.querySelector('.log-line__outcome')!.textContent).toBe('Показ атаки');
  });
});
